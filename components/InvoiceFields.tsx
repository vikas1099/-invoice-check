"use client";
import { FIELD_LABELS, flagField } from "@/lib/checks";
import type { CheckedInvoice } from "@/lib/db";
import type { ConfidenceField, Fields } from "@/lib/schema";
import GstBreakdown from "./GstBreakdown";
import Icon from "./Icon";

// Form values are text while being edited, and converted when saved.
type Line = { description: string; quantity: string; unit_price: string; amount: string };
type GstRow = { type: string; rate: string; taxable_value: string; amount: string };
type Lists = "line_items" | "tax_lines";
export type Form = Record<keyof Omit<Fields, Lists>, string> & { line_items: Line[]; tax_lines: GstRow[] };

const str = (value: unknown) => (value === null || value === undefined ? "" : String(value));
// 18.5 reads better as 18.50, but a unit price such as 0.125 must keep its digits.
const moneyStr = (value: number | null) =>
  value === null ? "" : Number(value.toFixed(2)) === value ? value.toFixed(2) : String(value);
export const toForm = (f: Fields): Form => ({
  ...(Object.fromEntries(Object.entries(f).map(([k, v]) => [k, str(v)])) as Omit<Form, Lists>),
  subtotal: moneyStr(f.subtotal),
  tax: moneyStr(f.tax),
  other_charges: moneyStr(f.other_charges),
  total: moneyStr(f.total),
  tax_lines: f.tax_lines.map((t) => ({ type: t.type, rate: str(t.rate), taxable_value: moneyStr(t.taxable_value), amount: moneyStr(t.amount) })),
  line_items: f.line_items.map((l) => ({
    description: str(l.description), quantity: str(l.quantity), unit_price: moneyStr(l.unit_price), amount: moneyStr(l.amount),
  })),
});
const textOrNull = (value: string) => value.trim() || null;
function numberOrNull(value: string, label: string) {
  const clean = value.replace(/[₹£,%\s]/g, "");
  if (!clean) return null;
  if (!/^-?(\d+\.?\d*|\.\d+)$/.test(clean)) throw new Error(`${label} must be a number.`);
  return Number(clean);
}
export const toFields = (f: Form): Fields => ({
  document_type: f.document_type as Fields["document_type"],
  invoice_count: numberOrNull(f.invoice_count, "Invoices in file") ?? 0,
  vendor_name: textOrNull(f.vendor_name),
  vendor_tax_id: textOrNull(f.vendor_tax_id),
  invoice_number: textOrNull(f.invoice_number),
  invoice_date: textOrNull(f.invoice_date),
  due_date: textOrNull(f.due_date),
  currency: textOrNull(f.currency)?.toUpperCase() ?? null,
  line_items: f.line_items.map((l, i) => ({
    description: textOrNull(l.description),
    quantity: numberOrNull(l.quantity, `Line ${i + 1} quantity`),
    unit_price: numberOrNull(l.unit_price, `Line ${i + 1} unit price`),
    amount: numberOrNull(l.amount, `Line ${i + 1} amount`),
  })),
  subtotal: numberOrNull(f.subtotal, "Subtotal"),
  tax: numberOrNull(f.tax, "Tax"),
  tax_lines: f.tax_lines.map((t, i) => ({
    type: t.type as Fields["tax_lines"][number]["type"],
    rate: numberOrNull(t.rate, `GST row ${i + 1} rate`),
    taxable_value: numberOrNull(t.taxable_value, `GST row ${i + 1} taxable value`),
    amount: numberOrNull(t.amount, `GST row ${i + 1} amount`),
  })),
  other_charges: numberOrNull(f.other_charges, "Other charges"),
  total: numberOrNull(f.total, "Total"),
});

const LINE_LABELS = { description: "Description", quantity: "Quantity", unit_price: "Unit price", amount: "Amount" } as const;
const LINE_KEYS = Object.keys(LINE_LABELS) as (keyof Line)[];
const RARE_FIELDS = ["vendor_tax_id", "currency", "document_type", "invoice_count"];

type Props = { invoice: CheckedInvoice; form: Form; disabled: boolean; locked: boolean; onChange: (update: Partial<Form>) => void; gstError: string; onReadGst: () => void };

export default function InvoiceFields({ invoice, form, disabled, locked, onChange, gstError, onReadGst }: Props) {
  const ai = invoice.ai_data;
  const changeLine = (index: number, update: Partial<Line>) =>
    onChange({ line_items: form.line_items.map((l, i) => (i === index ? { ...l, ...update } : l)) });

  // High confidence is the normal case, so only the exceptions are shown.
  const confidence = (field: ConfidenceField) => {
    const level = ai.confidence[field];
    return level && level !== "high" && ai[field] !== null && (
      <span className={`hint confidence ${level}`}>{level === "low" ? "Low" : "Medium"} confidence</span>
    );
  };
  const input = (field: Exclude<keyof Form, Lists | "document_type">, props: React.ComponentProps<"input"> = {}) => {
    const edited = JSON.stringify(invoice.fields[field]) !== JSON.stringify(ai[field]);
    return (
      <div className="field">
        <label htmlFor={field}>{FIELD_LABELS[field]}</label>
        <input id={field} value={form[field]} disabled={disabled} onChange={(e) => onChange({ [field]: e.target.value })} {...props} />
        {edited ? <span className="hint">Edited. AI read: {str(ai[field]) || "nothing"}</span> : confidence(field as ConfidenceField)}
      </div>
    );
  };

  return (
    <>
      <h2>Details</h2>
      <div className="fields">
        {input("vendor_name")}
        {input("invoice_number")}
        {input("invoice_date", { type: "date" })}
        {input("due_date", { type: "date" })}
      </div>

      <div id="line_items" tabIndex={-1} role="group" aria-labelledby="lines-title">
        <div className="lines-head">
          <h3 id="lines-title">Line items</h3>
          {confidence("line_items")}
        </div>
        {form.line_items.length > 0 && (
          <table className="lines">
            <thead>
              <tr>{LINE_KEYS.map((key) => <th key={key}>{LINE_LABELS[key]}</th>)}{!locked && <th><span className="visually-hidden">Remove</span></th>}</tr>
            </thead>
            <tbody>
              {form.line_items.map((line, i) => (
                <tr key={i}>
                  {LINE_KEYS.map((key) => (
                    <td key={key} data-label={LINE_LABELS[key]}>
                      <input
                        id={key === "amount" ? `line-${i}` : undefined}
                        aria-label={`Line ${i + 1} ${LINE_LABELS[key].toLowerCase()}`}
                        className={key === "description" ? "" : "num"}
                        inputMode={key === "description" ? undefined : "decimal"}
                        value={line[key]}
                        disabled={disabled}
                        onChange={(e) => changeLine(i, { [key]: e.target.value })}
                      />
                    </td>
                  ))}
                  {!locked && (
                    <td>
                      <button type="button" className="icon-button" disabled={disabled} aria-label={`Remove line ${i + 1}`} title="Remove line"
                        onClick={() => onChange({ line_items: form.line_items.filter((_, j) => j !== i) })}><Icon name="trash" /></button>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {!locked && (
          <button type="button" className="link" disabled={disabled}
            onClick={() => onChange({ line_items: [...form.line_items, { description: "", quantity: "", unit_price: "", amount: "" }] })}>
            Add a line
          </button>
        )}
      </div>

      <GstBreakdown invoice={invoice} rows={form.tax_lines} disabled={disabled} locked={locked} onChange={(tax_lines) => onChange({ tax_lines })} error={gstError} onRead={onReadGst} />

      <div className="fields totals">
        {input("subtotal", { inputMode: "decimal", className: "num" })}
        {input("tax", { inputMode: "decimal", className: "num" })}
        {input("other_charges", { inputMode: "decimal", className: "num" })}
        {input("total", { inputMode: "decimal", className: "num" })}
      </div>

      <details open={invoice.flags.some((flag) => RARE_FIELDS.includes(flagField(flag.code) ?? ""))}>
        <summary>GSTIN, currency and document type</summary>
        <div className="fields">
          {input("vendor_tax_id")}
          {input("currency", { maxLength: 3 })}
          <div className="field">
            <label htmlFor="document_type">{FIELD_LABELS.document_type}</label>
            <select id="document_type" value={form.document_type} disabled={disabled} onChange={(e) => onChange({ document_type: e.target.value })}>
              <option value="invoice">Invoice</option>
              <option value="credit_note">Credit note</option>
              <option value="statement">Statement</option>
              <option value="other">Other</option>
            </select>
          </div>
          {input("invoice_count", { inputMode: "numeric" })}
        </div>
      </details>
    </>
  );
}
