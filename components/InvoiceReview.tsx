"use client";
import Link from "next/link";
import { useState } from "react";
import { FIELD_LABELS, formatMoney } from "@/lib/checks";
import type { CheckedInvoice } from "@/lib/db";
import type { ConfidenceField, Fields, InvoiceEvent } from "@/lib/schema";

type Invoice = CheckedInvoice & { events: InvoiceEvent[] };
// Form values are text while being edited, and converted when saved.
type Line = { description: string; quantity: string; unit_price: string; amount: string };
type Form = Record<keyof Omit<Fields, "line_items">, string> & { line_items: Line[] };

const str = (value: unknown) => (value === null || value === undefined ? "" : String(value));
// 18.5 reads better as 18.50, but a unit price such as 0.125 must keep its digits.
const moneyStr = (value: number | null) =>
  value === null ? "" : Number(value.toFixed(2)) === value ? value.toFixed(2) : String(value);
const toForm = (f: Fields): Form => ({
  ...(Object.fromEntries(Object.entries(f).map(([k, v]) => [k, str(v)])) as Omit<Form, "line_items">),
  subtotal: moneyStr(f.subtotal),
  tax: moneyStr(f.tax),
  other_charges: moneyStr(f.other_charges),
  total: moneyStr(f.total),
  line_items: f.line_items.map((l) => ({
    description: str(l.description), quantity: str(l.quantity), unit_price: moneyStr(l.unit_price), amount: moneyStr(l.amount),
  })),
});
const textOrNull = (value: string) => value.trim() || null;
function numberOrNull(value: string, label: string) {
  const clean = value.replace(/[₹£,\s]/g, "");
  if (!clean) return null;
  if (!/^-?(\d+\.?\d*|\.\d+)$/.test(clean)) throw new Error(`${label} must be a number.`);
  return Number(clean);
}
const toFields = (f: Form): Fields => ({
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
  other_charges: numberOrNull(f.other_charges, "Other charges"),
  total: numberOrNull(f.total, "Total"),
});

const EVENT_LABELS = { uploaded: "Uploaded and read by AI", edited: "Edited", review: "Sent for review", approved: "Approved" };
function describe(field: string, value: unknown) {
  if (field === "line_items")
    return (value as Fields["line_items"]).map((l) => `${l.description ?? "No description"}: ${l.quantity ?? "-"} x ${l.unit_price ?? "-"} = ${l.amount ?? "-"}`).join("; ") || "empty";
  return str(value) || "empty";
}

export default function InvoiceReview({ initial }: { initial: Invoice }) {
  const [invoice, setInvoice] = useState(initial);
  const [form, setForm] = useState(() => toForm(initial.fields));
  const [dirty, setDirty] = useState(false);
  const [confirmed, setConfirmed] = useState<string[]>([]);
  const [compared, setCompared] = useState(false);
  const [busy, setBusy] = useState<"" | "save" | "approve" | "review">("");
  const [message, setMessage] = useState<{ text: string; error?: boolean } | null>(null);

  const { flags, status, ai_data: ai } = invoice;
  const locked = status === "approved";
  const blockers = flags.filter((f) => f.level === "block");
  const toConfirm = flags.filter((f) => f.level === "confirm");
  const canApprove =
    !dirty && !busy && compared && blockers.length === 0 && toConfirm.every((f) => confirmed.includes(f.code));

  const change = (update: Partial<Form>) => {
    setForm({ ...form, ...update });
    setDirty(true);
    setCompared(false);
    setMessage(null);
  };
  const changeLine = (index: number, update: Partial<Line>) =>
    change({ line_items: form.line_items.map((l, i) => (i === index ? { ...l, ...update } : l)) });

  async function submit(action: "save" | "approve" | "review") {
    setMessage(null);
    let fields: Fields;
    try {
      fields = toFields(form);
    } catch (e) {
      return setMessage({ text: (e as Error).message, error: true });
    }
    setBusy(action);
    try {
      const response = await fetch(`/api/invoices/${invoice.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, fields, compared, confirmed }),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) {
        // Something may have changed since this page loaded, for example another clerk approved a copy.
        if (response.status === 409) {
          const latest = await fetch(`/api/invoices/${invoice.id}`).then((r) => (r.ok ? r.json() : null));
          if (latest) setInvoice(latest);
        }
        throw new Error(result.error);
      }
      setInvoice(result);
      setForm(toForm(result.fields));
      setDirty(false);
      setMessage({ text: { save: "Saved and checked again.", approve: "Approved.", review: "Sent for review." }[action] });
    } catch (e) {
      setMessage({ text: (e as Error).message || "Nothing was saved. Please try again.", error: true });
    } finally {
      setBusy("");
    }
  }

  const input = (field: Exclude<keyof Form, "line_items" | "document_type">, props: React.ComponentProps<"input"> = {}) => {
    const level = ai.confidence[field as ConfidenceField];
    const edited = JSON.stringify(invoice.fields[field]) !== JSON.stringify(ai[field]);
    return (
      <div className="field" key={field}>
        <label htmlFor={field}>{FIELD_LABELS[field]}</label>
        <input id={field} value={form[field]} disabled={locked || !!busy} onChange={(e) => change({ [field]: e.target.value })} {...props} />
        {edited ? (
          <span className="hint">Edited. AI read: {str(ai[field]) || "nothing"}</span>
        ) : (
          level && ai[field] !== null && <span className={`hint confidence ${level}`}>{level[0].toUpperCase() + level.slice(1)} confidence</span>
        )}
      </div>
    );
  };

  const verdict = locked
    ? { tone: "ok", title: "Approved", text: "This invoice is locked. No payment has been made by this tool." }
    : dirty
      ? { tone: "neutral", title: "Unsaved changes", text: "Save to run the checks again." }
      : blockers.length
        ? { tone: "bad", title: "Needs a human look", text: "Do not approve this yet. Correct any misread values, or send it for review." }
        : toConfirm.length
          ? { tone: "warn", title: "Needs a human look", text: "Check each point against the document and tick it." }
          : { tone: "ok", title: "Ready to approve", text: "The sums are right, nothing is missing and no duplicate was found." };

  return (
    <section className="review" aria-label="Extracted data">
      <div className={`verdict ${verdict.tone}`} role="status">
        <div className="verdict-text" key={verdict.title + verdict.text}>
          <h1>{verdict.title}</h1>
          <p>{verdict.text}</p>
        </div>
        {!locked && status === "review" && <p><strong>This invoice is in review.</strong></p>}
      </div>

      {!locked && !dirty && flags.length > 0 && (
        <ul className="flags">
          {blockers.map((f) => (
            <li key={f.code} className="block">
              {f.message} {f.invoiceId && <Link href={`/invoices/${f.invoiceId}`}>View the other invoice</Link>}
            </li>
          ))}
          {toConfirm.map((f) => (
            <li key={f.code}>
              <label className="check">
                <input
                  type="checkbox"
                  checked={confirmed.includes(f.code)}
                  onChange={(e) => setConfirmed(e.target.checked ? [...confirmed, f.code] : confirmed.filter((c) => c !== f.code))}
                />
                <span>{f.message}</span>
              </label>
              {f.invoiceId && <Link href={`/invoices/${f.invoiceId}`}>View the other invoice</Link>}
            </li>
          ))}
        </ul>
      )}

      <form onSubmit={(e) => { e.preventDefault(); if (dirty) submit("save"); }}>
        <div className="fields">
          {input("vendor_name")}
          {input("invoice_number")}
          {input("invoice_date", { type: "date" })}
          {input("due_date", { type: "date" })}
          {input("vendor_tax_id")}
          {input("currency", { maxLength: 3 })}
          <div className="field">
            <label htmlFor="document_type">{FIELD_LABELS.document_type}</label>
            <select id="document_type" value={form.document_type} disabled={locked || !!busy} onChange={(e) => change({ document_type: e.target.value })}>
              <option value="invoice">Invoice</option>
              <option value="credit_note">Credit note</option>
              <option value="statement">Statement</option>
              <option value="other">Other</option>
            </select>
          </div>
          {input("invoice_count", { inputMode: "numeric" })}
        </div>

        <div className="lines-head">
          <h2>Line items</h2>
          <span className={`hint confidence ${ai.confidence.line_items}`}>
            {ai.confidence.line_items[0].toUpperCase() + ai.confidence.line_items.slice(1)} confidence
          </span>
        </div>
        <div className="scroll">
          <table className="lines">
            <thead>
              <tr><th>Description</th><th>Quantity</th><th>Unit price</th><th>Amount</th>{!locked && <th><span className="visually-hidden">Remove</span></th>}</tr>
            </thead>
            <tbody>
              {form.line_items.map((line, i) => (
                <tr key={i}>
                  {(["description", "quantity", "unit_price", "amount"] as const).map((key) => (
                    <td key={key} data-label={{ description: "Description", quantity: "Quantity", unit_price: "Unit price", amount: "Amount" }[key]}>
                      <input
                        aria-label={`Line ${i + 1} ${key.replace("_", " ")}`}
                        className={key === "description" ? "" : "num"}
                        value={line[key]}
                        disabled={locked || !!busy}
                        onChange={(e) => changeLine(i, { [key]: e.target.value })}
                      />
                    </td>
                  ))}
                  {!locked && (
                    <td>
                      <button type="button" className="link" disabled={!!busy} aria-label={`Remove line ${i + 1}`}
                        onClick={() => change({ line_items: form.line_items.filter((_, j) => j !== i) })}>Remove</button>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {!locked && (
          <button type="button" className="link" disabled={!!busy}
            onClick={() => change({ line_items: [...form.line_items, { description: "", quantity: "", unit_price: "", amount: "" }] })}>
            Add a line
          </button>
        )}

        <div className="fields totals">
          {input("subtotal", { inputMode: "decimal" })}
          {input("tax", { inputMode: "decimal" })}
          {input("other_charges", { inputMode: "decimal" })}
          {input("total", { inputMode: "decimal" })}
        </div>

        {message?.error && <p className="error" role="alert">{message.text}</p>}
        <div role="status">{message && !message.error && <p className="toast success">{message.text}</p>}</div>

        {!locked && (
          <div className="decision">
            {dirty ? (
              <p>Save your changes before approving.</p>
            ) : blockers.length > 0 ? (
              <p>Approval is blocked by the {blockers.length === 1 ? "issue" : `${blockers.length} issues`} above.</p>
            ) : (
              <label className="check">
                <input type="checkbox" checked={compared} onChange={(e) => setCompared(e.target.checked)} />
                <span>
                  I compared the vendor, invoice number and total ({formatMoney(invoice.fields.total, invoice.fields.currency)}) with the document.
                </span>
              </label>
            )}
            <div className="actions">
              {dirty ? (
                <button type="submit" className="button primary" disabled={!!busy}>{busy === "save" ? "Checking..." : "Save and check again"}</button>
              ) : (
                <button type="button" className="button primary" disabled={!canApprove} onClick={() => submit("approve")}>{busy === "approve" ? "Approving..." : "Approve"}</button>
              )}
              {status !== "review" && (
                <button type="button" className="button" disabled={!!busy} onClick={() => submit("review")}>{busy === "review" ? "Sending..." : "Send for review"}</button>
              )}
            </div>
          </div>
        )}
      </form>

      <h2>History</h2>
      <ol className="events">
        {invoice.events.map((event) => (
          <li key={event.id}>
            <strong>{EVENT_LABELS[event.action]}</strong>{" "}
            <time dateTime={event.created_at} suppressHydrationWarning>
              {new Date(event.created_at).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })}
            </time>
            {event.details.model && <p>Model: {event.details.model}</p>}
            {event.details.changes?.map((c) => (
              <p key={c.field}>{FIELD_LABELS[c.field]}: {describe(c.field, c.from)} changed to {describe(c.field, c.to)}</p>
            ))}
            {event.details.confirmed?.map((text) => <p key={text}>Confirmed: {text}</p>)}
            {event.details.reasons?.map((text) => <p key={text}>{text}</p>)}
          </li>
        ))}
      </ol>
    </section>
  );
}
