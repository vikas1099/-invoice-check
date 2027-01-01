export function csvCell(value: unknown) {
  let text = value === null || value === undefined ? "" : String(value);
  // A leading = + - @ can run as a formula when the file is opened in a spreadsheet.
  if (typeof value === "string" && /^[\s]*[=+\-@]/.test(text)) text = `'${text}`;
  return `"${text.replace(/"/g, '""')}"`;
}

/** The byte order mark makes Excel read the file as UTF-8. */
export const toCsv = (rows: unknown[][]) => "\uFEFF" + rows.map((row) => row.map(csvCell).join(",")).join("\r\n");

export function parseCsv(text: string): string[][] {
  const rows: string[][] = [[""]];
  let quoted = false;
  const source = text.replace(/^\uFEFF/, "");
  for (let i = 0; i < source.length; i++) {
    const char = source[i];
    const row = rows[rows.length - 1];
    if (quoted) {
      if (char !== '"') row[row.length - 1] += char;
      else if (source[i + 1] === '"') row[row.length - 1] += source[++i];
      else quoted = false;
    } else if (char === '"') quoted = true;
    else if (char === ",") row.push("");
    else if (char === "\n") rows.push([""]);
    else if (char !== "\r") row[row.length - 1] += char;
  }
  return rows;
}

// The first name found wins, so a payment date is preferred to an invoice date.
const COLUMNS: Record<string, string[]> = {
  vendor: ["vendor", "vendorname", "supplier", "suppliername", "party", "partyname"],
  invoice_number: ["invoicenumber", "invoiceno", "invoice", "billno", "billnumber"],
  total: ["totalinvoicevalue", "invoicevalue", "total", "amount", "invoiceamount", "paidamount", "totalamount"],
  paid_on: ["paidon", "paiddate", "paymentdate", "date", "invoicedate"],
  tax_id: ["gstin", "gstintaxnumber", "gstno", "taxid", "taxnumber", "gst"],
};
export type ImportedPayment = { vendor: string; invoice_number: string; total: number | null; paid_on: string | null; tax_id: string | null };

/** Accepts YYYY-MM-DD, and day-first dates such as 31/12/2026. */
function toIsoDate(value: string): string | null {
  const iso = value.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  const local = value.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/);
  const [y, m, d] = iso ? [iso[1], iso[2], iso[3]] : local ? [local[3], local[2], local[1]] : ["", "", ""];
  const result = `${y}-${m.padStart(2, "0")}-${d.padStart(2, "0")}`;
  const date = new Date(`${result}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(result) ? result : null;
}

/** Reads past payments. Rows that cannot be used are reported, never guessed. */
export function readPastPayments(text: string): { payments: ImportedPayment[]; problems: string[] } {
  const [header = [], ...rows] = parseCsv(text);
  const names = header.map((cell) => cell.toLowerCase().replace(/[^a-z]/g, ""));
  const at = Object.fromEntries(Object.entries(COLUMNS).map(([key, options]) => [key, options.map((option) => names.indexOf(option)).find((index) => index !== -1) ?? -1]));
  if (at.vendor === -1 || at.invoice_number === -1)
    return { payments: [], problems: ['The first row must name the columns, including "Vendor" and "Invoice number".'] };

  const payments: ImportedPayment[] = [];
  const problems: string[] = [];
  rows.forEach((row, i) => {
    if (!row.some((cell) => cell.trim())) return; // a blank line
    const cell = (key: string) => (at[key] === -1 ? "" : (row[at[key]] ?? "").trim().replace(/^'(?=[=+\-@])/, ""));
    const amount = cell("total").replace(/[₹,\s]|^(rs\.?|inr)/gi, "");
    const date = cell("paid_on");
    const problem = !cell("vendor") || !cell("invoice_number") ? "the vendor or invoice number is missing"
      : amount && !/^\d+(\.\d+)?$/.test(amount) ? `"${cell("total")}" is not an amount`
      : date && !toIsoDate(date) ? `"${date}" is not a date such as 31/12/2026`
      : null;
    if (problem) return void problems.push(`Row ${i + 2}: ${problem}.`);
    payments.push({
      vendor: cell("vendor").slice(0, 300), invoice_number: cell("invoice_number").slice(0, 300),
      total: amount ? Number(amount) : null, paid_on: date ? toIsoDate(date) : null, tax_id: cell("tax_id").slice(0, 50) || null,
    });
  });
  return { payments, problems };
}
