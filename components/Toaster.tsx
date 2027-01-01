"use client";
import { useEffect, useState } from "react";

type Toast = { text: string; error?: boolean; action?: { label: string; run: () => void } };

/** Shows a short message that survives moving to another page, because the layout stays mounted. */
export const notify = (toast: Toast) => window.dispatchEvent(new CustomEvent("toast", { detail: toast }));

export default function Toaster() {
  const [toast, setToast] = useState<Toast | null>(null);
  const [held, setHeld] = useState(false); // stays open while the pointer or keyboard is on it

  useEffect(() => {
    const show = (event: Event) => { setHeld(false); setToast((event as CustomEvent<Toast>).detail); };
    window.addEventListener("toast", show);
    return () => window.removeEventListener("toast", show);
  }, []);
  useEffect(() => {
    if (!toast || held) return;
    const timer = setTimeout(() => setToast(null), toast.action ? 10_000 : 5_000);
    return () => clearTimeout(timer);
  }, [toast, held]);

  return (
    <div className="toasts" role="status">
      {toast && (
        <div
          className={`toast ${toast.error ? "bad" : ""}`}
          onMouseEnter={() => setHeld(true)} onMouseLeave={() => setHeld(false)}
          onFocus={() => setHeld(true)} onBlur={() => setHeld(false)}
        >
          <span>{toast.text}</span>
          {toast.action && <button className="link" onClick={() => { toast.action!.run(); setToast(null); }}>{toast.action.label}</button>}
        </div>
      )}
    </div>
  );
}
