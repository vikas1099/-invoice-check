"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import DeleteHistory from "./DeleteHistory";
import Icon from "./Icon";

type Result = { added: number; known: number; problems: string[] };
const SHOWN = 3;

export default function PastPayments({ hasInvoices, hasPayments }: { hasInvoices: boolean; hasPayments: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<Result | null>(null);
  const [error, setError] = useState("");

  async function send(file: File | undefined) {
    if (!file) return;
    setBusy(true);
    setError("");
    setResult(null);
    const form = new FormData();
    form.set("file", file);
    const response = await fetch("/api/past-payments", { method: "POST", body: form }).catch(() => null);
    const body = await response?.json().catch(() => null);
    if (response?.ok && body) setResult(body);
    else setError(body?.error ?? "The import did not go through. Check your connection and try again.");
    setBusy(false);
    router.refresh();
  }

  return (
    <section className="extras" aria-label="Past payments and history">
      <div>
        <label className={`text-button ${busy ? "disabled" : ""}`}>
          <Icon name="upload" />{busy ? "Importing" : "Import past payments"}
          <input type="file" accept=".csv,text/csv" className="visually-hidden" disabled={busy} onChange={(e) => { send(e.target.files?.[0]); e.target.value = ""; }} />
        </label>
        <p>Catches invoices you paid before using this tool. Use a CSV with the columns Vendor and Invoice number, and if you have them Amount, Payment date and GSTIN.</p>
        <div role="status">
          {result && (
            <p className="import-result">
              {result.added} {result.added === 1 ? "payment" : "payments"} added.
              {result.known > 0 && ` ${result.known} already known.`}
              {result.problems.length > 0 && ` ${result.problems.length} ${result.problems.length === 1 ? "row was" : "rows were"} skipped:`}
            </p>
          )}
          {result && result.problems.length > 0 && (
            <ul>
              {result.problems.slice(0, SHOWN).map((problem) => <li key={problem}>{problem}</li>)}
              {result.problems.length > SHOWN && <li>And {result.problems.length - SHOWN} more.</li>}
            </ul>
          )}
        </div>
        {error && <p className="error" role="alert">{error}</p>}
      </div>
      {(hasInvoices || hasPayments) && (
        <div>
          <div className="history-actions">
            {hasInvoices && <a className="text-button" href="/api/export" download><Icon name="download" />Download history</a>}
            <DeleteHistory />
          </div>
          <p>Every invoice with its status and any problems found, as a spreadsheet file. Deleting erases it all.</p>
        </div>
      )}
    </section>
  );
}
