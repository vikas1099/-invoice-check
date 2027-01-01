import type { ConfidenceField, Extraction, Fields, InvoiceRow } from "./schema.ts";

/** block: cannot be approved as it stands. confirm: a clerk may confirm it against the document. */
export type Flag = { code: string; level: "block" | "confirm"; message: string; invoiceId?: string };

export const FIELD_LABELS: Record<string, string> = {
  document_type: "Document type",
  invoice_count: "Invoices in file",
  vendor_name: "Vendor",
  vendor_tax_id: "GSTIN / tax number",
  invoice_number: "Invoice number",
  invoice_date: "Invoice date",
  due_date: "Due date",
  currency: "Currency",
  line_items: "Line items",
  subtotal: "Subtotal",
  tax: "Tax",
  other_charges: "Other charges",
  total: "Total",
};

/** The council's own currency. Anything else must be confirmed by the clerk. */
export const HOME_CURRENCY = "INR";

export const toPaise = (amount: number) => Math.round(Number((amount * 100).toFixed(4)));

export function formatMoney(value: number | null, currency: string | null) {
  if (value === null) return "-";
  try {
    return new Intl.NumberFormat("en-IN", { style: "currency", currency: currency || HOME_CURRENCY }).format(value);
  } catch {
    return `${value.toFixed(2)} ${currency}`; // the currency is not a valid ISO code
  }
}

export const numberKey = (value: string | null) =>
  (value ?? "").normalize("NFKC").toUpperCase().replace(/[^\p{L}\p{N}]/gu, "");

export const vendorKey = (value: string | null) =>
  (value ?? "")
    .normalize("NFKD")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[\u0300-\u036f.'’]/g, "")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim()
    .replace(/ (pvt |private )?(ltd|limited|plc|llp)$/, "")
    .replace(/ /g, "");

export function isRealDate(value: string | null): value is string {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export const formatDate = (value: string | null) =>
  isRealDate(value)
    ? new Intl.DateTimeFormat("en-IN", { dateStyle: "long", timeZone: "UTC" }).format(new Date(value))
    : value || "-";

/** 07/12/2026 could be 7 December or 12 July. */
export function isAmbiguousDate(printed: string | null) {
  const match = printed?.trim().match(/^(\d{1,2})[/.\- ](\d{1,2})[/.\- ]\d{2,4}$/);
  if (!match) return false;
  const [a, b] = [Number(match[1]), Number(match[2])];
  return a <= 12 && b <= 12 && a !== b;
}

const todayInIndia = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());
const differs = (a: number, b: number) => Math.abs(a - b) > 1; // 1 paisa rounding tolerance

function checkFields(f: Fields, today: string): Flag[] {
  const flags: Flag[] = [];
  const block = (code: string, message: string) => flags.push({ code, level: "block", message });
  const show = (paise: number) => formatMoney(paise / 100, f.currency);

  if (f.document_type !== "invoice") {
    const name = { credit_note: "a credit note", statement: "a statement", other: "not an invoice" }[f.document_type];
    block("not_invoice", `This document looks like it is ${name}. It should not be paid as an invoice.`);
  }
  if (f.invoice_count !== 1)
    block("invoice_count", `This file appears to contain ${f.invoice_count} invoices. Upload one invoice per file.`);

  if (!vendorKey(f.vendor_name)) block("missing:vendor_name", "The vendor is missing.");
  if (!numberKey(f.invoice_number)) block("missing:invoice_number", "The invoice number is missing.");
  if (f.total === null) block("missing:total", "The total is missing.");
  else if (f.total <= 0) block("total_not_positive", `The total is ${show(toPaise(f.total))}, so there is nothing to pay.`);

  if (!f.invoice_date) block("missing:invoice_date", "The invoice date is missing.");
  else if (!isRealDate(f.invoice_date)) block("invalid_date", "The invoice date is not a real date.");
  else if (f.invoice_date > today) block("future_date", "The invoice date is in the future.");

  if (f.due_date && !isRealDate(f.due_date)) block("invalid_due_date", "The due date is not a real date.");
  else if (f.due_date && isRealDate(f.invoice_date) && f.due_date < f.invoice_date)
    block("due_before_invoice", "The due date is before the invoice date.");

  const tax = toPaise(f.tax ?? 0);
  const other = toPaise(f.other_charges ?? 0);

  if (f.line_items.length === 0) block("missing:line_items", "No line items were found.");
  let linesComplete = f.line_items.length > 0;
  let linesSum = 0;
  f.line_items.forEach((line, i) => {
    if (line.amount === null) {
      linesComplete = false;
      block(`line_missing:${i}`, `Line ${i + 1} has no amount.`);
      return;
    }
    const amount = toPaise(line.amount);
    linesSum += amount;
    if (line.quantity !== null && line.unit_price !== null) {
      const expected = toPaise(line.quantity * line.unit_price);
      if (differs(expected, amount))
        block(
          `line_math:${i}`,
          `Line ${i + 1}: ${line.quantity} x ${formatMoney(line.unit_price, f.currency)} is ${show(expected)}, but the line says ${show(amount)}.`,
        );
    }
  });

  if (linesComplete && (f.subtotal !== null || f.total !== null)) {
    const net = f.subtotal !== null ? toPaise(f.subtotal) : toPaise(f.total!) - tax - other;
    const taxInclusive = f.total !== null && !differs(linesSum + other, toPaise(f.total));
    if (differs(linesSum, net) && !taxInclusive)
      block(
        "lines_sum",
        `Lines add up to ${show(linesSum)}, but the ${f.subtotal !== null ? "subtotal says" : "total before tax is"} ${show(net)}.`,
      );
  }
  if (f.subtotal !== null && f.total !== null) {
    const expected = toPaise(f.subtotal) + tax + other;
    if (differs(expected, toPaise(f.total)))
      block("total_sum", `Subtotal, tax and other charges add up to ${show(expected)}, but the total says ${show(toPaise(f.total))}.`);
  }
  return flags;
}

function checkReading(f: Fields, ai: Extraction): Flag[] {
  const flags: Flag[] = [];
  const confirm = (code: string, message: string) => flags.push({ code, level: "confirm", message });
  const edited = (field: ConfidenceField) => JSON.stringify(f[field]) !== JSON.stringify(ai[field]);

  for (const [field, level] of Object.entries(ai.confidence) as [ConfidenceField, string][]) {
    if (level !== "high" && f[field] !== null && !edited(field))
      confirm(`confidence:${field}`, `Hard to read: ${FIELD_LABELS[field].toLowerCase()} (${level} confidence).`);
  }
  for (const field of ["invoice_date", "due_date"] as const) {
    const printed = ai[`${field}_printed`];
    if (f[field] && !edited(field) && isAmbiguousDate(printed))
      confirm(`ambiguous:${field}`, `${FIELD_LABELS[field]} is printed as ${printed}. It was read as ${formatDate(f[field])}. Check the day and month.`);
  }
  // Editing must not be a quiet way around a wrong total or the duplicate check.
  for (const field of ["vendor_name", "invoice_number", "total"] as const) {
    if (ai[field] !== null && edited(field))
      confirm(
        `edited:${field}:${f[field]}`,
        `${FIELD_LABELS[field]} was changed from ${ai[field]} to ${f[field] ?? "empty"}. Confirm the document really shows the new value. If the supplier made the mistake, send it for review.`,
      );
  }
  if (ai.scan_quality === "poor")
    confirm("scan_quality", "This is a poor scan, so values may be misread even where confidence is high. Check every value, or ask for a clearer copy.");
  if (ai.has_instructions)
    confirm("instructions", "This document contains text aimed at AI or automated systems, which is not normal on an invoice. It may be an attempt at fraud. Check every value, or send it for review.");
  if (ai.has_alterations) confirm("alterations", "The document has handwritten or amended values.");
  if (f.currency?.toUpperCase() !== HOME_CURRENCY)
    confirm("currency", f.currency ? `The currency is ${f.currency}, not ${HOME_CURRENCY}.` : "No currency was found.");
  return flags;
}

const daysApart = (a: string, b: string) => Math.abs(Date.parse(a) - Date.parse(b)) / 86_400_000;

export function checkDuplicates(row: InvoiceRow, others: InvoiceRow[]): Flag[] {
  const flags: Flag[] = [];
  const f = row.fields;
  const key = numberKey(f.invoice_number);
  const vendor = vendorKey(f.vendor_name);
  const taxId = numberKey(f.vendor_tax_id);

  for (const other of others) {
    if (other.id === row.id) continue;
    // Against another invoice in review only the later copy is flagged, or the two would block each other forever.
    const earlierReview = other.status === "review" && other.created_at < row.created_at;
    if (other.status !== "approved" && !earlierReview) continue;

    const o = other.fields;
    const sameNumber = key !== "" && key === numberKey(o.invoice_number);
    const sameVendor =
      (vendor !== "" && vendor === vendorKey(o.vendor_name)) || (taxId !== "" && taxId === numberKey(o.vendor_tax_id));
    const sameTotal = f.total !== null && o.total !== null && toPaise(f.total) === toPaise(o.total);
    const state = other.status === "approved" ? "already approved" : "already in review";
    const name = `${o.vendor_name ?? "Unknown vendor"}, invoice ${o.invoice_number ?? "with no number"}`;
    const add = (code: string, level: Flag["level"], message: string) =>
      flags.push({ code: `${code}:${other.id}`, level, message, invoiceId: other.id });

    if (row.file_hash === other.file_hash) add("duplicate", "block", `Duplicate: this exact file is ${state} (${name}).`);
    else if (sameNumber && sameVendor) add("duplicate", "block", `Duplicate: ${name}, is ${state}.`);
    else if (sameNumber && sameTotal)
      add("possible_duplicate", "confirm", `Possible duplicate: same number and total as ${name}, which is ${state}.`);
    else if (
      sameVendor &&
      sameTotal &&
      isRealDate(f.invoice_date) &&
      isRealDate(o.invoice_date) &&
      daysApart(f.invoice_date, o.invoice_date) <= 45
    )
      add("possible_duplicate", "confirm", `Possible duplicate: same vendor and total within 45 days as ${name}, which is ${state}.`);
  }
  return flags;
}

export const runChecks = (row: InvoiceRow, others: InvoiceRow[], today = todayInIndia()): Flag[] => [
  ...checkDuplicates(row, others),
  ...checkFields(row.fields, today),
  ...checkReading(row.fields, row.ai_data),
];

/** Returns why approval is refused, or null when it is allowed. */
export function approvalProblem(flags: Flag[], confirmed: string[], compared: boolean): string | null {
  const blocker = flags.find((flag) => flag.level === "block");
  if (blocker) return blocker.message;
  const open = flags.find((flag) => !confirmed.includes(flag.code));
  if (open) return `Confirm this first: ${open.message}`;
  if (!compared) return "Compare the vendor, invoice number and total with the document first.";
  return null;
}

export function csvCell(value: unknown) {
  let text = value === null || value === undefined ? "" : String(value);
  // A leading = + - @ can run as a formula when the file is opened in a spreadsheet.
  if (typeof value === "string" && /^[\s]*[=+\-@]/.test(text)) text = `'${text}`;
  return `"${text.replace(/"/g, '""')}"`;
}
