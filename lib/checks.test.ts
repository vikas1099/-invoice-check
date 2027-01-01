import assert from "node:assert/strict";
import { test } from "node:test";
import { approvalProblem, byUrgency, checklist, effectiveRate, flagField, gstText, isAmbiguousDate, numberKey, runChecks, toPaise, urgency, vendorKey } from "./checks.ts";
import { gstinCheckDigit } from "./india.ts";
import type { Extraction, Fields, InvoiceRow, PastPayment, Status } from "./schema.ts";

const gstin = "36AAAAA0001A1Z" + gstinCheckDigit("36AAAAA0001A1Z"); // made up

const base: Fields = {
  document_type: "invoice",
  invoice_count: 1,
  vendor_name: "Northgate Supplies Ltd",
  vendor_tax_id: gstin,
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
  tax_lines: [],
  other_charges: null,
  total: 120,
};
const extraction = (fields: Fields, extra: Partial<Extraction> = {}): Extraction => ({
  ...fields,
  invoice_date_printed: "1 December 2026",
  due_date_printed: "31 December 2026",
  total_in_words: null,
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
    created_at: new Date(Date.UTC(2026, 11, 10, 0, 0, n)).toISOString(), exported_at: null, ...extra,
  };
};
const today = "2027-01-01";
const codes = (r: InvoiceRow, others: InvoiceRow[] = [], past: PastPayment[] = []) =>
  runChecks(r, others, past, today).map((f) => f.code.replace(/:id-\d+$/, ""));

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

type Gst = Fields["tax_lines"][number];
const gst = (type: Gst["type"], rate: number | null, amount: number, taxable_value: number | null = null): Gst => ({ type, rate, amount, taxable_value });
const gstCodes = (tax_lines: Gst[], change: Partial<Fields> = {}) => codes(row({ tax_lines, ...change })).map((code) => code.split(":")[0]);

test("correct GST rows pass, whichever way they are printed", () => {
  assert.deepEqual(gstCodes([gst("IGST", 20, 20)]), []);
  assert.deepEqual(gstCodes([gst("CGST", 10, 10), gst("SGST", 10, 10)]), []);
  assert.deepEqual(gstCodes([gst("CGST", 10, 10, 100), gst("UTGST", 10, 10, 100)]), []);
  assert.deepEqual(gstCodes([gst("IGST", 18, 14.4, 80), gst("IGST", 28, 5.6, 20)]), []); // two rates
  assert.deepEqual(gstCodes([gst("IGST", 18, 14.4), gst("IGST", 28, 5.6)]), []); // no taxable values, so the rates cannot be checked
  assert.deepEqual(gstCodes([gst("GST", null, 20)]), []);
  assert.deepEqual(gstCodes([gst("IGST", 20, 20.9)]), []); // rounded by the supplier
  assert.deepEqual(gstCodes([gst("IGST", 10, 20)], { subtotal: 100, other_charges: 100, total: 220 }), []); // delivery taxed too
});

test("wrong GST rows need confirming, and jump to the GST table", () => {
  assert.deepEqual(gstCodes([gst("IGST", 18, 20)]), ["gst_rate"]);
  assert.deepEqual(gstCodes([gst("IGST", 18, 14.4, 80)]), ["gst_sum"]);
  assert.deepEqual(gstCodes([gst("CGST", 10, 10), gst("IGST", 10, 10)]), ["gst_mixed", "gst_halves"]);
  assert.deepEqual(gstCodes([gst("CGST", 12, 12), gst("SGST", 8, 8)]), ["gst_halves"]);
  assert.equal(flagField("gst_sum:1440:20"), "tax_lines");
  const r = row({ tax_lines: [gst("IGST", 18, 20)] });
  assert.ok(checklist(runChecks(r, [], [], today), r.fields).some((item) => item.label === "GST" && item.level === "confirm"));
  assert.equal(checklist([], base).some((item) => item.label.startsWith("GST adds")), false); // nothing to check, so nothing is claimed
});

test("GST is written out, and worked out when it is not printed", () => {
  assert.equal(gstText([gst("CGST", 2.5, 100), gst("CESS", null, 5)]), "CGST 2.5%: 100.00; CESS: 5.00");
  assert.equal(effectiveRate({ ...base, subtotal: 270000, tax: 48600 }), 18);
  assert.equal(effectiveRate({ ...base, subtotal: null }), null);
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

test("a wrong GSTIN needs confirming, but only on rupee invoices", () => {
  const wrong = gstin.replace("0001", "0007");
  assert.deepEqual(codes(row({ vendor_tax_id: wrong })), [`gstin:${wrong}`]);
  assert.deepEqual(codes(row({ vendor_tax_id: null })), []);
  assert.deepEqual(codes(row({ vendor_tax_id: "GB123", currency: "GBP" })), ["currency"]);
});

test("the amount in words must match the total", () => {
  const words = (total_in_words: string | null | undefined, change: Partial<Fields> = {}) => {
    const r = row(change);
    r.ai_data = extraction(r.fields, { total_in_words: total_in_words as string | null });
    return codes(r);
  };
  assert.deepEqual(words("INR One Hundred Twenty Only"), []);
  assert.deepEqual(words("INR Two Hundred Ten Only"), ["words:120"]);
  assert.deepEqual(words("INR One Hundrcd Twenty Only"), []); // unreadable
  assert.deepEqual(words(null), []);
  assert.deepEqual(words(undefined), []); // read before this field existed
});

test("past payments are duplicates, and the warning carries the earlier record", () => {
  const paid = (change: Partial<PastPayment> = {}): PastPayment =>
    ({ id: "5", vendor: "NORTHGATE SUPPLIES LIMITED", tax_id: null, invoice_number: "inv 1001", total: 120, paid_on: "2026-12-05", ...change });
  assert.deepEqual(codes(row(), [], [paid()]), ["duplicate:past-5"]);
  assert.deepEqual(codes(row(), [], [paid({ vendor: "N. Supplies", tax_id: gstin })]), ["duplicate:past-5"]);
  assert.deepEqual(codes(row(), [], [paid({ vendor: "Other Co" })]), ["possible_duplicate:past-5"]);
  assert.deepEqual(codes(row(), [], [paid({ invoice_number: "INV-0990" })]), ["possible_duplicate:past-5"]);
  assert.deepEqual(codes(row(), [], [paid({ invoice_number: "INV-0990", paid_on: null })]), []);

  const [past] = runChecks(row(), [], [paid()], today);
  assert.deepEqual(past.match, {
    invoiceId: null, vendor: "NORTHGATE SUPPLIES LIMITED", number: "inv 1001", date: "2026-12-05", total: 120, currency: "INR",
    state: "was already paid on 5 December 2026",
  });
  const earlier = row({}, { status: "approved" });
  const state = (extra: Partial<InvoiceRow>) => runChecks(row(), [{ ...earlier, ...extra }], [], today)[0].match;
  assert.deepEqual(state({}), {
    invoiceId: earlier.id, vendor: base.vendor_name, number: "INV-1001", date: "2026-12-01", total: 120, currency: "INR", state: "is already approved",
  });
  assert.equal(state({ status: "review" })!.state, "is already in review");
  assert.equal(state({ exported_at: "2026-12-20T00:00:00.000Z" })!.state, "was already sent for payment");
  assert.deepEqual(codes(row(), [row({}, { status: "rejected" })]), []);
});

test("urgency follows the due date", () => {
  const cases: [string | null, string | undefined][] = [
    ["2026-12-30", "2 days overdue"], ["2026-12-31", "1 day overdue"], ["2027-01-01", "Due today"], ["2027-01-02", "Due tomorrow"],
    ["2027-01-08", "Due in 7 days"], ["2027-01-09", undefined], [null, undefined], ["soon", undefined],
  ];
  for (const [due, label] of cases) assert.equal(urgency(due, today)?.label, label, String(due));
  assert.equal(urgency("2027-01-01", today)!.tone, "bad");
  assert.equal(urgency("2027-01-02", today)!.tone, "warn");

  const [waitingLongest, newer, late, soon] = [row({ due_date: null }), row({ due_date: null }), row({ due_date: "2026-12-01" }), row({ due_date: "2027-01-03" })];
  assert.deepEqual([newer, soon, waitingLongest, late].sort(byUrgency), [late, soon, waitingLongest, newer]);
});

test("the checklist shows what passed and what did not", () => {
  const list = (r: InvoiceRow, others: InvoiceRow[] = []) => checklist(runChecks(r, others, [], today), r.fields);
  assert.deepEqual(list(row()).map((item) => item.level), Array(6).fill("ok"));
  assert.equal(list(row({ vendor_tax_id: null })).some((item) => item.label.includes("GSTIN")), false); // nothing was checked
  const bad = list(row({ total: 210, currency: "EUR" }), [row({}, { status: "approved" })]);
  assert.deepEqual(bad.filter((item) => item.level !== "ok"), [
    { label: "Duplicate", level: "block" }, { label: "Sums", level: "block" }, { label: "Reading", level: "confirm" },
  ]);
});

test("a warning points to the field it is about", () => {
  const cases: [string, string | null][] = [
    ["missing:total", "total"], ["edited:vendor_name:A: B", "vendor_name"], ["ambiguous:due_date", "due_date"], ["confidence:tax,total", "tax"],
    ["line_math:2", "line-2"], ["line_missing:0", "line-0"], [`gstin:${gstin}`, "vendor_tax_id"], ["words:120", "total"],
    ["lines_sum", "subtotal"], ["future_date", "invoice_date"], ["due_before_invoice", "due_date"], ["scan_quality", null], ["duplicate:id-1", null],
  ];
  for (const [code, field] of cases) assert.equal(flagField(code), field, code);
});
