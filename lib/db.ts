import pg from "pg";
import { approvalProblem, FIELD_LABELS, numberKey, runChecks, vendorKey, type Flag } from "./checks.ts";
import type { Change, decisionSchema, Extraction, Fields, InvoiceEvent, InvoiceRow } from "./schema.ts";
import { fieldsSchema } from "./schema.ts";
import type { z } from "zod";

// Kept on globalThis so hot reload in development does not open a new pool each time.
const store = globalThis as unknown as { pool?: pg.Pool };
function pool() {
  if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is not set");
  store.pool ??= new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 5, idleTimeoutMillis: 5000 });
  return store.pool;
}

const COLUMNS = "id, file_name, file_type, file_hash, ai_data, fields, status, created_at";
const toRow = (r: Omit<InvoiceRow, "created_at"> & { created_at: Date }): InvoiceRow => ({
  ...r,
  created_at: r.created_at.toISOString(),
});
type Db = pg.Pool | pg.PoolClient;

// shortcut: loads every invoice (without files) to check duplicates in one place; filter in SQL past a few thousand rows
async function allInvoices(db: Db): Promise<InvoiceRow[]> {
  const { rows } = await db.query(`select ${COLUMNS} from invoices order by created_at desc`);
  return rows.map(toRow);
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
  const rows = await allInvoices(pool());
  return rows.map((row) => ({ ...row, flags: row.status === "approved" ? [] : runChecks(row, rows) }));
}

export const isId = (id: string) => /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id);

export async function getInvoice(id: string): Promise<(CheckedInvoice & { events: InvoiceEvent[] }) | null> {
  if (!isId(id)) return null;
  const invoice = (await listInvoices()).find((row) => row.id === id);
  if (!invoice) return null;
  const { rows } = await pool().query(
    "select id, action, details, created_at from invoice_events where invoice_id = $1 order by id",
    [id],
  );
  return { ...invoice, events: rows.map((e) => ({ ...e, created_at: e.created_at.toISOString() })) };
}

export async function getFile(id: string) {
  if (!isId(id)) return null;
  const { rows } = await pool().query("select file_name, file_type, file_data from invoices where id = $1", [id]);
  return (rows[0] as { file_name: string; file_type: string; file_data: Buffer } | undefined) ?? null;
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

export async function decide(id: string, { action, fields: input, compared, confirmed }: z.infer<typeof decisionSchema>) {
  if (!isId(id)) throw new Refusal(404, "Invoice not found.");
  try {
    await transaction(async (client) => {
      // One decision at a time, so two clerks cannot both pass the duplicate check.
      await client.query("select pg_advisory_xact_lock(1001)");
      const rows = await allInvoices(client);
      const row = rows.find((r) => r.id === id);
      if (!row) throw new Refusal(404, "Invoice not found.");
      if (row.status === "approved") throw new Refusal(409, "This invoice is already approved and locked.");

      // jsonb does not keep key order, so parse both sides into the same order before comparing.
      const before = fieldsSchema.parse(row.fields);
      const changes = diffFields(before, input);
      const flags = runChecks({ ...row, ai_data: { ...row.ai_data, ...fieldsSchema.parse(row.ai_data) }, fields: input }, rows);

      if (action === "approve") {
        const problem = approvalProblem(flags, confirmed, compared);
        if (problem) throw new Refusal(409, problem);
      }
      const status = action === "approve" ? "approved" : action === "review" ? "review" : row.status;
      await client.query(
        "update invoices set fields = $2, vendor_key = $3, number_key = $4, status = $5 where id = $1",
        [id, input, vendorKey(input.vendor_name), numberKey(input.invoice_number), status],
      );
      const log = (name: string, details: object) =>
        client.query("insert into invoice_events (invoice_id, action, details) values ($1, $2, $3)", [id, name, details]);
      if (changes.length) await log("edited", { changes });
      if (action === "approve") await log("approved", { confirmed: flags.map((f) => f.message) });
      if (action === "review") await log("review", { reasons: flags.map((f) => f.message) });
    });
  } catch (error) {
    if ((error as { code?: string }).code === "23505")
      throw new Refusal(409, "Duplicate: this invoice has already been approved.");
    throw error;
  }
}
