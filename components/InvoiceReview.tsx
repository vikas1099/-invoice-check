"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { checklist, flagField, formatMoney, isDuplicate, type Flag } from "@/lib/checks";
import type { InvoiceDetail } from "@/lib/db";
import { gstRates } from "@/lib/gst";
import AskDialog, { type Question } from "./AskDialog";
import Comparison from "./Comparison";
import { deleteQuestion } from "./deleting";
import Icon, { type IconName } from "./Icon";
import InvoiceFields, { toFields, toForm, type Form } from "./InvoiceFields";
import InvoiceHistory, { formatTime } from "./InvoiceHistory";
import Menu, { type MenuItem } from "./Menu";
import { readGst } from "./readGst";
import { notify } from "./Toaster";
import { forgetUploads } from "./Upload";

type Action = "save" | "approve" | "review" | "reject" | "reopen" | "delete";
type Verdict = { tone: "ok" | "warn" | "bad" | "neutral"; icon: IconName; title: string; text: string };

const LEVELS = { ok: { icon: "check", text: "passed" }, confirm: { icon: "alert", text: "check this" }, block: { icon: "block", text: "problem" } } as const;
const DONE = { approve: "Approved.", review: "Sent for review.", reject: "Rejected." };
const count = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

function getVerdict(invoice: InvoiceDetail, dirty: boolean): Verdict {
  const { status, flags, exported_at } = invoice;
  if (status === "rejected") {
    const reason = invoice.events.findLast((e) => e.action === "rejected")?.details.note;
    return { tone: "bad", icon: "block", title: "Rejected", text: `This invoice will not go into a payment file.${reason ? ` Reason: ${reason}` : ""}` };
  }
  if (exported_at)
    return { tone: "ok", icon: "check", title: "Sent for payment", text: `Added to a payment file on ${formatTime(exported_at)}. This tool does not make the payment itself.` };
  if (status === "approved")
    return flags.length
      ? { tone: "bad", icon: "alert", title: "Approved, but already paid", text: "It matches a past payment, so it will not be exported. Undo the approval, then reject it." }
      : { tone: "ok", icon: "check", title: "Approved", text: "Locked, and waiting to go into the next payment file. No payment has been made by this tool." };
  if (dirty) return { tone: "neutral", icon: "clock", title: "Unsaved changes", text: "Save to run the checks again. The results below are from before your changes." };
  if (flags.some((f) => f.level === "block"))
    return { tone: "bad", icon: "alert", title: "Needs a human look", text: `Do not approve this yet. Correct any misread values${status === "review" ? "" : ", send it for review,"} or reject it.` };
  if (flags.length) return { tone: "warn", icon: "alert", title: "Needs a human look", text: "Check each point against the document and tick it." };
  return { tone: "ok", icon: "check", title: "Ready to approve", text: "The sums are right, nothing is missing and no duplicate was found." };
}

/** Scrolls to the input a problem is about, opening the section it is in. */
function showField(id: string) {
  const element = document.getElementById(id);
  if (!element) return;
  const section = element.closest("details");
  if (section) section.open = true;
  const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
  element.scrollIntoView({ block: "center", behavior: calm ? "auto" : "smooth" });
  element.focus({ preventScroll: true });
  element.classList.add("found");
  element.addEventListener("animationend", () => element.classList.remove("found"), { once: true });
}

/** children is the original document, shown beside the form. */
export default function InvoiceReview({ initial, children }: { initial: InvoiceDetail; children: React.ReactNode }) {
  const router = useRouter();
  const title = useRef<HTMLHeadingElement>(null);
  const [invoice, setInvoice] = useState(initial);
  const [form, setForm] = useState(() => toForm(initial.fields));
  const [dirty, setDirty] = useState(false);
  const [confirmed, setConfirmed] = useState<string[]>([]);
  const [compared, setCompared] = useState(false);
  const [busy, setBusy] = useState<Action | "">("");
  const [asking, setAsking] = useState<keyof typeof questions | "">("");
  const [error, setError] = useState("");
  const [gstError, setGstError] = useState("");

  // Anything the clerk is typing is kept: only GST and a missing tax total are filled in.
  const fillGst = useCallback(() => {
    setGstError("");
    readGst(initial.id).then((latest) => {
      setInvoice(latest);
      const read = toForm(latest.fields);
      setForm((now) => ({ ...now, tax_lines: now.tax_lines.some((row) => row.amount) ? now.tax_lines : read.tax_lines, tax: now.tax || read.tax }));
    }, (e: Error) => setGstError(e.message));
  }, [initial.id]);
  const neverRead = !initial.ai_data.tax_lines;
  useEffect(() => { if (neverRead) fillGst(); }, [neverRead, fillGst]);

  const { flags, status, fields } = invoice;
  const locked = status === "approved" || status === "rejected";
  const blockers = flags.filter((f) => f.level === "block");
  const toConfirm = flags.filter((f) => f.level === "confirm");
  const unticked = toConfirm.filter((f) => !confirmed.includes(f.code)).length;
  const verdict = getVerdict(invoice, dirty);
  const whyNot = dirty
    ? "Save your changes before approving."
    : blockers.length
      ? `Approve is off because of the ${blockers.length === 1 ? "problem" : `${blockers.length} problems`} above.`
      : unticked
        ? `To approve, tick the ${count(unticked, "point")} above${compared ? "" : " and this box"}.`
        : compared ? "" : "To approve, tick the box first.";

  function load(latest: InvoiceDetail) {
    setInvoice(latest);
    setForm(toForm(latest.fields));
    setDirty(false);
    setCompared(false);
  }
  const change = (update: Partial<Form>) => {
    setForm({ ...form, ...update });
    setDirty(true);
    setCompared(false);
    setError("");
  };
  function ask(question: keyof typeof questions) {
    setError("");
    setAsking(question);
  }

  async function submit(action: Action, note?: string) {
    setError("");
    const url = `/api/invoices/${invoice.id}`;
    const patch = (body: object) => fetch(url, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    try {
      const body = action === "reopen" || action === "delete" ? { action, note } : { action, note, compared, confirmed, fields: toFields(form) };
      setBusy(action);
      const response = action === "delete" ? await fetch(url, { method: "DELETE" }) : await patch(body);
      const result = await response.json().catch(() => ({}));
      if (!response.ok) {
        // Something may have changed since this page loaded, for example another clerk approved a copy.
        if (response.status === 409) {
          const latest: InvoiceDetail | null = await fetch(url).then((r) => (r.ok ? r.json() : null));
          if (latest && dirty && latest.status !== "approved" && latest.status !== "rejected") setInvoice(latest); // keeps the clerk's typing
          else if (latest) load(latest);
          setAsking("");
        }
        throw new Error(result.error);
      }

      if (action === "save" || action === "reopen") {
        load(result);
        setAsking("");
        setBusy("");
        title.current?.focus();
        return notify({ text: action === "save" ? "Saved and checked again." : "Reopened. This invoice is now in review." });
      }
      if (action === "delete") {
        forgetUploads(invoice.id);
        notify({ text: "Invoice deleted." });
        router.push("/");
      } else {
        notify({ text: `${DONE[action]} ${result.nextId ? "Here is the next invoice." : "No new invoices are left."}` });
        router.push(result.nextId ? `/invoices/${result.nextId}` : "/");
      }
      router.refresh(); // busy stays set, so nothing can be pressed while the next page loads
    } catch (e) {
      setError((e as Error).message || "Nothing was saved. Please try again.");
      setBusy("");
    }
  }

  const questions = {
    review: { title: "Send for review", text: "The invoice stays open so someone else can check it.", confirm: "Send for review", busyLabel: "Sending...", note: { label: "Note for the reviewer (optional)", required: false } },
    reject: {
      title: "Reject this invoice", text: "It will be locked and kept out of every payment file. You can reopen it later.", confirm: "Reject", busyLabel: "Rejecting...", danger: true,
      note: { label: "Reason", required: true, value: isDuplicate(flags) ? "Duplicate invoice" : "" },
    },
    reopen: {
      title: status === "approved" ? "Undo the approval" : "Reopen this invoice", text: "The invoice goes back to review and can be changed again.",
      confirm: status === "approved" ? "Undo approval" : "Reopen", busyLabel: "Reopening...", note: { label: "Reason", required: true },
    },
    delete: deleteQuestion(invoice),
  } satisfies Record<string, Question>;

  const reopenItem: MenuItem = { label: status === "approved" ? "Undo approval" : "Reopen", icon: "undo", run: () => ask("reopen") };
  const deleteItem: MenuItem = { label: "Delete", icon: "trash", run: () => ask("delete") };
  const menuItems = locked && !invoice.exported_at ? [reopenItem, deleteItem] : [deleteItem];

  const errorText = error && !asking && <p className="error" role="alert">{error}</p>;
  const problem = (flag: Flag) => {
    const field = flagField(flag.code);
    return (
      <li key={flag.code}>
        <div className="problem">
          {flag.level === "block" ? (
            <p><Icon name="block" /> <span>{flag.message}</span></p>
          ) : (
            <label className="check">
              <input
                type="checkbox" checked={confirmed.includes(flag.code)} disabled={dirty || !!busy}
                onChange={(e) => setConfirmed(e.target.checked ? [...confirmed, flag.code] : confirmed.filter((c) => c !== flag.code))}
              />
              <span>{flag.message}</span>
            </label>
          )}
          {field && <button type="button" className="link" aria-label={`Show: ${flag.message}`} onClick={() => showField(field)}>Show</button>}
        </div>
        {flag.match && <Comparison fields={fields} match={flag.match} />}
      </li>
    );
  };

  return (
    <div className="invoice">
      <div className="invoice-bar">
        <Link href="/" className="back">Back to invoices</Link>
        <Menu items={menuItems} disabled={!!busy} />
      </div>

      <section className="result" aria-label="Result">
        <div className={`verdict ${verdict.tone}`}>
          <div className="verdict-text" role="status">
            <span className="verdict-icon"><Icon name={verdict.icon} /></span>
            <div>
              <h1 ref={title} tabIndex={-1}>{verdict.title}</h1>
              <p>{verdict.text}</p>
              {status === "review" && <p><strong>This invoice is in review.</strong></p>}
              {invoice.exported_at && (
                <a href={`/api/export?batch=${encodeURIComponent(invoice.exported_at)}`}><Icon name="download" /> Download that payment file again</a>
              )}
            </div>
          </div>
          <div className="facts">
            <p className="total">{fields.total === null ? "No total" : formatMoney(fields.total, fields.currency)}</p>
            <p><strong>{fields.vendor_name ?? "No vendor"}</strong></p>
            <p>{fields.invoice_number ? `Invoice ${fields.invoice_number}` : "No invoice number"}</p>
            {gstRates(fields.tax_lines).map(({ rate, parts }, i) => <p key={i}><strong>GST {rate}</strong> ({parts})</p>)}
          </div>
        </div>
        {!locked && (
          <ul className="checklist" aria-label="Checks">
            {checklist(flags, fields).map(({ label, level }) => (
              <li key={label} className={`level-${level}`}><Icon name={LEVELS[level].icon} /> {label}<span className="visually-hidden">: {LEVELS[level].text}</span></li>
            ))}
          </ul>
        )}
      </section>
      {locked && errorText}

      <div className="split">
        {children}
        <div className="review">
          {(!locked || flags.length > 0) && (
            <section className="decide" aria-labelledby="decide-title">
              <h2 id="decide-title">{flags.length ? `${count(flags.length, "point")} to check` : "Your decision"}</h2>
              {flags.length > 0 && <ul className="problems">{[...blockers, ...toConfirm].map(problem)}</ul>}
              {locked ? (
                <div className="actions"><button type="button" className="button" disabled={!!busy} onClick={() => ask("reopen")}>Undo approval</button></div>
              ) : (
                <div className="decision">
                  {blockers.length === 0 && (
                    <label className="check">
                      <input type="checkbox" checked={compared} disabled={dirty || !!busy} onChange={(e) => setCompared(e.target.checked)} />
                      <span>I compared the vendor, invoice number and total with the document.</span>
                    </label>
                  )}
                  <div className="actions">
                    <button type="button" className="button primary" disabled={!!whyNot || !!busy} aria-describedby="why-not" onClick={() => submit("approve")}>
                      <Icon name="check" /> {busy === "approve" ? "Approving..." : "Approve"}
                    </button>
                    {status !== "review" && <button type="button" className="button" disabled={!!busy} onClick={() => ask("review")}>Send for review</button>}
                    <button type="button" className="button reject" disabled={!!busy} onClick={() => ask("reject")}>Reject</button>
                  </div>
                  <p className="hint" id="why-not">{whyNot || "Approving locks the invoice. It does not make a payment."}</p>
                  {!dirty && errorText}
                </div>
              )}
            </section>
          )}

          <form className="details" aria-label="Invoice details" onSubmit={(e) => { e.preventDefault(); if (dirty) submit("save"); }}>
            <InvoiceFields invoice={invoice} form={form} disabled={locked || !!busy} locked={locked} onChange={change} gstError={gstError} onReadGst={fillGst} />
            {dirty && (
              <div className="save-bar">
                <button type="submit" className="button primary" disabled={!!busy}>{busy === "save" ? "Checking..." : "Save and check again"}</button>
                {errorText || <p>You have unsaved changes.</p>}
              </div>
            )}
          </form>

          <InvoiceHistory events={invoice.events} />
        </div>
      </div>

      {asking && (
        <AskDialog key={asking} question={questions[asking]} busy={!!busy} error={error} onCancel={() => setAsking("")} onConfirm={(note) => submit(asking, note)} />
      )}
    </div>
  );
}
