"use client";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { formatMoney, HOME_CURRENCY } from "@/lib/checks";
import type { Row } from "./Badge";
import Icon from "./Icon";
import { formatTime } from "./InvoiceHistory";
import { notify } from "./Toaster";

const invoices = (count: number) => `${count} ${count === 1 ? "invoice" : "invoices"}`;
const batchUrl = (batch: string) => `/api/export?batch=${encodeURIComponent(batch)}`;
const download = (url: string) => Object.assign(document.createElement("a"), { href: url, download: "" }).click();

export default function ExportBar({ approved, ready, value }: { approved: Row[]; ready: Row[]; value: number }) {
  const router = useRouter();
  const dialog = useRef<HTMLDialogElement>(null);
  const [busy, setBusy] = useState(false);
  const held = approved.filter((row) => !row.exported_at).length - ready.length;
  const lastBatch = approved.map((row) => row.exported_at ?? "").sort().at(-1);
  const foreign = ready.filter((row) => row.fields.currency?.toUpperCase() !== HOME_CURRENCY).length;
  const worth = `${formatMoney(value, HOME_CURRENCY)}${foreign ? `, plus ${foreign} in another currency` : ""}`;

  async function send() {
    setBusy(true);
    const response = await fetch("/api/export", { method: "POST" }).catch(() => null);
    const result = await response?.json().catch(() => null);
    dialog.current?.close();
    setBusy(false);
    router.refresh();
    if (!response?.ok || !result)
      return notify({ text: result?.error ?? "We lost the connection. Check the list to see whether the invoices were sent before trying again.", error: true });
    const again = () => download(batchUrl(result.batch));
    again();
    notify({
      text: `${invoices(result.count)} sent for payment.${result.held ? ` ${result.held} ${result.held === 1 ? "was" : "were"} held back because of a matching past payment.` : ""}`,
      action: { label: "Download again", run: again },
    });
  }

  return (
    <div className="export">
      <div>
        <p>
          {ready.length
            ? <><strong>{invoices(ready.length)}</strong> ready to pay, worth <strong className="amount">{worth}</strong></>
            : "Nothing is waiting for payment. Invoices you approve are collected here."}
        </p>
        {held > 0 && <p>{invoices(held)} held back because of a matching past payment.</p>}
        {lastBatch && <p><a href={batchUrl(lastBatch)} download>Download the payment file from {formatTime(lastBatch)}</a></p>}
      </div>
      {ready.length > 0 && <button className="button primary" onClick={() => dialog.current?.showModal()}><Icon name="rupee" />Export for payment ({ready.length})</button>}

      <dialog ref={dialog} className="confirm" aria-labelledby="export-title">
        <h2 id="export-title">Send {invoices(ready.length)} for payment?</h2>
        <p>You will get a payment file worth {worth}. {ready.length === 1 ? "The invoice is" : "The invoices are"} then marked as sent for payment.</p>
        <p><strong>This is final.</strong> Invoices sent for payment cannot be undone or sent again.</p>
        <div className="actions">
          <button className="button" autoFocus disabled={busy} onClick={() => dialog.current?.close()}>Cancel</button>
          <button className="button primary" disabled={busy} onClick={send}>{busy ? "Exporting" : "Export for payment"}</button>
        </div>
      </dialog>
    </div>
  );
}
