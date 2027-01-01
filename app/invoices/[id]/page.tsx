import Link from "next/link";
import { notFound } from "next/navigation";
import InvoiceReview from "@/components/InvoiceReview";
import { getInvoice } from "@/lib/db";

export const dynamic = "force-dynamic";

export default async function InvoicePage({ params }: { params: Promise<{ id: string }> }) {
  const invoice = await getInvoice((await params).id);
  if (!invoice) notFound();
  const src = `/api/invoices/${invoice.id}/file`;
  return (
    <>
      <Link href="/" className="back">Back to invoices</Link>
      <div className="split">
        <section className="document" aria-label="Original document">
          <div className="document-head">
            <h2>{invoice.file_name}</h2>
            <a href={src} target="_blank" rel="noreferrer">Open original</a>
          </div>
          {invoice.file_type === "application/pdf" ? (
            <iframe src={src} title="Original invoice" />
          ) : (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={src} alt="Original invoice" />
          )}
        </section>
        <InvoiceReview key={invoice.id} initial={invoice} />
      </div>
    </>
  );
}
