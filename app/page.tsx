import History from "@/components/History";
import PastPayments from "@/components/PastPayments";
import Upload from "@/components/Upload";
import { byUrgency, todayInIndia } from "@/lib/checks";
import { hasPastPayments, listInvoices } from "@/lib/db";

export const dynamic = "force-dynamic";

export default async function Dashboard() {
  const [invoices, hasPayments] = await Promise.all([listInvoices(), hasPastPayments()]); // newest first
  const open = (status: string) => status === "extracted" || status === "review";
  const sorted = [...invoices.filter((i) => open(i.status)).sort(byUrgency), ...invoices.filter((i) => !open(i.status))];
  const rows = sorted.map(({ id, file_name, status, fields, flags, exported_at, ai_data }) => ({ id, file_name, status, fields, flags, exported_at, gstRead: !!ai_data.tax_lines }));

  return (
    <>
      <div className="intro">
        <h1>Invoices</h1>
        <p>Every invoice is read and checked before you decide to pay it.</p>
      </div>
      <Upload rows={rows} />
      <History rows={rows} today={todayInIndia()} />
      <PastPayments hasInvoices={rows.length > 0} hasPayments={hasPayments} />
    </>
  );
}
