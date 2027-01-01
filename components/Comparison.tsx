import Link from "next/link";
import { formatDate, formatMoney, numberKey, toPaise, vendorKey, type Match } from "@/lib/checks";
import type { Fields } from "@/lib/schema";
import Icon from "./Icon";

/** This invoice next to the earlier one it seems to repeat. */
export default function Comparison({ fields: f, match: m }: { fields: Fields; match: Match }) {
  const past = m.invoiceId === null;
  const rows = [
    { label: "Vendor", mine: f.vendor_name ?? "-", theirs: m.vendor ?? "-", same: !!vendorKey(f.vendor_name) && vendorKey(f.vendor_name) === vendorKey(m.vendor) },
    { label: "Invoice number", mine: f.invoice_number ?? "-", theirs: m.number ?? "-", same: !!numberKey(f.invoice_number) && numberKey(f.invoice_number) === numberKey(m.number) },
    // A past payment holds the day it was paid, which is not comparable with an invoice date.
    { label: "Date", mine: formatDate(f.invoice_date), theirs: past && m.date ? `Paid ${formatDate(m.date)}` : formatDate(m.date), same: !past && !!f.invoice_date && f.invoice_date === m.date },
    { label: "Total", mine: formatMoney(f.total, f.currency), theirs: formatMoney(m.total, m.currency), same: f.total !== null && m.total !== null && toPaise(f.total) === toPaise(m.total) && f.currency === m.currency },
  ];
  return (
    <div className="comparison">
      <table>
        <thead>
          <tr><th><span className="visually-hidden">Detail</span></th><th>This invoice</th><th>{past ? "Past payment" : "Earlier invoice"}</th></tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.label}>
              <th scope="row">{row.label}{row.same && <span className="same"><Icon name="check" /> Same</span>}</th>
              <td>{row.mine}</td>
              <td>{row.theirs}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {m.invoiceId && <Link href={`/invoices/${m.invoiceId}`}>Open the earlier invoice <Icon name="arrow" /></Link>}
    </div>
  );
}
