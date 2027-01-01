import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { after, before, test } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { PGLiteSocketServer } from "@electric-sql/pglite-socket";
import {
  addGst, createInvoice, decide, deleteInvoice, exportForPayment, findByHash, getFile, getInvoice, importPastPayments, listInvoices, paymentFile, reopen, restoreInvoice,
} from "./db.ts";
import type { Extraction, Fields } from "./schema.ts";
import { fieldsSchema } from "./schema.ts";

const port = 54329;
let server: PGLiteSocketServer;
let db: PGlite;
before(async () => {
  db = await PGlite.create();
  await db.exec(readFileSync("db/schema.sql", "utf8"));
  server = new PGLiteSocketServer({ db, port, host: "127.0.0.1", maxConnections: 10 });
  await server.start();
  process.env.DATABASE_URL = `postgres://postgres:postgres@127.0.0.1:${port}/postgres`;
});
after(async () => {
  await (globalThis as unknown as { pool?: { end(): Promise<void> } }).pool?.end();
  await server.stop();
  await db.close();
});

const ai = (invoice_number: string, change: Partial<Extraction> = {}): Extraction => ({
  document_type: "invoice", invoice_count: 1, vendor_name: "Northgate Supplies Ltd", vendor_tax_id: null,
  invoice_number, invoice_date: "2026-12-01", due_date: null, currency: "INR",
  line_items: [{ description: "Paper", quantity: 1, unit_price: 100, amount: 100 }],
  subtotal: 100, tax: 20, tax_lines: [{ type: "GST", rate: 20, taxable_value: null, amount: 20 }], other_charges: null, total: 120,
  invoice_date_printed: "1 December 2026", due_date_printed: null, total_in_words: null, has_alterations: false, scan_quality: "good", has_instructions: false,
  confidence: { vendor_name: "high", invoice_number: "high", invoice_date: "high", due_date: "high",
    line_items: "high", subtotal: "high", tax: "high", total: "high" },
  ...change,
});
const upload = (hash: string, data: Extraction) =>
  createInvoice({ name: "a.pdf", type: "application/pdf", hash, data: Buffer.from("x") }, data, "test-model");
const body = (action: "save" | "approve" | "review" | "reject", data: Extraction, change: Partial<Fields> = {}) =>
  ({ action, fields: fieldsSchema.parse({ ...data, ...change }), compared: true, confirmed: [] as string[] });

test("edit, review and approve are saved with an audit trail, then locked", async () => {
  const data = ai("A-1", { total: 210 });
  const id = await upload("h1", data);
  await assert.rejects(decide(id, body("approve", data)), /add up to/);
  assert.deepEqual((await getInvoice(id))!.events.map((e) => e.action), ["uploaded"]); // a refusal saves nothing

  await decide(id, body("review", data));
  await decide(id, body("save", data, { total: 120 }));
  await assert.rejects(decide(id, body("approve", data, { total: 120 })), /Confirm this first/);
  await decide(id, { ...body("approve", data, { total: 120 }), confirmed: ["edited:total:120"] });
  const saved = (await getInvoice(id))!;
  assert.equal(saved.status, "approved");
  assert.equal(saved.ai_data.total, 210); // the AI's reading is kept
  assert.deepEqual(saved.events.map((e) => e.action), ["uploaded", "review", "edited", "approved"]);
  assert.deepEqual(saved.events[2].details.changes, [{ field: "total", from: 210, to: 120 }]);
  await assert.rejects(decide(id, body("save", data)), /locked/);
});

test("only one of two simultaneous approvals succeeds", async () => {
  const other = { line_items: [{ description: "Ink", quantity: 1, unit_price: 50, amount: 50 }], subtotal: 50, tax: 10, tax_lines: [], total: 60 };
  const [one, two] = [ai("B-7", other), ai("b 7", { ...other, vendor_name: "Northgate Supplies Limited" })];
  const ids = [await upload("h2", one), await upload("h3", two)];
  const results = await Promise.allSettled([decide(ids[0], body("approve", one)), decide(ids[1], body("approve", two))]);
  assert.deepEqual(results.map((r) => r.status).sort(), ["fulfilled", "rejected"]);
  assert.match((results.find((r) => r.status === "rejected") as PromiseRejectedResult).reason.message, /Duplicate/);
});

test("unknown ids are refused", async () => {
  await assert.rejects(decide("nope", body("save", ai("C-1"))), /not found/);
  assert.equal(await getInvoice("nope"), null);
});

const actions = async (id: string) => (await getInvoice(id))!.events.map((e) => e.action);
/** Each invoice gets its own vendor, so the tests do not see each other's as possible duplicates. */
const approved = async (number: string) => {
  const data = ai(number, { vendor_name: `Vendor ${number}` });
  const id = await upload(`hash-${number}`, data);
  await decide(id, body("approve", data));
  return id;
};
const payment = (vendor: string, invoice_number: string) => ({ vendor, invoice_number, total: 120, paid_on: "2026-12-05", tax_id: null });

test("rejecting needs a reason, then locks the invoice until it is reopened for review", async () => {
  const data = ai("D-1", { vendor_name: "Vendor D-1", total: 210 });
  const id = await upload("d1", data);
  await assert.rejects(decide(id, body("reject", data)), /Give a reason/);
  await decide(id, { ...body("reject", data), note: "Never ordered" });
  const rejected = (await getInvoice(id))!;
  assert.deepEqual([rejected.status, rejected.flags], ["rejected", []]);
  assert.equal(rejected.events[1].details.note, "Never ordered");
  assert.match(rejected.events[1].details.reasons![0], /add up to/);
  await assert.rejects(decide(id, body("save", data)), /rejected and locked/);
  await reopen(id, "Rejected by mistake");
  assert.equal((await getInvoice(id))!.status, "review");
  assert.deepEqual(await actions(id), ["uploaded", "rejected", "reopened"]);
  await assert.rejects(reopen(id, "Again"), /already open/);
});

test("deleting an approved invoice cancels the approval, so a correct copy can be approved and undo never restores both", async () => {
  const id = await approved("E-1");
  await deleteInvoice(id);
  const copy = ai("E-1", { vendor_name: "Vendor E-1" });
  const copyId = await upload("e1-copy", copy);
  await decide(copyId, body("approve", copy));
  await restoreInvoice(id);
  const restored = (await getInvoice(id))!;
  assert.equal(restored.status, "review");
  assert.match(restored.flags[0].message, /already approved/);
  await deleteInvoice(id);
  await deleteInvoice(copyId);
});

test("delete hides an invoice, and restore brings it back with its history", async () => {
  const id = await upload("f1", ai("F-1"));
  assert.equal((await findByHash("f1"))!.id, id);
  await deleteInvoice(id);
  assert.equal(await getInvoice(id), null);
  assert.equal(await getFile(id), null);
  assert.equal(await findByHash("f1"), null); // so the file can be uploaded again
  assert.equal((await listInvoices()).some((row) => row.id === id), false);
  await assert.rejects(decide(id, body("save", ai("F-1"))), /not found/);
  await restoreInvoice(id);
  assert.deepEqual(await actions(id), ["uploaded", "deleted", "restored"]);
  await assert.rejects(restoreInvoice(id), /no deleted invoice/);
  await deleteInvoice(id);
});

test("approved invoices are exported once, and never one that was paid before", async () => {
  const paid = await approved("G-1");
  const added = [payment("VENDOR G-1 LTD", "g 1"), payment("Someone Else", "77")];
  assert.equal(await importPastPayments(added), 2);
  assert.equal(await importPastPayments(added), 0);
  assert.match((await getInvoice(paid))!.flags[0].message, /already paid on 5 December 2026/);

  const id = await approved("G-2");
  const results = await Promise.allSettled([exportForPayment(), exportForPayment()]);
  assert.deepEqual(results.map((r) => r.status).sort(), ["fulfilled", "rejected"]);
  assert.match((results.find((r) => r.status === "rejected") as PromiseRejectedResult).reason.message, /matches a past payment/);
  const { batch, count, held } = (results.find((r) => r.status === "fulfilled") as PromiseFulfilledResult<Awaited<ReturnType<typeof exportForPayment>>>).value;

  const listed = await listInvoices();
  assert.equal(listed.filter((row) => row.exported_at === batch).length, count);
  assert.equal(listed.find((row) => row.id === id)!.exported_at, batch);
  assert.equal(held, 1);
  assert.equal(listed.find((row) => row.id === paid)!.exported_at, null);
  assert.deepEqual(await actions(id), ["uploaded", "approved", "exported"]);
  await assert.rejects(reopen(id, "Too late"), /already sent for payment/);

  const again = ai("G-2", { vendor_name: "Vendor G-2" });
  const rescan = await upload("g2-rescan", again);
  await assert.rejects(decide(rescan, body("approve", again)), /already sent for payment/);

  // Deleting a paid invoice hides it, but the payment is remembered.
  const file = (await paymentFile(batch)).map((row) => row.id);
  await deleteInvoice(id);
  assert.equal(await getInvoice(id), null);
  assert.deepEqual((await paymentFile(batch)).map((row) => row.id), file);
  const [flag] = (await getInvoice(rescan))!.flags;
  assert.equal(flag.match!.invoiceId, null); // nothing to open
  assert.match(flag.message, /already sent for payment on .* and then deleted/);
  await assert.rejects(decide(rescan, body("approve", again)), /and then deleted/);
  await assert.rejects(decide(await upload("hash-G-2", again), body("approve", again)), /and then deleted/); // the very same file
  await restoreInvoice(id);
  assert.equal((await getInvoice(id))!.exported_at, batch); // still sent, so it cannot be sent twice
});

test("GST is filled in for invoices saved before it was read, keeping what a clerk typed", async () => {
  const igst = [{ type: "IGST" as const, rate: 20, taxable_value: 100, amount: 20 }];
  const old = async (number: string, status: string, fields: object) => {
    const id = await upload(`old-${number}`, ai(number, { vendor_name: `Vendor ${number}`, tax: null }));
    await db.query("update invoices set ai_data = ai_data - 'tax_lines', fields = (fields - 'tax_lines') || $2::jsonb, status = $3 where id = $1", [id, JSON.stringify(fields), status]);
    return id;
  };
  const open = await old("J-1", "extracted", { tax_lines: [{ type: "GST", rate: 18, taxable_value: null, amount: null }] });
  await addGst(open, { tax: 20, tax_lines: igst }, "test-model");
  await addGst(open, { tax: 99, tax_lines: [] }, "test-model"); // already read, so ignored
  const filled = (await getInvoice(open))!;
  assert.deepEqual([filled.fields.tax, filled.fields.tax_lines, filled.ai_data.tax_lines, filled.flags], [20, igst, igst, []]);
  assert.deepEqual(await actions(open), ["uploaded", "gst_read"]);

  const typed = [{ type: "GST", rate: 20, taxable_value: null, amount: 20 }];
  const locked = await old("J-2", "approved", { tax_lines: typed });
  await addGst(locked, { tax: 20, tax_lines: igst }, "test-model");
  const kept = (await getInvoice(locked))!;
  assert.deepEqual([kept.fields.tax, kept.fields.tax_lines, kept.status], [null, typed, "approved"]);
  await reopen(locked, "Test only");
  await deleteInvoice(locked);
  await deleteInvoice(open);
});

test("the next invoice is the most urgent other new one", async () => {
  const add = (number: string, due_date: string | null) => upload(`next-${number}`, ai(number, { vendor_name: `Vendor ${number}`, due_date }));
  const [late, later, none] = [await add("H-1", "2026-12-02"), await add("H-2", "2026-12-09"), await add("H-3", null)];
  assert.equal((await getInvoice(none))!.nextId, late);
  assert.equal((await getInvoice(late))!.nextId, later); // not itself
});

test("version 1 data survives the new schema, applied twice", async () => {
  const old = await PGlite.create();
  await old.exec(version1);
  await old.exec(`insert into invoices (file_name, file_type, file_hash, file_data, ai_data, fields, vendor_key, number_key, status)
    values ('a.pdf', 'application/pdf', 'h', 'x', '{"total": 5}', '{"total": 5}', 'v', '1', 'approved');
    insert into invoice_events (invoice_id, action, details) select id, 'approved', '{"note": "ok"}' from invoices`);
  const all = async () => [(await old.query("select * from invoices")).rows, (await old.query("select * from invoice_events")).rows] as Record<string, unknown>[][];
  const [[invoice], events] = await all();
  const schema = readFileSync("db/schema.sql", "utf8");
  await old.exec(schema);
  await old.exec(schema);
  assert.deepEqual(await all(), [[{ ...invoice, exported_at: null, deleted_at: null }], events]);
  await old.exec("update invoices set status = 'rejected'; insert into invoice_events (invoice_id, action) select id, 'rejected' from invoices");
  await assert.rejects(old.exec("update invoices set status = 'paid'"), /invoices_status_check/);
  await old.close();
});

const version1 = `create table if not exists invoices (
  id uuid primary key default gen_random_uuid(),
  file_name text not null,
  file_type text not null,
  file_hash text not null,
  file_data bytea not null, -- shortcut: fine at demo size, move to object storage for real volumes
  ai_data jsonb not null,   -- what the AI read, never changed
  fields jsonb not null,    -- current values, including clerk edits
  vendor_key text not null,
  number_key text not null,
  status text not null default 'extracted' check (status in ('extracted', 'review', 'approved')),
  created_at timestamptz not null default now()
);

-- Last line of defence: the database itself refuses a second approval.
create unique index if not exists one_approval_per_file on invoices (file_hash) where status = 'approved';
create unique index if not exists one_approval_per_invoice on invoices (vendor_key, number_key) where status = 'approved';

create table if not exists invoice_events (
  id bigint generated always as identity primary key,
  invoice_id uuid not null references invoices (id) on delete cascade,
  action text not null check (action in ('uploaded', 'edited', 'review', 'approved')),
  details jsonb not null default '{}',
  created_at timestamptz not null default now()
);
create index if not exists events_by_invoice on invoice_events (invoice_id);`;
