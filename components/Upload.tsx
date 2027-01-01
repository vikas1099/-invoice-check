"use client";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

const MAX_BYTES = 4 * 1024 * 1024;

export default function Upload() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [over, setOver] = useState(false);
  const [error, setError] = useState("");
  const [name, setName] = useState("");
  const [slow, setSlow] = useState(false);

  useEffect(() => {
    if (!busy) return;
    const timer = setTimeout(() => setSlow(true), 12_000);
    return () => { clearTimeout(timer); setSlow(false); };
  }, [busy]);

  async function send(file: File | undefined) {
    if (!file || busy) return;
    if (file.size > MAX_BYTES) return setError("This file is over 4 MB. Upload a smaller copy.");
    setName(file.name);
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
      <div className="upload-text">
        <svg className="upload-icon" viewBox="0 0 52 60" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M8 4h25l13 13v39H8z M33 4v13h13" />
          <path className="arrow" d="M27 46V28 M19 35l8-8 8 8" />
          <path className="scan" d="M14 24h26" />
        </svg>
        <div>
          <h2>{busy ? `Reading ${name}` : "Check an invoice"}</h2>
          <p role="status">
            {!busy
              ? "Drop a file here, or choose one. PDF, JPG or PNG, up to 4 MB."
              : slow
                ? "Still reading. The AI service is slow right now, and this can take up to 90 seconds."
                : "AI is reading the invoice, then the checks will run. Keep this page open."}
          </p>
          {error && <p className="error" role="alert">{error}</p>}
        </div>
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
      {busy && <div className="progress" aria-hidden="true" />}
    </section>
  );
}
