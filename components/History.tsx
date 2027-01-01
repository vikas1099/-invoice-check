"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { gstRates } from "@/lib/gst";
import { effectiveRate, formatDate, formatMoney, HOME_CURRENCY, isDuplicate, toPaise, urgency } from "@/lib/checks";
import AskDialog from "./AskDialog";
import Badge, { type Row } from "./Badge";
import { deleteQuestion } from "./deleting";
import ExportBar from "./ExportBar";
import Icon, { type IconName } from "./Icon";
import { readGst } from "./readGst";
import { notify } from "./Toaster";
import { forgetUploads } from "./Upload";

const TABS = { todo: "To do", approved: "Approved", rejected: "Rejected" };
type Tab = keyof typeof TABS;
type Only = "due" | "duplicates" | "ready" | null;

const ONLY_TEXT = { due: "due this week or overdue", duplicates: "duplicates", ready: "ready to pay" };
const EMPTY: Record<Tab, string> = {
  todo: "You are all caught up. New uploads appear here, the most urgent first.",
  approved: "Nothing approved yet. Open an invoice in To do, compare it with the document and approve it.",
  rejected: "Nothing rejected. Invoices you turn down are kept here with your reason.",
};
const STEPS: { icon: IconName; title: string; text: string }[] = [
  { icon: "upload", title: "Add", text: "Upload the invoices you received. AI reads the vendor, dates and amounts." },
  { icon: "search", title: "Check", text: "Sums, dates, GSTIN and duplicates are checked. Anything odd is pointed out." },
  { icon: "check", title: "Decide", text: "You approve, reject or send for review. Then export the approved ones for payment." },
];

const tried = new Set<string>(); // once per visit, so a busy AI service is not asked over and over

/** GST percentages and types under the total. */
function Gst({ row: { fields, gstRead } }: { row: Row }) {
  const rate = effectiveRate(fields);
  if (fields.tax_lines.length) return gstRates(fields.tax_lines).map(({ rate, parts }, i) => <span className="gst" key={i}><b>GST {rate}</b> {parts}</span>);
  if (gstRead) return <span className="gst">{rate ? `Tax about ${rate}%` : "No GST found"}</span>;
  return <span className="gst">{tried.has("stopped") ? "GST not read yet" : "Reading GST..."}</span>;
}

const tabOf = (row: Row): Tab => (row.status === "approved" || row.status === "rejected" ? row.status : "todo");

export default function History({ rows, today }: { rows: Row[]; today: string }) {
  const router = useRouter();
  const [tab, setTab] = useState<Tab>("todo");
  const [only, setOnly] = useState<Only>(null);
  const [query, setQuery] = useState("");
  const list = useRef<HTMLElement>(null);
  const [deleting, setDeleting] = useState<Row | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  // Invoices saved before GST was read are read now, one at a time. It stops at the first failure, which is usually the AI limit.
  const unread = rows.filter((row) => !row.gstRead).map((row) => row.id).join();
  useEffect(() => {
    const id = unread.split(",").find((value) => value && !tried.has(value));
    if (!id || tried.has("stopped")) return;
    tried.add(id);
    readGst(id).catch(() => tried.add("stopped")).finally(() => router.refresh());
  }, [unread, router]);

  async function remove({ id }: Row) {
    setBusy(true);
    setError("");
    const response = await fetch(`/api/invoices/${id}`, { method: "DELETE" }).catch(() => null);
    setBusy(false);
    if (!response?.ok) return setError((await response?.json().catch(() => null))?.error ?? "The invoice was not deleted. Please try again.");
    setDeleting(null);
    forgetUploads(id);
    notify({ text: "Invoice deleted." });
    router.refresh();
    list.current?.focus(); // the button that opened the question is about to disappear
  }

  if (!rows.length)
    return (
      <section className="panel start">
        <h2>How it works</h2>
        <ol>
          {STEPS.map((step) => <li key={step.title}><Icon name={step.icon} /><h3>{step.title}</h3><p>{step.text}</p></li>)}
        </ol>
      </section>
    );

  const dueSoon = (row: Row) => (tabOf(row) === "rejected" || row.exported_at ? null : urgency(row.fields.due_date, today));
  const todo = rows.filter((row) => tabOf(row) === "todo");
  const due = todo.filter(dueSoon);
  const duplicates = todo.filter((row) => isDuplicate(row.flags));
  const approved = rows.filter((row) => row.status === "approved");
  const ready = approved.filter((row) => !row.exported_at && !row.flags.length);
  const value = ready
    .filter((row) => row.fields.currency?.toUpperCase() === HOME_CURRENCY)
    .reduce((sum, row) => sum + toPaise(row.fields.total ?? 0), 0) / 100;

  const cards: { icon: IconName; label: string; value: string | number; tab: Tab; only: Only; tone?: string }[] = [
    { icon: "inbox", label: "To do", value: todo.length, tab: "todo", only: null },
    { icon: "clock", label: "Due this week or overdue", value: due.length, tab: "todo", only: "due", tone: "warn" },
    { icon: "copy", label: "Duplicates caught", value: duplicates.length, tab: "todo", only: "duplicates", tone: "bad" },
    { icon: "rupee", label: "Ready to pay", value: formatMoney(value, HOME_CURRENCY), tab: "approved", only: "ready" },
  ];

  const text = query.trim().toLowerCase();
  const found = rows.filter((row) => [row.fields.vendor_name, row.fields.invoice_number, row.file_name].some((v) => v?.toLowerCase().includes(text)));
  const inTab = found.filter((row) => tabOf(row) === tab);
  const picked = { due, duplicates, ready };
  const shown = only ? inTab.filter((row) => picked[only].includes(row)) : inTab;
  const show = (nextTab: Tab, nextOnly: Only) => { setTab(nextTab); setOnly(nextOnly); };

  return (
    <>
      <div className="stats" role="group" aria-label="Summary. Choose one to filter the list">
        {cards.map((card) => {
          const pressed = tab === card.tab && only === card.only;
          return (
            <button key={card.label} className={card.value ? card.tone : ""} aria-pressed={pressed} onClick={() => show(card.tab, pressed ? null : card.only)}>
              <span className="stat-icon"><Icon name={card.icon} /></span>
              <span>{card.label}</span>
              <strong>{card.value}</strong>
            </button>
          );
        })}
      </div>

      <section className="panel" aria-label="Invoice list" ref={list} tabIndex={-1}>
        <div className="panel-head">
          <div className="tabs" role="group" aria-label="Which invoices to show">
            {(Object.keys(TABS) as Tab[]).map((key) => (
              <button key={key} aria-pressed={tab === key} onClick={() => show(key, null)}>
                {TABS[key]} <span>{found.filter((row) => tabOf(row) === key).length}</span>
              </button>
            ))}
          </div>
          <div className="search">
            <Icon name="search" />
            <input type="search" aria-label="Search by vendor or invoice number" placeholder="Vendor or invoice number" value={query} onChange={(e) => setQuery(e.target.value)} />
          </div>
        </div>

        {tab === "approved" && <ExportBar approved={approved} ready={ready} value={value} />}
        {only && <p className="only">Showing only {ONLY_TEXT[only]}. <button className="link" onClick={() => setOnly(null)}>Show all</button></p>}

        {shown.length === 0 ? (
          <div className="empty" role="status">
            <Icon name={text ? "search" : "inbox"} />
            <p>
              {text
                ? `Nothing here matches “${query.trim()}”.${found.length > inTab.length ? " The numbers on the tabs show where it was found." : ""}`
                : only ? "No invoices like this right now." : EMPTY[tab]}
            </p>
            {text && <button className="link" onClick={() => setQuery("")}>Clear search</button>}
          </div>
        ) : (
          <table className="invoices">
            <thead>
              <tr><th>Vendor and invoice number</th><th>Invoice date</th><th>Due</th><th className="num">Total and GST</th><th>Status</th><th><span className="visually-hidden">Delete</span></th></tr>
            </thead>
            <tbody>
              {shown.map((row) => {
                const soon = dueSoon(row);
                return (
                  // The whole row opens the invoice for mouse users; the link inside it serves the keyboard.
                  <tr key={row.id} onClick={(e) => { if (!(e.target as HTMLElement).closest("a, button") && !getSelection()?.toString()) router.push(`/invoices/${row.id}`); }}>
                    <td><Link href={`/invoices/${row.id}`}>{row.fields.vendor_name || row.file_name}</Link><span>{row.fields.invoice_number || "No invoice number"}</span></td>
                    <td>{formatDate(row.fields.invoice_date)}</td>
                    <td>{soon && <strong className={soon.tone}>{soon.label}</strong>}<span>{row.fields.due_date ? formatDate(row.fields.due_date) : "No due date"}</span></td>
                    <td className="num">{formatMoney(row.fields.total, row.fields.currency)}<Gst row={row} /></td>
                    <td><Badge {...row} /></td>
                    <td>
                      <div className="row-end">
                        <button type="button" title="Delete" aria-label={`Delete ${row.fields.vendor_name || row.file_name}, ${row.fields.invoice_number || "no invoice number"}`} onClick={() => { setError(""); setDeleting(row); }}><Icon name="trash" /></button>
                        <Icon name="arrow" />
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </section>

      {deleting && <AskDialog question={{ ...deleteQuestion(deleting), title: `Delete ${deleting.fields.vendor_name || deleting.file_name}?` }} busy={busy} error={error} onCancel={() => setDeleting(null)} onConfirm={() => remove(deleting)} />}
    </>
  );
}
