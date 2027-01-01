"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import AskDialog, { type Question } from "./AskDialog";
import Icon from "./Icon";
import { notify } from "./Toaster";
import { forgetUploads } from "./Upload";

const QUESTION: Question = {
  title: "Delete all history?",
  text: "Every invoice, file, decision and imported past payment is erased for good, for everyone using this tool. Duplicates of anything already paid will no longer be caught. Download the history first if you may need it.",
  confirm: "Delete everything", busyLabel: "Deleting...", danger: true,
  note: { label: "Type DELETE to confirm", required: true, mustBe: "DELETE" },
};

export default function DeleteHistory() {
  const router = useRouter();
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function clear() {
    setBusy(true);
    setError("");
    const response = await fetch("/api/invoices", { method: "DELETE" }).catch(() => null);
    setBusy(false);
    if (!response?.ok) return setError("The history was not deleted. Please try again.");
    setAsking(false);
    forgetUploads();
    notify({ text: "All history deleted." });
    router.refresh();
  }

  return (
    <>
      <button type="button" className="text-button delete" onClick={() => { setError(""); setAsking(true); }}><Icon name="trash" />Delete history</button>
      {asking && <AskDialog question={QUESTION} busy={busy} error={error} onCancel={() => setAsking(false)} onConfirm={clear} />}
    </>
  );
}
