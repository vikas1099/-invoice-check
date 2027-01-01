import assert from "node:assert/strict";
import { test } from "node:test";
import { csvCell, parseCsv, readPastPayments, toCsv } from "./csv.ts";

test("CSV cells cannot run as formulas", () => {
  assert.equal(csvCell("=1+1"), `"'=1+1"`);
  assert.equal(csvCell('a "b"'), '"a ""b"""');
  assert.equal(csvCell(-5), '"-5"');
  assert.equal(csvCell(null), '""');
});

test("CSV files are read with quotes, commas, line breaks and a byte order mark", () => {
  assert.deepEqual(parseCsv('\uFEFFa,"b, c"\r\n"say ""hi""","two\nlines"\r\n,'), [["a", "b, c"], ['say "hi"', "two\nlines"], ["", ""]]);
  const rows = [["Vendor", "Note"], ['A "B", Ltd', "one\r\ntwo"], ["₹ अ", "5"]];
  assert.deepEqual(parseCsv(toCsv(rows)), rows);
});

test("past payments are read", () => {
  const { payments, problems } = readPastPayments(
    'Supplier Name,Bill No.,Amount,Payment Date,GST No\nAsha Traders,A-1,"₹1,20,500.50",5/12/2026,X1\nBala & Co,B-2,Rs. 900,2026-12-31,\nCity Signs,C-3,,,\n',
  );
  assert.deepEqual(problems, []);
  assert.deepEqual(payments, [
    { vendor: "Asha Traders", invoice_number: "A-1", total: 120500.5, paid_on: "2026-12-05", tax_id: "X1" },
    { vendor: "Bala & Co", invoice_number: "B-2", total: 900, paid_on: "2026-12-31", tax_id: null },
    { vendor: "City Signs", invoice_number: "C-3", total: null, paid_on: null, tax_id: null },
  ]);
  // A file this tool exported can be imported, including a name protected from running as a formula.
  const exported = readPastPayments(toCsv([["Vendor", "GSTIN", "Invoice number", "Total"], ["-Dash Ltd", null, "=7", 10]]));
  assert.deepEqual(exported.payments, [{ vendor: "-Dash Ltd", invoice_number: "=7", total: 10, paid_on: null, tax_id: null }]);
});

test("rows that cannot be used are reported, not guessed", () => {
  const { payments, problems } = readPastPayments("Vendor,Invoice number,Total,Paid on\n,1,5,\nA,,5,\nA,3,five,\nA,4,5,31/02/2026\nA,5,-5,\nA,6,5,\n");
  assert.deepEqual(payments.map((p) => p.invoice_number), ["6"]);
  assert.deepEqual(problems.map((p) => p.slice(0, 6)), ["Row 2:", "Row 3:", "Row 4:", "Row 5:", "Row 6:"]);
  for (const text of ["Vendor,Total\nA,5", "Invoice number\n1", ""]) assert.match(readPastPayments(text).problems[0], /first row must name the columns/);
});

test("the payment date is used when the file also has an invoice date", () => {
  const { payments } = readPastPayments("Vendor,Invoice number,Invoice date,Payment date\nA,1,2026-11-01,2026-12-05");
  assert.equal(payments[0].paid_on, "2026-12-05");
});

test("a reported row number matches the spreadsheet when there are blank rows", () => {
  assert.match(readPastPayments("Vendor,Invoice number\nA,1\n\nB,\n").problems[0], /^Row 4:/);
});

test("this tool's own payment and history files can be imported as past payments", () => {
  for (const taxColumn of ["GSTIN", "GSTIN / tax number"]) {
    const file = toCsv([["Vendor", taxColumn, "Invoice number", "GST %", "Tax amount", "Total invoice value"], ["Acme", "36AAAAA0001A1Z2", "7", "18%", 18, 118]]);
    assert.deepEqual(readPastPayments(file).payments.map((p) => [p.tax_id, p.total]), [["36AAAAA0001A1Z2", 118]]);
  }
});
