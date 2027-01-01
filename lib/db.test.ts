import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { after, before, test } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { PGLiteSocketServer } from "@electric-sql/pglite-socket";
import { createInvoice, decide, getInvoice } from "./db.ts";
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
  invoice_number, invoice_date: "2026-12-01", due_date: null, currency: "GBP",
  line_items: [{ description: "Paper", quantity: 1, unit_price: 100, amount: 100 }],
  subtotal: 100, tax: 20, other_charges: null, total: 120,
  invoice_date_printed: "1 December 2026", due_date_printed: null, has_alterations: false, scan_quality: "good", has_instructions: false,
  confidence: { vendor_name: "high", invoice_number: "high", invoice_date: "high", due_date: "high",
    line_items: "high", subtotal: "high", tax: "high", total: "high" },
  ...change,
});
const upload = (hash: string, data: Extraction) =>
  createInvoice({ name: "a.pdf", type: "application/pdf", hash, data: Buffer.from("x") }, data, "test-model");
const body = (action: "save" | "approve" | "review", data: Extraction, change: Partial<Fields> = {}) =>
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
  const other = { line_items: [{ description: "Ink", quantity: 1, unit_price: 50, amount: 50 }], subtotal: 50, tax: 10, total: 60 };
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
