import assert from "node:assert/strict";
import { test } from "node:test";
import { gstRates, invoiceValue, tidyGst } from "./gst.ts";
import type { Fields } from "./schema.ts";

type Row = Fields["tax_lines"][number];
const row = (type: Row["type"], rate: number | null, amount: number | null, taxable_value: number | null = null): Row => ({ type, rate, amount, taxable_value });

test("percentages printed beside each item are joined, and a missing total tax is worked out", () => {
  const tax_lines = [row("CGST", 9, 67500, 750000), row("SGST", 9, 67500, 750000), row("CGST", 9, 8820, 98000), row("SGST", 9, 8820, 98000)];
  assert.deepEqual(tidyGst({ tax: null, tax_lines }), { tax: 152640, tax_lines: [row("CGST", 9, 76320, 848000), row("SGST", 9, 76320, 848000)] });
  assert.equal(tidyGst({ tax: 5, tax_lines }).tax, 5); // a printed total is never replaced
  assert.equal(tidyGst({ tax: null, tax_lines: [row("IGST", 18, null)] }).tax, null);
  assert.equal(tidyGst({ tax: null, tax_lines: [] }).tax, null);
});

test("a type's total without a percentage is not counted again", () => {
  const rated = [row("CGST", 9, 90), row("SGST", 9, 90)];
  assert.deepEqual(tidyGst({ tax: null, tax_lines: [...rated, row("CGST", null, 90), row("SGST", null, 90)] }), { tax: 180, tax_lines: rated });
  assert.equal(tidyGst({ tax: null, tax_lines: [row("CGST", null, 90)] }).tax_lines.length, 1);
});

test("the overall percentage is shown with its types", () => {
  assert.deepEqual(gstRates([row("IGST", 18, 1)]), [{ rate: "18%", parts: "IGST" }]);
  assert.deepEqual(gstRates([row("SGST", 9, 1), row("CGST", 9, 1), row("CGST", 2.5, 1), row("UTGST", 2.5, 1)]), [
    { rate: "18%", parts: "CGST 9% + SGST 9%" }, { rate: "5%", parts: "CGST 2.5% + UTGST 2.5%" },
  ]);
  assert.deepEqual(gstRates([row("CGST", 9, 1)]), [{ rate: "9%", parts: "CGST" }]);
  assert.deepEqual(gstRates([row("GST", null, 1)]), [{ rate: "Rate not printed", parts: "GST" }]);
});

test("the invoice value is worked out from the items and the GST", () => {
  const items = (...amounts: (number | null)[]) => amounts.map((amount) => ({ description: "x", quantity: 1, unit_price: amount, amount }));
  const f = { line_items: items(750000, 98000), tax_lines: [row("CGST", 9, 76320), row("SGST", 9, 76320)], tax: null, other_charges: null, total: 1000640 };
  assert.deepEqual(invoiceValue(f), { taxable: 848000, tax: 152640, total: 1000640 });
  assert.equal(invoiceValue({ ...f, total: 1 }).total, 1000640); // a wrong printed total does not change it
  assert.equal(invoiceValue({ ...f, other_charges: -640 }).total, 1000000);
  assert.deepEqual(invoiceValue({ ...f, tax_lines: [], tax: 152640 }), { taxable: 848000, tax: 152640, total: 1000640 });
  assert.deepEqual(invoiceValue({ ...f, line_items: items(118), tax_lines: [row("IGST", 18, 18)], total: 118 }), { taxable: 100, tax: 18, total: 118 }); // GST inside the item price
  assert.equal(invoiceValue({ ...f, line_items: items(100, null) }).total, null); // never a total with a part missing
  assert.equal(invoiceValue({ ...f, line_items: [] }).total, null);
  assert.deepEqual(invoiceValue({ ...f, line_items: items(0.1, 0.2), tax_lines: [], total: null }), { taxable: 0.3, tax: 0, total: 0.3 });
});
