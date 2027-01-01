"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { formatDate, formatMoney } from "@/lib/checks";
import type { CheckedInvoice } from "@/lib/db";

export type HistoryRow = Pick<CheckedInvoice, "id" | "file_name" | "status" | "fields" | "flags">;

function Badge({ status, flags }: HistoryRow) {
  if (status === "approved") return <span className="badge ok">Approved</span>;
  if (flags.some((f) => f.code.startsWith("duplicate"))) return <span className="badge bad">Duplicate</span>;
  if (status === "review") return <span className="badge warn">In review</span>;
  return flags.length ? <span className="badge warn">Needs a look</span> : <span className="badge ready">Ready to approve</span>;
}

export default function History({ rows }: { rows: HistoryRow[] }) {
  const router = useRouter();
  const [status, setStatus] = useState("all");
  const [query, setQuery] = useState("");
  const text = query.trim().toLowerCase();
  const shown = rows.filter(
    (r) =>
      (status === "all" || r.status === status) &&
      [r.fields.vendor_name, r.fields.invoice_number, r.file_name].some((v) => v?.toLowerCase().includes(text)),
  );

  return (
    <section className="panel">
      <div className="panel-head">
        <h2>History</h2>
        <div className="filters">
          <input type="search" aria-label="Search by vendor or invoice number" placeholder="Vendor or invoice number" value={query} onChange={(e) => setQuery(e.target.value)} />
          <select aria-label="Filter by status" value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="all">All statuses</option>
            <option value="extracted">New</option>
            <option value="review">In review</option>
            <option value="approved">Approved</option>
          </select>
          <a className="button" href="/api/export">Export CSV</a>
        </div>
      </div>
      {shown.length === 0 ? (
        <p className="empty">{rows.length ? "No invoices match this search." : "No invoices yet. Upload one to get started."}</p>
      ) : (
        <div className="scroll">
          <table className="history">
            <thead>
              <tr><th>Vendor</th><th>Invoice number</th><th>Date</th><th className="num">Total</th><th>Status</th></tr>
            </thead>
            <tbody>
              {shown.map((r) => (
                // The whole row opens the invoice for mouse users; the link inside it serves the keyboard.
                <tr key={r.id} onClick={(e) => { if (!(e.target as HTMLElement).closest("a") && !getSelection()?.toString()) router.push(`/invoices/${r.id}`); }}>
                  <td><Link href={`/invoices/${r.id}`}>{r.fields.vendor_name || r.file_name}</Link></td>
                  <td>{r.fields.invoice_number || "-"}</td>
                  <td>{formatDate(r.fields.invoice_date)}</td>
                  <td className="num">{formatMoney(r.fields.total, r.fields.currency)}</td>
                  <td><Badge {...r} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
