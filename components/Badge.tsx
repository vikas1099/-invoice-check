import { isDuplicate } from "@/lib/checks";
import type { CheckedInvoice } from "@/lib/db";

/** What the dashboard needs to know about an invoice. */
export type Row = Pick<CheckedInvoice, "id" | "file_name" | "status" | "fields" | "flags" | "exported_at"> & { gstRead: boolean };

export default function Badge({ status, flags, exported_at }: Omit<Row, "gstRead">) {
  if (exported_at) return <span className="badge quiet">Sent for payment</span>;
  if (status === "rejected") return <span className="badge quiet">Rejected</span>;
  // An approved invoice is only ever flagged when it matches an imported past payment.
  if (status === "approved") return flags.length ? <span className="badge bad">Already paid</span> : <span className="badge ok">Approved</span>;
  if (isDuplicate(flags)) return <span className="badge bad">Duplicate</span>;
  if (status === "review") return <span className="badge warn">In review</span>;
  return flags.length ? <span className="badge warn">Needs a look</span> : <span className="badge ready">Ready to approve</span>;
}
