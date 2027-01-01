import type { InvoiceRow } from "@/lib/schema";
import type { Question } from "./AskDialog";

/** The same question is asked from the list and from the invoice page. */
export const deleteQuestion = ({ exported_at }: Pick<InvoiceRow, "exported_at">): Question => ({
  title: "Delete this invoice?",
  text: `The invoice, its file and its history are erased for good. This cannot be undone.${
    exported_at ? " It was already sent for payment, so if the same invoice arrives again, the tool will not know it was paid." : ""
  }`,
  confirm: "Delete", busyLabel: "Deleting...", danger: true,
});
