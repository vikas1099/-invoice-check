import { gstText } from "@/lib/checks";
import { toCsv } from "@/lib/csv";
import { exportForPayment, listInvoices, Refusal } from "@/lib/db";

export const dynamic = "force-dynamic";

/** Without ?batch: the full history. With it: one payment file, which can be downloaded again if it was lost. */
export async function GET(request: Request) {
  const batch = new URL(request.url).searchParams.get("batch");
  const invoices = (await listInvoices()).filter((row) => !batch || row.exported_at === batch);
  const rows = batch
    ? [
        ["Vendor", "GSTIN", "Invoice number", "Invoice date", "Due date", "Currency", "Total"],
        ...invoices.map(({ fields: f }) => [f.vendor_name, f.vendor_tax_id, f.invoice_number, f.invoice_date, f.due_date, f.currency, f.total]),
      ]
    : [
        ["Status", "Vendor", "GSTIN / tax number", "Invoice number", "Invoice date", "Due date", "Currency",
          "Taxable amount", "Tax amount", "GST rates", "Other charges", "Total invoice value", "Issues", "File", "Uploaded", "Sent for payment"],
        ...invoices.map(({ status, fields: f, flags, file_name, created_at, exported_at }) => [
          status === "extracted" ? "new" : status, f.vendor_name, f.vendor_tax_id, f.invoice_number, f.invoice_date, f.due_date, f.currency,
          f.subtotal, f.tax, gstText(f.tax_lines), f.other_charges, f.total, flags.map((flag) => flag.message).join(" | "), file_name, created_at, exported_at,
        ]),
      ];
  const name = batch ? `payments-${batch.slice(0, 10)}.csv` : "invoices.csv";
  if (batch && !invoices.length) return new Response("Payment file not found", { status: 404 });
  return new Response(toCsv(rows), {
    headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${name}"` },
  });
}

/** Marks the approved invoices as sent for payment. The file itself is then downloaded with GET ?batch=. */
export async function POST() {
  try {
    return Response.json(await exportForPayment());
  } catch (error) {
    if (error instanceof Refusal) return Response.json({ error: error.message }, { status: error.status });
    console.error(error);
    return Response.json({ error: "Something went wrong and nothing was exported. Please try again." }, { status: 500 });
  }
}
