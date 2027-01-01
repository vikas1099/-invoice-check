import type { InvoiceRow } from "@/lib/schema";
import type { Question } from "./AskDialog";
import { notify } from "./Toaster";

/** The same question is asked from the list and from the invoice page. */
export const deleteQuestion = ({ status, exported_at }: Pick<InvoiceRow, "status" | "exported_at">): Question => ({
  title: "Delete this invoice?",
  text: exported_at
    ? "It was already sent for payment, and deleting it does not stop that payment. It leaves the list, but a second copy will still be blocked as a duplicate."
    : status === "approved"
      ? "It will be removed from the list and will not be paid. If you undo this, it comes back for review, not as approved."
      : "It will be removed from the list. You can undo this straight afterwards.",
  confirm: "Delete", busyLabel: "Deleting...", danger: true,
});

/** Confirms the deletion and offers Undo. */
export function notifyDeleted(id: string, refresh: () => void) {
  const undo = async () => {
    const options = { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "restore" }) };
    const restored = await fetch(`/api/invoices/${id}`, options).then((r) => r.ok, () => false);
    refresh();
    notify(restored ? { text: "Invoice restored." } : { text: "The invoice could not be restored. Please try again.", error: true });
  };
  notify({ text: "Invoice deleted.", action: { label: "Undo", run: undo } });
}
