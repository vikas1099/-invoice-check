"use client";
import { useLayoutEffect, useRef, useState } from "react";

export type Question = {
  title: string;
  text: string;
  confirm: string;
  busyLabel: string;
  danger?: boolean;
  note?: { label: string; required: boolean; value?: string; mustBe?: string };
};
type Props = { question: Question; busy: boolean; error: string; onCancel: () => void; onConfirm: (note: string) => void };

/** Asks before an action, with a note when the history needs one. */
export default function AskDialog({ question, busy, error, onCancel, onConfirm }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [note, setNote] = useState(question.note?.value ?? "");

  // Closing before React removes the dialog lets the browser return focus to the button that opened it.
  useLayoutEffect(() => {
    const element = dialog.current!;
    element.showModal();
    return () => element.close();
  }, []);

  return (
    <dialog ref={dialog} className="ask" aria-labelledby="ask-title" onCancel={(e) => { e.preventDefault(); if (!busy) onCancel(); }}>
      <form onSubmit={(e) => { e.preventDefault(); onConfirm(note.trim()); }}>
        <h2 id="ask-title">{question.title}</h2>
        <p>{question.text}</p>
        {question.note && (
          <div>
            <label htmlFor="ask-note">{question.note.label}</label>
            <input id="ask-note" value={note} maxLength={500} autoComplete="off" disabled={busy} onChange={(e) => setNote(e.target.value)} />
          </div>
        )}
        {error && <p className="error" role="alert">{error}</p>}
        <div className="actions">
          <button type="button" className="button" disabled={busy} onClick={onCancel}>Cancel</button>
          <button type="submit" className={`button ${question.danger ? "danger" : "primary"}`} disabled={busy || (question.note?.required && !note.trim()) || (!!question.note?.mustBe && note.trim() !== question.note.mustBe)}>
            {busy ? question.busyLabel : question.confirm}
          </button>
        </div>
      </form>
    </dialog>
  );
}
