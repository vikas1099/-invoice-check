import History from "@/components/History";
import Upload from "@/components/Upload";
import { formatMoney, HOME_CURRENCY, toPaise } from "@/lib/checks";
import { listInvoices } from "@/lib/db";

export const dynamic = "force-dynamic";

export default async function Dashboard() {
  const invoices = await listInvoices();
  const approved = invoices.filter((i) => i.status === "approved");
  const paise = approved
    .filter((i) => i.fields.currency?.toUpperCase() === HOME_CURRENCY)
    .reduce((sum, i) => sum + toPaise(i.fields.total ?? 0), 0);
  const duplicates = invoices.filter((i) => i.flags.some((f) => f.code.startsWith("duplicate"))).length;

  return (
    <>
      <h1>Invoices</h1>
      <Upload />
      <dl className="stats">
        <div><dt>Awaiting a decision</dt><dd>{invoices.length - approved.length}</dd></div>
        <div><dt>Approved</dt><dd>{approved.length}</dd></div>
        <div><dt>Approved value ({HOME_CURRENCY})</dt><dd>{formatMoney(paise / 100, HOME_CURRENCY)}</dd></div>
        <div><dt>Duplicates caught</dt><dd>{duplicates}</dd></div>
      </dl>
      <History rows={invoices.map(({ id, file_name, status, fields, flags }) => ({ id, file_name, status, fields, flags }))} />
    </>
  );
}
