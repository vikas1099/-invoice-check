import assert from "node:assert/strict";
import { test } from "node:test";
import { approvalProblem, csvCell, isAmbiguousDate, numberKey, runChecks, toPaise, vendorKey } from "./checks.ts";
import type { Extraction, Fields, InvoiceRow, Status } from "./schema.ts";

const base: Fields = {
  document_type: "invoice",
  invoice_count: 1,
  vendor_name: "Northgate Supplies Ltd",
  vendor_tax_id: "36AAAAA0001A1Z1",
  invoice_number: "INV-1001",
  invoice_date: "2026-12-01",
  due_date: "2026-12-31",
  currency: "INR",
  line_items: [
    { description: "Paper", quantity: 3, unit_price: 19.99, amount: 59.97 },
    { description: "Toner", quantity: 1, unit_price: 40.03, amount: 40.03 },
  ],
  subtotal: 100,
  tax: 20,
  other_charges: null,
  total: 120,
};
const extraction = (fields: Fields, extra: Partial<Extraction> = {}): Extraction => ({
  ...fields,
  invoice_date_printed: "1 December 2026",
  due_date_printed: "31 December 2026",
  has_alterations: false,
  has_instructions: false,
  scan_quality: "good",
  confidence: {
    vendor_name: "high", invoice_number: "high", invoice_date: "high", due_date: "high",
    line_items: "high", subtotal: "high", tax: "high", total: "high",
  },
  ...extra,
});
let n = 0;
const row = (change: Partial<Fields> = {}, extra: Partial<InvoiceRow> = {}): InvoiceRow => {
  const fields = { ...base, ...change };
  n++;
  return {
    id: `id-${n}`, file_name: "a.pdf", file_type: "application/pdf", file_hash: `hash-${n}`,
    ai_data: extraction(fields), fields, status: "extracted",
    created_at: new Date(Date.UTC(2026, 11, 10, 0, 0, n)).toISOString(), ...extra,
  };
};
const codes = (r: InvoiceRow, others: InvoiceRow[] = []) =>
  runChecks(r, others, "2027-01-01").map((f) => f.code.replace(/:id-\d+$/, ""));

test("a correct invoice has no flags", () => assert.deepEqual(codes(row()), []));

test("each broken field is flagged", () => {
  const cases: [Partial<Fields>, string][] = [
    [{ vendor_name: " " }, "missing:vendor_name"],
    [{ invoice_number: "--" }, "missing:invoice_number"],
    [{ invoice_date: null }, "missing:invoice_date"],
    [{ invoice_date: "2026-02-30" }, "invalid_date"],
    [{ invoice_date: "2027-01-02", due_date: null }, "future_date"],
    [{ due_date: "2026-11-30" }, "due_before_invoice"],
    [{ due_date: "soon" }, "invalid_due_date"],
    [{ total: null }, "missing:total"],
    [{ total: 210 }, "total_sum"],
    [{ subtotal: 840, total: 860 }, "lines_sum"],
    [{ line_items: [] }, "missing:line_items"],
    [{ document_type: "credit_note" }, "not_invoice"],
    [{ invoice_count: 2 }, "invoice_count"],
    [{ currency: "EUR" }, "currency"],
    [{ currency: null }, "currency"],
  ];
  for (const [change, code] of cases) assert.ok(codes(row(change)).includes(code), code);
});

test("line maths is checked", () => {
  const items = [{ description: "Paper", quantity: 3, unit_price: 20, amount: 100 }];
  assert.deepEqual(codes(row({ line_items: items })), ["line_math:0"]);
  assert.deepEqual(codes(row({ line_items: [{ ...items[0], amount: null }] })), ["line_missing:0"]);
});

test("tax-inclusive lines, discounts and missing subtotals are accepted", () => {
  const line = (amount: number) => [{ description: "Service", quantity: null, unit_price: null, amount }];
  assert.deepEqual(codes(row({ line_items: line(120) })), []);
  assert.deepEqual(codes(row({ line_items: line(110), subtotal: 110, other_charges: -10 })), []);
  assert.deepEqual(codes(row({ subtotal: null })), []);
});

test("rounding is to the paisa, with 1 paisa tolerance", () => {
  assert.equal(toPaise(1.005), 101);
  assert.equal(toPaise(0.1 + 0.2), 30);
  assert.deepEqual(codes(row({ total: 120.01 })), []);
  assert.deepEqual(codes(row({ total: 120.02 })), ["total_sum"]);
});

test("an edit clears low confidence, but a changed key value needs confirming", () => {
  const r = row();
  r.ai_data.confidence.total = "low";
  r.ai_data.total = 126;
  r.fields = { ...r.fields, total: 126 };
  assert.ok(codes(r).includes("confidence:total"));
  r.fields = { ...r.fields, total: 120 };
  assert.deepEqual(codes(r), ["edited:total:120"]);
});

test("ambiguous dates, poor scans, planted instructions and alterations need confirming", () => {
  assert.equal(isAmbiguousDate("07/12/2026"), true);
  assert.equal(isAmbiguousDate("27/12/2026"), false);
  assert.equal(isAmbiguousDate("12/12/2026"), false);
  assert.equal(isAmbiguousDate("7 Dec 2026"), false);
  const r = row();
  r.ai_data = extraction(r.fields, { invoice_date_printed: "01/12/2026", has_alterations: true, scan_quality: "poor", has_instructions: true });
  assert.deepEqual(codes(r), ["ambiguous:invoice_date", "scan_quality", "instructions", "alterations"]);
});

test("duplicates", () => {
  const approved = (change: Partial<Fields> = {}, extra: Partial<InvoiceRow> = {}) =>
    row(change, { status: "approved" as Status, ...extra });
  assert.equal(numberKey("inv 1001"), numberKey("INV-1001"));
  assert.equal(vendorKey("Asha Traders Pvt. Ltd."), vendorKey("ASHA TRADERS PRIVATE LIMITED"));
  assert.equal(vendorKey("Smith & Sons Ltd."), vendorKey("SMITH AND SONS LIMITED"));

  const variant = { vendor_name: "NORTHGATE SUPPLIES LIMITED", vendor_tax_id: null, invoice_number: "inv 1001" };
  assert.deepEqual(codes(row(variant), [approved()]), ["duplicate"]);
  assert.deepEqual(codes(row({ vendor_name: "Northgate Group" }), [approved()]), ["duplicate"]); // same tax number
  assert.deepEqual(codes(row({ invoice_number: "X9" }, { file_hash: "same" }), [approved({}, { file_hash: "same" })]), ["duplicate"]);
  assert.deepEqual(codes(row({ invoice_number: "INV-1002" }), [approved()]), ["possible_duplicate"]);
  assert.deepEqual(codes(row({ invoice_number: "INV-1002" }), [approved({ invoice_date: "2026-08-01", due_date: null })]), []);
  assert.deepEqual(codes(row({ vendor_name: "Other Co", vendor_tax_id: null }), [approved()]), ["possible_duplicate"]);
  assert.deepEqual(codes(row(), [row()]), []); // undecided uploads do not count
});

test("two copies in review do not block each other", () => {
  const first = row({}, { status: "review" });
  const second = row({}, { status: "review" });
  assert.deepEqual(codes(first, [second]), []);
  assert.deepEqual(codes(second, [first]), ["duplicate"]);
});

test("approval needs no blockers, every confirmation and the comparison", () => {
  const block = { code: "a", level: "block" as const, message: "Blocked" };
  const confirm = { code: "b", level: "confirm" as const, message: "Look" };
  assert.equal(approvalProblem([block], ["a"], true), "Blocked");
  assert.match(approvalProblem([confirm], [], true)!, /Confirm this first/);
  assert.match(approvalProblem([confirm], ["b"], false)!, /Compare/);
  assert.equal(approvalProblem([confirm], ["b"], true), null);
});

test("CSV cells cannot run as formulas", () => {
  assert.equal(csvCell("=1+1"), `"'=1+1"`);
  assert.equal(csvCell('a "b"'), '"a ""b"""');
  assert.equal(csvCell(-5), '"-5"');
  assert.equal(csvCell(null), '""');
});
