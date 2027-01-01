import { effectiveRate } from "@/lib/checks";
import type { CheckedInvoice } from "@/lib/db";
import { TAX_TYPES } from "@/lib/schema";
import Icon from "./Icon";
import type { Form } from "./InvoiceFields";

const NAMES: Partial<Record<(typeof TAX_TYPES)[number], string>> = { GST: "GST (not split)", CESS: "Cess", OTHER: "Other tax" };
const COLUMNS = { rate: "Rate %", taxable_value: "Taxable value", amount: "Tax amount" } as const;
type Row = Form["tax_lines"][number];
type Props = { invoice: CheckedInvoice; rows: Row[]; disabled: boolean; locked: boolean; onChange: (rows: Row[]) => void; error: string; onRead: () => void };

/** Each GST type and percentage, filled in from the document. The clerk only corrects what was misread. */
export default function GstBreakdown({ invoice, rows, disabled, locked, onChange, error, onRead }: Props) {
  const change = (index: number, update: Partial<Row>) => onChange(rows.map((row, i) => (i === index ? { ...row, ...update } : row)));
  const rate = effectiveRate(invoice.fields);
  const read = !!invoice.ai_data.tax_lines;

  return (
    <div id="tax_lines" tabIndex={-1} role="group" aria-labelledby="gst-title">
      <div className="lines-head"><h3 id="gst-title">GST</h3></div>
      {!read && !error && <p className="hint" role="status">Reading the GST percentages from the document...</p>}
      {!read && error && <p className="error" role="alert">{error} <button type="button" className="link" onClick={onRead}>Read GST again</button></p>}
      {read && rows.length === 0 && (
        <p className="hint">
          No GST percentage was found on this invoice.
          {!!rate && ` The tax works out at about ${rate}% of the taxable amount (calculated, not read from the document).`}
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
      {!locked && read && <button type="button" className="link" disabled={disabled} onClick={() => onChange([...rows, { type: "GST", rate: "", taxable_value: "", amount: "" }])}>Add a missed GST row</button>}
    </div>
  );
}
