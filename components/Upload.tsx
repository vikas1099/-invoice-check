"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";

const MAX_BYTES = 4 * 1024 * 1024;

export default function Upload() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [over, setOver] = useState(false);
  const [error, setError] = useState("");

  async function send(file: File | undefined) {
    if (!file || busy) return;
    if (file.size > MAX_BYTES) return setError("This file is over 4 MB. Upload a smaller copy.");
    setBusy(true);
    setError("");
    try {
      const form = new FormData();
      form.set("file", file);
      const response = await fetch("/api/invoices", { method: "POST", body: form });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error);
      router.push(`/invoices/${result.id}`);
    } catch (e) {
      setError((e as Error).message || "The upload failed. Please try again.");
      setBusy(false);
    }
  }

  return (
    <section
      className={`upload ${over ? "over" : ""}`}
      aria-busy={busy}
      onDragOver={(e) => { e.preventDefault(); setOver(true); }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => { e.preventDefault(); setOver(false); send(e.dataTransfer.files[0]); }}
    >
      <div>
        <h2>{busy ? "Reading the invoice" : "Check an invoice"}</h2>
        <p role="status">{busy ? "This usually takes a few seconds. Keep this page open." : "Drop a file here, or choose one. PDF, JPG or PNG, up to 4 MB."}</p>
        {error && <p className="error" role="alert">{error}</p>}
      </div>
      <label className={`button primary ${busy ? "disabled" : ""}`}>
        {busy ? "Reading..." : "Choose file"}
        <input
          type="file"
          className="visually-hidden"
          accept="application/pdf,image/jpeg,image/png"
          disabled={busy}
          onChange={(e) => { send(e.target.files?.[0]); e.target.value = ""; }}
        />
      </label>
    </section>
  );
}
