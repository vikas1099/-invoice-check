import pg from "pg";
import { approvalProblem, byUrgency, checkDuplicates, FIELD_LABELS, numberKey, runChecks, vendorKey, type Flag } from "./checks.ts";
import type { ImportedPayment } from "./csv.ts";
import type { Change, decisionSchema, Extraction, Fields, InvoiceEvent, InvoiceRow, PastPayment } from "./schema.ts";
import { fieldsSchema } from "./schema.ts";
import type { z } from "zod";

// Kept on globalThis so hot reload in development does not open a new pool each time.
const store = globalThis as unknown as { pool?: pg.Pool };
function pool() {
  if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is not set");
  store.pool ??= new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 5, idleTimeoutMillis: 5000 });
  return store.pool;
}

const COLUMNS = "id, file_name, file_type, file_hash, ai_data, fields, status, created_at, exported_at";
const toRow = (r: Omit<InvoiceRow, "created_at" | "exported_at"> & { created_at: Date; exported_at: Date | null }): InvoiceRow => ({
  ...r,
  fields: { ...r.fields, tax_lines: r.fields.tax_lines ?? [] }, // saved before GST rows were read
  created_at: r.created_at.toISOString(),
  exported_at: r.exported_at?.toISOString() ?? null,
});
type Db = pg.Pool | pg.PoolClient;

// shortcut: loads every invoice (without files) to check duplicates in one place; filter in SQL past a few thousand rows
async function allInvoices(db: Db): Promise<InvoiceRow[]> {
  const { rows } = await db.query(`select ${COLUMNS} from invoices where deleted_at is null order by created_at desc`);
  return rows.map(toRow);
}
/** Imported payments, and invoices sent for payment here and then deleted: deleting one must not let a copy be paid. */
async function pastPayments(db: Db): Promise<PastPayment[]> {
  const { rows } = await db.query(
    `select id::text, vendor, tax_id, invoice_number, total, paid_on, null as deleted_currency from past_payments
     union all
     select id::text, fields->>'vendor_name', fields->>'vendor_tax_id', fields->>'invoice_number', (fields->>'total')::float8,
       to_char(exported_at at time zone 'Asia/Kolkata', 'YYYY-MM-DD'), coalesce(fields->>'currency', 'INR')
     from invoices where deleted_at is not null and exported_at is not null`,
  );
  return rows;
}

async function transaction<T>(work: (client: pg.PoolClient) => Promise<T>): Promise<T> {
  const client = await pool().connect();
  try {
    await client.query("begin");
    const result = await work(client);
    await client.query("commit");
    return result;
  } catch (error) {
    await client.query("rollback").catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}

export type CheckedInvoice = InvoiceRow & { flags: Flag[] };

/** Flags are worked out on every read, so they always reflect the latest approvals. */
export async function listInvoices(): Promise<CheckedInvoice[]> {
  const [rows, past] = await Promise.all([allInvoices(pool()), pastPayments(pool())]);
  return rows.map((row) => ({ ...row, flags: currentFlags(row, rows, past) }));
}

/** Everything that went into one payment file, including invoices deleted since, so the file never changes. */
export async function paymentFile(batch: string): Promise<InvoiceRow[]> {
  const { rows } = await pool().query(`select ${COLUMNS} from invoices where exported_at is not null order by created_at desc`);
  return rows.map(toRow).filter((row) => row.exported_at === batch);
}

function currentFlags(row: InvoiceRow, rows: InvoiceRow[], past: PastPayment[]) {
  if (row.status === "rejected" || row.exported_at) return [];
  if (row.status === "approved") return alreadyPaid(row, past);
  return runChecks(row, rows, past);
}

/** Past payments can be imported after an approval, so they are compared again until the invoice is exported. */
const alreadyPaid = (row: InvoiceRow, past: PastPayment[]) => checkDuplicates(row, [], past).filter((flag) => flag.level === "block");

export const isId = (id: string) => /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id);

/** nextId is the most urgent other new invoice, so a clerk can work through the list. */
export type InvoiceDetail = CheckedInvoice & { events: InvoiceEvent[]; nextId: string | null };

export async function getInvoice(id: string): Promise<InvoiceDetail | null> {
  if (!isId(id)) return null;
  const invoices = await listInvoices();
  const invoice = invoices.find((row) => row.id === id);
  if (!invoice) return null;
  const { rows } = await pool().query(
    "select id, action, details, created_at from invoice_events where invoice_id = $1 order by id",
    [id],
  );
  const nextId = invoices.filter((row) => row.status === "extracted" && row.id !== id).sort(byUrgency)[0]?.id ?? null;
  return { ...invoice, nextId, events: rows.map((e) => ({ ...e, created_at: e.created_at.toISOString() })) };
}

export async function getFile(id: string) {
  if (!isId(id)) return null;
  const { rows } = await pool().query("select file_name, file_type, file_data from invoices where id = $1 and deleted_at is null", [id]);
  return (rows[0] as { file_name: string; file_type: string; file_data: Buffer } | undefined) ?? null;
}

/** The same file uploaded before, so it need not be read by the AI again. */
export async function findByHash(hash: string) {
  const { rows } = await pool().query("select id, status from invoices where file_hash = $1 and deleted_at is null order by created_at limit 1", [hash]);
  return (rows[0] as { id: string; status: InvoiceRow["status"] } | undefined) ?? null;
}

export async function createInvoice(file: { name: string; type: string; hash: string; data: Buffer }, ai: Extraction, model: string) {
  const fields = fieldsSchema.parse(ai); // drops the reading-only extras such as confidence
  return transaction(async (client) => {
    const { rows } = await client.query(
      `insert into invoices (file_name, file_type, file_hash, file_data, ai_data, fields, vendor_key, number_key)
       values ($1, $2, $3, $4, $5, $6, $7, $8) returning id`,
      [file.name, file.type, file.hash, file.data, ai, fields, vendorKey(fields.vendor_name), numberKey(fields.invoice_number)],
    );
    await client.query("insert into invoice_events (invoice_id, action, details) values ($1, 'uploaded', $2)", [rows[0].id, { model }]);
    return rows[0].id as string;
  });
}

/**
 * Fills in GST for an invoice read before the tool looked for it. Only what was never read is filled in: amounts a
 * clerk typed are kept, and the tax total of a locked invoice is not touched.
 */
export const addGst = (id: string, read: Pick<Extraction, "tax" | "tax_lines">, model: string) =>
  transaction(async (client) => {
    const { row } = await lockInvoice(client, id);
    if (row.ai_data.tax_lines) return; // another tab was quicker
    const before = fieldsSchema.parse(row.fields);
    const fields = { ...before };
    if (before.tax_lines.every((line) => line.amount === null)) fields.tax_lines = read.tax_lines;
    const open = row.status === "extracted" || row.status === "review";
    const fillTax = open && before.tax === null && row.ai_data.tax === null;
    if (fillTax) fields.tax = read.tax;
    const ai = { ...row.ai_data, tax_lines: read.tax_lines, tax: fillTax ? read.tax : row.ai_data.tax };
    await client.query("update invoices set ai_data = $2, fields = $3 where id = $1", [id, ai, fields]);
    await log(client, id, "gst_read", { model, changes: diffFields(before, fields) });
  });

export function diffFields(before: Fields, after: Fields): Change[] {
  return (Object.keys(FIELD_LABELS) as (keyof Fields)[])
    .filter((key) => JSON.stringify(before[key]) !== JSON.stringify(after[key]))
    .map((key) => ({ field: key, from: before[key], to: after[key] }));
}

/** A refusal the clerk should read, with the HTTP status to send. */
export class Refusal extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

const log = (client: pg.PoolClient, id: string, action: InvoiceEvent["action"], details: object = {}) =>
  client.query("insert into invoice_events (invoice_id, action, details) values ($1, $2, $3)", [id, action, details]);

/** One change at a time, so two clerks cannot both pass the duplicate check, or delete an invoice while it is being approved. */
const lock = (client: pg.PoolClient) => client.query("select pg_advisory_xact_lock(1001)");

async function lockInvoice(client: pg.PoolClient, id: string) {
  if (!isId(id)) throw new Refusal(404, "Invoice not found.");
  await lock(client);
  const rows = await allInvoices(client);
  const row = rows.find((r) => r.id === id);
  if (!row) throw new Refusal(404, "Invoice not found.");
  return { row, rows };
}

export async function decide(id: string, { action, note, fields: input, compared, confirmed }: z.infer<typeof decisionSchema>) {
  if (action === "reject" && !note) throw new Refusal(400, "Give a reason for rejecting this invoice.");
  try {
    await transaction(async (client) => {
      const { row, rows } = await lockInvoice(client, id);
      if (row.status === "approved") throw new Refusal(409, "This invoice is already approved and locked.");
      if (row.status === "rejected") throw new Refusal(409, "This invoice is rejected and locked. Reopen it first.");

      // jsonb does not keep key order, so parse both sides into the same order before comparing.
      const before = fieldsSchema.parse(row.fields);
      const changes = diffFields(before, input);
      const flags = runChecks({ ...row, ai_data: { ...row.ai_data, ...fieldsSchema.parse(row.ai_data) }, fields: input }, rows, await pastPayments(client));

      if (action === "approve") {
        const problem = approvalProblem(flags, confirmed, compared);
        if (problem) throw new Refusal(409, problem);
      }
      const status = ({ approve: "approved", review: "review", reject: "rejected", save: row.status } as const)[action];
      await client.query(
        "update invoices set fields = $2, vendor_key = $3, number_key = $4, status = $5 where id = $1",
        [id, input, vendorKey(input.vendor_name), numberKey(input.invoice_number), status],
      );
      if (changes.length) await log(client, id, "edited", { changes });
      if (action === "approve") await log(client, id, "approved", { confirmed: flags.map((f) => f.message), note });
      if (action === "review") await log(client, id, "review", { reasons: flags.map((f) => f.message), note });
      if (action === "reject") await log(client, id, "rejected", { reasons: flags.map((f) => f.message), note });
    });
  } catch (error) {
    if ((error as { code?: string }).code === "23505")
      throw new Refusal(409, "Duplicate: this invoice has already been approved.");
    throw error;
  }
}

/** Undoes an approval or a rejection. The invoice goes back to review, never straight to approved. */
export const reopen = (id: string, note: string) =>
  transaction(async (client) => {
    const { row } = await lockInvoice(client, id);
    if (row.exported_at) throw new Refusal(409, "This invoice was already sent for payment, so its approval cannot be undone.");
    if (row.status !== "approved" && row.status !== "rejected") throw new Refusal(409, "This invoice is already open.");
    await client.query("update invoices set status = 'review' where id = $1", [id]);
    await log(client, id, "reopened", { note });
  });

/**
 * Hides the invoice. Its row and history stay in the database, so this can be undone.
 * One waiting for payment loses its approval, so undoing never puts it straight back in line to be paid.
 */
export const deleteInvoice = (id: string) =>
  transaction(async (client) => {
    const { row } = await lockInvoice(client, id);
    const status = row.status === "approved" && !row.exported_at ? "review" : row.status;
    await client.query("update invoices set deleted_at = now(), status = $2 where id = $1", [id, status]);
    await log(client, id, "deleted");
  });

export const restoreInvoice = (id: string) =>
  transaction(async (client) => {
    if (!isId(id)) throw new Refusal(404, "Invoice not found.");
    await lock(client);
    const { rowCount } = await client.query("update invoices set deleted_at = null where id = $1 and deleted_at is not null", [id]);
    if (!rowCount) throw new Refusal(404, "There is no deleted invoice to restore.");
    await log(client, id, "restored");
  });

/** Marks every approved invoice as sent for payment, once. Anything found among past payments is held back. */
export const exportForPayment = () =>
  transaction(async (client) => {
    await lock(client);
    const past = await pastPayments(client);
    const waiting = (await allInvoices(client)).filter((row) => row.status === "approved" && !row.exported_at);
    const ready = waiting.filter((row) => !alreadyPaid(row, past).length);
    if (!ready.length) throw new Refusal(409, waiting.length ? "Every approved invoice matches a past payment, so nothing was exported." : "There are no approved invoices waiting for payment.");
    const ids = ready.map((row) => row.id);
    // Whole milliseconds, because the time is also the batch id and JavaScript dates hold no more than that.
    const { rows } = await client.query("update invoices set exported_at = date_trunc('milliseconds', now()) where id = any($1::uuid[]) returning exported_at", [ids]);
    await client.query("insert into invoice_events (invoice_id, action) select unnest($1::uuid[]), 'exported'", [ids]);
    return { batch: (rows[0].exported_at as Date).toISOString(), count: ready.length, held: waiting.length - ready.length };
  });

/** Payments already in the list are left as they are, so importing the same file twice is harmless. */
export async function importPastPayments(payments: ImportedPayment[]) {
  const rows = payments.map((p) => ({ ...p, vendor_key: vendorKey(p.vendor) || p.vendor.toLowerCase(), number_key: numberKey(p.invoice_number) || p.invoice_number }));
  const { rowCount } = await pool().query(
    `insert into past_payments (vendor, tax_id, invoice_number, total, paid_on, vendor_key, number_key)
     select vendor, tax_id, invoice_number, total, paid_on, vendor_key, number_key
     from jsonb_to_recordset($1::jsonb) as p(vendor text, tax_id text, invoice_number text, total double precision, paid_on text, vendor_key text, number_key text)
     on conflict do nothing`,
    [JSON.stringify(rows)],
  );
  return rowCount ?? 0;
}
