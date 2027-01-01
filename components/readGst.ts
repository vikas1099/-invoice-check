import type { InvoiceDetail } from "@/lib/db";

// Shared by the list and the invoice page, so the same invoice is never sent to the AI twice at once.
const running = new Map<string, Promise<InvoiceDetail>>();

export function readGst(id: string): Promise<InvoiceDetail> {
  const current = running.get(id);
  if (current) return current;
  const work = fetch(`/api/invoices/${id}/gst`, { method: "POST" })
    .then(async (response) => {
      const result = await response.json().catch(() => null);
      if (!response.ok || !result) throw new Error(result?.error ?? "The GST could not be read. Please try again.");
      return result as InvoiceDetail;
    })
    .finally(() => running.delete(id));
  running.set(id, work);
  return work;
}
