import { effectiveRate } from "@/lib/checks";
import type { CheckedInvoice } from "@/lib/db";
import { TAX_TYPES } from "@/lib/schema";
import Icon from "./Icon";
import type { Form } from "./InvoiceFields";

const NAMES: Partial<Record<(typeof TAX_TYPES)[number], string>> = { GST: "GST (not split)", CESS: "Cess", OTHER: "Other tax" };
const COLUMNS = { rate: "Rate %", taxable_value: "Taxable value", amount: "Tax amount" } as const;
type Row = Form["tax_lines"][number];
type Props = { invoice: CheckedInvoice; rows: Row[]; disabled: boolean; locked: boolean; onChange: (rows: Row[]) => void };

/** Each GST type and percentage printed on the invoice. */
export default function GstBreakdown({ invoice, rows, disabled, locked, onChange }: Props) {
  const change = (index: number, update: Partial<Row>) => onChange(rows.map((row, i) => (i === index ? { ...row, ...update } : row)));
  const rate = effectiveRate(invoice.fields);

  return (
    <div id="tax_lines" tabIndex={-1} role="group" aria-labelledby="gst-title">
      <div className="lines-head"><h3 id="gst-title">GST</h3></div>
      {rows.length === 0 && (
        <p className="hint">
          {invoice.ai_data.tax_lines ? "No GST percentage was found on this invoice." : "This invoice was read before the tool looked for GST percentages."}
          {rate !== null && ` The tax works out at about ${rate}% of the subtotal (calculated, not read from the document).`}
        </p>
      )}
      {rows.length > 0 && (
        <table className="lines">
          <thead>
            <tr><th>Type</th>{Object.values(COLUMNS).map((label) => <th key={label}>{label}</th>)}{!locked && <th><span className="visually-hidden">Remove</span></th>}</tr>
          </thead>
          <tbody>
            {rows.map((row, i) => (
              <tr key={i}>
                <td data-label="Type">
                  <select aria-label={`GST row ${i + 1} type`} value={row.type} disabled={disabled} onChange={(e) => change(i, { type: e.target.value })}>
                    {TAX_TYPES.map((type) => <option key={type} value={type}>{NAMES[type] ?? type}</option>)}
                  </select>
                </td>
                {(Object.keys(COLUMNS) as (keyof typeof COLUMNS)[]).map((key) => (
                  <td key={key} data-label={COLUMNS[key]}>
                    <input aria-label={`GST row ${i + 1} ${COLUMNS[key].toLowerCase()}`} className="num" inputMode="decimal" value={row[key]} disabled={disabled} onChange={(e) => change(i, { [key]: e.target.value })} />
                  </td>
                ))}
                {!locked && (
                  <td>
                    <button type="button" className="icon-button" disabled={disabled} aria-label={`Remove GST row ${i + 1}`} title="Remove row" onClick={() => onChange(rows.filter((_, j) => j !== i))}><Icon name="trash" /></button>
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {!locked && <button type="button" className="link" disabled={disabled} onClick={() => onChange([...rows, { type: "GST", rate: "", taxable_value: "", amount: "" }])}>Add a GST row</button>}
    </div>
  );
}
