import { amountFromWords, gstinProblem } from "./india.ts";
import type { ConfidenceField, Extraction, Fields, InvoiceRow, PastPayment } from "./schema.ts";

/** block: cannot be approved as it stands. confirm: a clerk may confirm it against the document. */
export type Flag = { code: string; level: "block" | "confirm"; message: string; match?: Match };

/** The earlier record a duplicate warning is about, so the clerk can compare the two. */
export type Match = {
  invoiceId: string | null; // null for an imported past payment
  vendor: string | null;
  number: string | null;
  date: string | null;
  total: number | null;
  currency: string | null;
  state: string;
};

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
  tax_lines: "GST",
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

export const todayInIndia = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());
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

  const inHomeCurrency = f.currency?.toUpperCase() === HOME_CURRENCY;
  const taxIdProblem = inHomeCurrency ? gstinProblem(f.vendor_tax_id) : null;
  if (taxIdProblem) flags.push({ code: `gstin:${f.vendor_tax_id}`, level: "confirm", message: taxIdProblem });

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

const isHalf = (type: string) => type === "SGST" || type === "UTGST"; // the state's half, which must equal CGST

/** One line of text for the history and the spreadsheet: "CGST 9%: 810.00; SGST 9%: 810.00". */
export const gstText = (rows: Fields["tax_lines"]) =>
  rows.map((r) => `${r.type}${r.rate === null ? "" : ` ${r.rate}%`}: ${r.amount?.toFixed(2) ?? "-"}`).join("; ");

/** Tax as a percentage of the subtotal, for invoices with no printed rate. */
export const effectiveRate = (f: Fields) =>
  f.tax !== null && f.subtotal ? Math.round((f.tax / f.subtotal) * 10_000) / 100 : null;

/** Suppliers round GST in different ways, so a rupee either way is allowed. The total itself is still checked to the paisa. */
function checkGst(f: Fields): Flag[] {
  const flags: Flag[] = [];
  const rows = f.tax_lines;
  const confirm = (code: string, message: string) => flags.push({ code, level: "confirm", message });
  const show = (paise: number) => formatMoney(paise / 100, f.currency);
  const off = (a: number, b: number) => Math.abs(a - b) > 100;
  const sum = (match: (type: string) => boolean) => rows.filter((r) => match(r.type)).reduce((total, r) => total + toPaise(r.amount ?? 0), 0);

  const all = sum(() => true);
  if (rows.length && f.tax !== null && rows.every((r) => r.amount !== null) && off(all, toPaise(f.tax)))
    confirm(`gst_sum:${all}:${f.tax}`, `The GST rows add up to ${show(all)}, but the tax says ${show(toPaise(f.tax))}.`);

  // With one rate per type, a rate with no printed taxable value applies to the whole subtotal, with or without other charges.
  const oneRate = new Set(rows.map((r) => r.type)).size === rows.length;
  rows.forEach((r, i) => {
    if (r.rate === null || r.amount === null) return;
    const whole = oneRate && r.type !== "CESS" && f.subtotal !== null ? [f.subtotal, f.subtotal + (f.other_charges ?? 0)] : [];
    const expected = (r.taxable_value !== null ? [r.taxable_value] : whole).map((base) => toPaise((base * r.rate!) / 100));
    if (expected.length && expected.every((value) => off(value, toPaise(r.amount!))))
      confirm(`gst_rate:${i}:${r.rate}:${r.amount}`, `${r.type} at ${r.rate}% should be ${show(expected[0])}, but the invoice says ${show(toPaise(r.amount))}.`);
  });

  const central = sum((type) => type === "CGST");
  const state = sum(isHalf);
  const split = rows.some((r) => r.type === "CGST" || isHalf(r.type));
  if (split && rows.some((r) => r.type === "IGST"))
    confirm("gst_mixed", "The invoice has IGST as well as CGST or SGST. One sale normally has one or the other.");
  if (split && off(central, state))
    confirm(`gst_halves:${central}:${state}`, `CGST is ${show(central)}, but SGST is ${show(state)}. They should be equal.`);
  return flags;
}

function checkReading(f: Fields, ai: Extraction): Flag[] {
  const flags: Flag[] = [];
  const confirm = (code: string, message: string) => flags.push({ code, level: "confirm", message });
  const edited = (field: ConfidenceField) => JSON.stringify(f[field]) !== JSON.stringify(ai[field]);

  // One point for all of them: a long list of boxes would be ticked without looking.
  const unsure = (Object.keys(ai.confidence) as ConfidenceField[]).filter((field) => ai.confidence[field] !== "high" && f[field] !== null && !edited(field));
  if (unsure.length)
    confirm(`confidence:${unsure}`, `Hard to read: ${unsure.map((field) => FIELD_LABELS[field].toLowerCase()).join(", ")}. Check against the document.`);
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
  const inWords = amountFromWords(ai.total_in_words);
  if (inWords !== null && f.total !== null && differs(toPaise(inWords), toPaise(f.total)))
    confirm(
      `words:${f.total}`,
      `The amount in words says ${formatMoney(inWords, f.currency)}, but the total is ${formatMoney(f.total, f.currency)}.`,
    );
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

export function checkDuplicates(row: InvoiceRow, others: InvoiceRow[], past: PastPayment[] = []): Flag[] {
  const flags: Flag[] = [];
  const f = row.fields;
  const key = numberKey(f.invoice_number);
  const vendor = vendorKey(f.vendor_name);
  const taxId = numberKey(f.vendor_tax_id);

  const compare = (code: string, m: Match, otherTaxId: string | null, sameFile: boolean) => {
    const sameNumber = key !== "" && key === numberKey(m.number);
    const sameVendor =
      (vendor !== "" && vendor === vendorKey(m.vendor)) || (taxId !== "" && taxId === numberKey(otherTaxId));
    const sameTotal = f.total !== null && m.total !== null && toPaise(f.total) === toPaise(m.total);
    const name = `${m.vendor ?? "Unknown vendor"}, invoice ${m.number ?? "with no number"}`;
    const add = (kind: string, level: Flag["level"], message: string) =>
      flags.push({ code: `${kind}:${code}`, level, message, match: m });

    if (sameFile) add("duplicate", "block", `Duplicate: this exact file ${m.state} (${name}).`);
    else if (sameNumber && sameVendor) add("duplicate", "block", `Duplicate: ${name}, ${m.state}.`);
    else if (sameNumber && sameTotal)
      add("possible_duplicate", "confirm", `Possible duplicate: same number and total as ${name}, which ${m.state}.`);
    else if (sameVendor && sameTotal && isRealDate(f.invoice_date) && isRealDate(m.date) && daysApart(f.invoice_date, m.date) <= 45)
      add("possible_duplicate", "confirm", `Possible duplicate: same vendor and total within 45 days as ${name}, which ${m.state}.`);
  };

  for (const other of others) {
    if (other.id === row.id) continue;
    // Against another invoice in review only the later copy is flagged, or the two would block each other forever.
    const earlierReview = other.status === "review" && other.created_at < row.created_at;
    if (other.status !== "approved" && !earlierReview) continue;
    const o = other.fields;
    const state = other.exported_at ? "was already sent for payment" : other.status === "approved" ? "is already approved" : "is already in review";
    compare(
      other.id,
      { invoiceId: other.id, vendor: o.vendor_name, number: o.invoice_number, date: o.invoice_date, total: o.total, currency: o.currency, state },
      o.vendor_tax_id,
      row.file_hash === other.file_hash,
    );
  }
  for (const p of past) {
    const deleted = !!p.deleted_currency;
    const state = `${deleted ? "was already sent for payment" : "was already paid"}${p.paid_on ? ` on ${formatDate(p.paid_on)}` : ""}${deleted ? " and then deleted" : ""}`;
    compare(
      `past-${p.id}`,
      { invoiceId: null, vendor: p.vendor, number: p.invoice_number, date: p.paid_on, total: p.total, currency: p.deleted_currency ?? HOME_CURRENCY, state },
      p.tax_id,
      false,
    );
  }
  return flags;
}

export const runChecks = (row: InvoiceRow, others: InvoiceRow[], past: PastPayment[] = [], today = todayInIndia()): Flag[] => [
  ...checkDuplicates(row, others, past),
  ...checkFields(row.fields, today),
  ...checkGst(row.fields),
  ...checkReading(row.fields, row.ai_data),
];

const CHECKLIST: { ok: string; bad: string; codes: RegExp }[] = [
  { ok: "No duplicate found", bad: "Duplicate", codes: /^(possible_)?duplicate/ },
  { ok: "All details present", bad: "Details", codes: /^(missing|total_not_positive|not_invoice|invoice_count)/ },
  { ok: "Sums match", bad: "Sums", codes: /^(line|total_sum|words)/ },
  { ok: "GST adds up", bad: "GST", codes: /^gst_/ },
  { ok: "Dates make sense", bad: "Dates", codes: /^(invalid|future|due_before|ambiguous)/ },
  { ok: "GSTIN is valid", bad: "GSTIN", codes: /^gstin/ },
  { ok: "Clear to read", bad: "Reading", codes: /^(confidence|scan_quality|instructions|alterations|edited|currency)/ },
];

/** What passed as well as what did not, for the summary at the top of an invoice. */
export const checklist = (flags: Flag[], f: Fields) =>
  CHECKLIST.filter((item) => (item.bad !== "GSTIN" || f.vendor_tax_id) && (item.bad !== "GST" || f.tax_lines.length)).map(({ ok, bad, codes }) => {
    const found = flags.filter((flag) => codes.test(flag.code));
    const level = found.some((flag) => flag.level === "block") ? "block" : found.length ? "confirm" : "ok";
    return { label: level === "ok" ? ok : bad, level } as { label: string; level: "ok" | Flag["level"] };
  });

/** The id of the form input a warning is about, so the clerk can jump to it. */
export function flagField(code: string): string | null {
  const [kind, detail] = code.split(":");
  if (["missing", "confidence", "ambiguous", "edited"].includes(kind)) return detail.split(",")[0];
  if (["line_math", "line_missing"].includes(kind)) return `line-${detail}`;
  if (kind.startsWith("gst_")) return "tax_lines";
  const fields: Record<string, string> = {
    gstin: "vendor_tax_id", words: "total", total_sum: "total", total_not_positive: "total", lines_sum: "subtotal", currency: "currency",
    not_invoice: "document_type", invoice_count: "invoice_count", invalid_date: "invoice_date", future_date: "invoice_date",
    invalid_due_date: "due_date", due_before_invoice: "due_date",
  };
  return fields[kind] ?? null;
}

export const isDuplicate = (flags: Flag[]) => flags.some((flag) => flag.code.startsWith("duplicate"));

export function urgency(due: string | null, today: string): { label: string; tone: "bad" | "warn" } | null {
  if (!isRealDate(due)) return null;
  const days = Math.round((Date.parse(due) - Date.parse(today)) / 86_400_000);
  if (days < 0) return { label: days === -1 ? "1 day overdue" : `${-days} days overdue`, tone: "bad" };
  if (days === 0) return { label: "Due today", tone: "bad" };
  return days <= 7 ? { label: days === 1 ? "Due tomorrow" : `Due in ${days} days`, tone: "warn" } : null;
}

/** Most urgent first: earliest due date, then the longest waiting. */
export const byUrgency = (a: InvoiceRow, b: InvoiceRow) =>
  (a.fields.due_date || "9999").localeCompare(b.fields.due_date || "9999") || a.created_at.localeCompare(b.created_at);

/** Returns why approval is refused, or null when it is allowed. */
export function approvalProblem(flags: Flag[], confirmed: string[], compared: boolean): string | null {
  const blocker = flags.find((flag) => flag.level === "block");
  if (blocker) return blocker.message;
  const open = flags.find((flag) => !confirmed.includes(flag.code));
  if (open) return `Confirm this first: ${open.message}`;
  if (!compared) return "Compare the vendor, invoice number and total with the document first.";
  return null;
}
