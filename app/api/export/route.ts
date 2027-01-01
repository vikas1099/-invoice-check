import { csvCell } from "@/lib/checks";
import { listInvoices } from "@/lib/db";

export const dynamic = "force-dynamic";

export async function GET() {
  const header = ["Status", "Vendor", "GSTIN / tax number", "Invoice number", "Invoice date", "Due date", "Currency",
    "Subtotal", "Tax", "Other charges", "Total", "Issues", "File", "Uploaded"];
  const rows = (await listInvoices()).map(({ status, fields: f, flags, file_name, created_at }) => [
    status === "extracted" ? "new" : status, f.vendor_name, f.vendor_tax_id, f.invoice_number, f.invoice_date, f.due_date, f.currency,
    f.subtotal, f.tax, f.other_charges, f.total, flags.map((flag) => flag.message).join(" | "), file_name, created_at,
  ]);
  // The byte order mark makes Excel read the file as UTF-8.
  const csv = "\uFEFF" + [header, ...rows].map((row) => row.map(csvCell).join(",")).join("\r\n");
  return new Response(csv, {
    headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": 'attachment; filename="invoices.csv"' },
  });
}
