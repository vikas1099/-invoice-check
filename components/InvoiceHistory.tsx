import { FIELD_LABELS, gstText } from "@/lib/checks";
import type { Fields, InvoiceEvent } from "@/lib/schema";

const EVENT_LABELS: Record<InvoiceEvent["action"], string> = {
  uploaded: "Uploaded and read by AI", edited: "Edited", review: "Sent for review", approved: "Approved", rejected: "Rejected",
  reopened: "Reopened for review", exported: "Sent for payment", deleted: "Deleted", restored: "Restored", gst_read: "GST read by AI",
};

export const formatTime = (iso: string) =>
  new Date(iso).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata" });

function describe(field: string, value: unknown) {
  if (field === "line_items")
    return (value as Fields["line_items"]).map((l) => `${l.description ?? "No description"}: ${l.quantity ?? "-"} x ${l.unit_price ?? "-"} = ${l.amount ?? "-"}`).join("; ") || "empty";
  if (field === "tax_lines") return gstText(value as Fields["tax_lines"]) || "empty";
  return String(value ?? "") || "empty";
}

export default function InvoiceHistory({ events }: { events: InvoiceEvent[] }) {
  return (
    <details className="history">
      <summary>History <span className="hint">({events.length})</span></summary>
      <ol className="events">
        {events.map(({ id, action, created_at, details }) => (
          <li key={id}>
            <strong>{EVENT_LABELS[action]}</strong>{" "}
            <time dateTime={created_at} suppressHydrationWarning>{formatTime(created_at)}</time>
            {details.note && <p className="note">Note: {details.note}</p>}
            {details.model && <p>Model: {details.model}</p>}
            {details.changes?.map((c) => (
              <p key={c.field}>{FIELD_LABELS[c.field]}: {describe(c.field, c.from)} changed to {describe(c.field, c.to)}</p>
            ))}
            {details.confirmed?.map((text) => <p key={text}>Confirmed: {text}</p>)}
            {details.reasons?.map((text) => <p key={text}>{text}</p>)}
          </li>
        ))}
      </ol>
    </details>
  );
}
