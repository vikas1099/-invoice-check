import type { Extraction, Fields } from "./schema.ts";

type GstRow = Fields["tax_lines"][number];
const paise = (amount: number) => Math.round(Number((amount * 100).toFixed(4)));
const add = (values: (number | null)[]) =>
  values.some((v) => v === null) ? null : values.reduce<number>((sum, v) => sum + paise(v!), 0) / 100;

/**
 * Tidies what the AI copied, so that the AI never has to add anything up. Many invoices print the percentage beside
 * each item only, and no total tax, so rows of the same type and rate are joined and a missing total is worked out.
 */
export function tidyGst<T extends Pick<Extraction, "tax" | "tax_lines">>(read: T): T {
  const joined: GstRow[] = [];
  for (const row of read.tax_lines) {
    if (joined.some((j) => j.type === row.type && j.rate === row.rate)) continue;
    const same = read.tax_lines.filter((r) => r.type === row.type && r.rate === row.rate);
    joined.push({ ...row, taxable_value: add(same.map((r) => r.taxable_value)), amount: add(same.map((r) => r.amount)) });
  }
  // The total for a type, printed without a percentage, repeats the rows that do have one.
  const tax_lines = joined.filter((row) => {
    const rated = joined.filter((r) => r.type === row.type && r.rate !== null);
    return row.rate !== null || !rated.length || add(rated.map((r) => r.amount)) !== row.amount;
  });
  return { ...read, tax_lines, tax: read.tax ?? (tax_lines.length ? add(tax_lines.map((r) => r.amount)) : null) };
}

/**
 * The invoice value worked out from its parts: items added up, GST added up, then both together (with any other
 * charges). It is shown beside the printed figures and never replaces them, so a supplier's wrong total is still seen.
 */
export function invoiceValue(f: Pick<Fields, "line_items" | "tax_lines" | "tax" | "other_charges" | "total">) {
  const items = f.line_items.length ? add(f.line_items.map((line) => line.amount)) : null;
  const tax = f.tax_lines.length ? add(f.tax_lines.map((row) => row.amount)) : (f.tax ?? 0); // no GST rows: use the printed tax
  const other = f.other_charges ?? 0;
  if (items === null || tax === null) return { taxable: items, tax, total: null };
  // Some invoices print item amounts with GST already inside, so the items alone reach the printed total.
  const taxInside = f.total !== null && Math.abs(paise(items) + paise(other) - paise(f.total)) <= 1;
  const taxable = taxInside ? add([items, -tax])! : items;
  return { taxable, tax, total: add([taxable, tax, other]) };
}

/** Each overall GST percentage and what it is made of: CGST 9% and SGST 9% are 18% together. */
export function gstRates(rows: GstRow[]): { rate: string; parts: string }[] {
  const percent = (value: number) => `${Number(value.toFixed(3))}%`;
  const groups: { total: number | null; rows: GstRow[] }[] = [];
  const isHalf = (r: GstRow) => ["CGST", "SGST", "UTGST"].includes(r.type);
  for (const row of rows) {
    const pair = isHalf(row) && row.rate !== null && groups.find((g) => g.rows.length === 1 && isHalf(g.rows[0]) && (g.rows[0].type === "CGST") !== (row.type === "CGST") && g.rows[0].rate === row.rate);
    if (pair) {
      pair.rows.push(row);
      pair.total = row.rate! * 2;
    } else groups.push({ total: row.rate, rows: [row] });
  }
  return groups.map(({ total, rows: parts }) => ({
    rate: total === null ? "Rate not printed" : percent(total),
    parts: parts.length === 1 ? parts[0].type : parts.map((r) => `${r.type} ${percent(r.rate!)}`).sort().join(" + "),
  }));
}

/** The amount columns shared by the payment file and the history file. */
export const AMOUNT_COLUMNS = ["Taxable amount", "GST %", "GST types", "CGST amount", "SGST / UTGST amount", "IGST amount", "Other GST and cess", "Tax amount", "Other charges", "Total invoice value"];

/** Uses the figures the clerk approved. A taxable or tax amount the invoice does not print is worked out. */
export function amountCells(f: Fields): (string | number | null)[] {
  const rates = gstRates(f.tax_lines);
  const value = invoiceValue(f);
  const of = (...types: GstRow["type"][]) => {
    const rows = f.tax_lines.filter((row) => types.includes(row.type));
    return rows.length ? add(rows.map((row) => row.amount)) : null;
  };
  return [
    f.subtotal ?? value.taxable, rates.map((r) => r.rate).join("; "), rates.map((r) => r.parts).join("; "),
    of("CGST"), of("SGST", "UTGST"), of("IGST"), of("GST", "CESS", "OTHER"), f.tax ?? value.tax, f.other_charges, f.total,
  ];
}
