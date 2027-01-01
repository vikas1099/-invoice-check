# The Invoice That Almost Got Paid: Vikas

A web tool that reads a supplier invoice with AI, checks it with ordinary code, and tells the clerk whether it is ready to approve or needs a human look.

**Live demo:** https://invoice-check-navy.vercel.app | **Use made-up invoices only.** Files to try are in [`public/samples/`](public/samples), and the app links to one.

## The problem, in my words

Staff retype hundreds of invoices a week, and one was paid twice. Faster typing would not have stopped that. The clerk needs to know which invoices can be trusted, and why the others cannot.

So the AI only reads. It never decides. Plain, tested code checks the sums, the dates, the missing fields and the payment history, and a person makes the decision.

## Questions I asked (and the answers), and questions I'd still ask

I asked which formats the council receives: PDF, JPG, PNG or scans. _No answer yet at the time of writing._

The questions I would still ask, and what each answer would change, are in [Questions & Assumptions](docs/QUESTIONS_AND_ASSUMPTIONS.md). The most important one is how last month's invoice came to be paid twice.

## Assumptions I made

- Indian council: rupees, GST and day-first dates. The brief does not name a country.
- PDF, JPG and PNG, one invoice per file, up to 4 MB.
- One clerk's decision is enough, and this tool does not make payments.
- Payments made before this tool existed can be imported from a CSV file. Without that import, duplicates are only found among invoices uploaded here.
- Invoices approved here are paid in another system, from a CSV file.

## What I built and how to run it

1. The clerk uploads one or more invoices. Gemini returns the fields, line items, GST rates and its confidence in each field.
2. New invoices wait in a to-do list, with overdue and soonest due first.
3. Each invoice opens beside its original document, with a short checklist of what passed and what did not. Choosing a warning jumps to the field it is about.
4. The clerk corrects misread values, and the checks run again.
5. The clerk approves it, sends it for review, or rejects it with a reason. Every edit and decision goes into the invoice's history.
6. Approved invoices are exported for payment as a CSV file, once only. It lists the taxable amount, each GST type and percentage, the tax amount and the total.

An approval or rejection can be reopened with a reason. Deleting an invoice erases it for good, and "Delete history" erases everything.

Some checks run quietly and only speak up when something is wrong:

- **Same file again:** refused before the AI reads it, with a link to the first copy.
- **GSTIN check digit:** the last character is worked out from the other 14, which catches most misreadings.
- **GST rates:** each type and percentage (CGST, SGST, UTGST, IGST, cess) is read from the document and shown in the list and on the invoice, so CGST 9% and SGST 9% appear as GST 18%. Rate x taxable value must give the tax, the rows must add up to the tax total, and CGST must equal SGST. A difference of up to a rupee is allowed, because suppliers round differently.
- **Amount in words:** compared with the total when the invoice prints one.
- **Past payments:** imported payments are searched for duplicates, and searched again before an export.

### Setup

Needs Node 22.18 or later and a [Gemini API key](https://aistudio.google.com/apikey).

```bash
npm install
cp .env.example .env.local   # add GEMINI_API_KEY and DATABASE_URL
```

For the database, use either of these:

- **Local, no account:** run `npm run db:local` in a second terminal and copy the address it prints into `DATABASE_URL`.
- **Neon:** put its connection string in `DATABASE_URL`, then run `npm run db:setup`.

Then run `npm run dev` and open http://localhost:3000.

To deploy, import the repo into Vercel, add a Neon database, and set `GEMINI_API_KEY`. Each deployment updates the tables (`vercel-build` in `package.json`) and keeps your invoices. It only erases those already deleted in an earlier version, which used to hide them. Invoices approved in version 1 will be in the first payment export, because version 1 did not record what had been sent.

### What stops an approval

| Approval is blocked | The clerk must confirm |
|---|---|
| Missing vendor, number, date, lines or total | The AI was not highly confident about a field |
| Line, taxable amount or total sums do not match | A date such as 07/12/2026 could be read two ways |
| Date is invalid or in the future, or due date is before invoice date | Handwritten or amended values |
| Credit note, statement, or several invoices in one file | The clerk changed the vendor, number or total |
| **Duplicate:** same file, or same supplier and number, here or in past payments | Possible duplicate, or a currency other than INR |
| | The GSTIN is not valid |
| | The amount in words differs from the total |
| | The GST rows do not add up, or mix IGST with CGST or SGST |
| | Poor scan, or text aimed at AI systems |

Every approval also needs the clerk to confirm they compared the vendor, number and total with the document.

### Design choices

- **AI confidence can raise a flag but never clear one.** A model can be confidently wrong.
- **The server decides again on every save.** It ignores anything the browser says about whether an invoice is safe.
- **Duplicates survive reformatting.** `NOS-20418` and `NOS 20418` match, as do "Ltd" and "Limited". Approvals run one at a time, and the database also refuses a second approval.
- **Code does the adding, not the AI.** Many invoices print the GST percentage beside each item and no total tax. The AI copies each one, and code joins them and works out the total.
- **The invoice value is worked out, not just copied.** Items added up give the taxable amount, GST added up gives the tax amount, and both together (with any other charges) give the total invoice value. These sit beside the printed figures and never replace them, because a supplier's wrong total is something the clerk needs to see.
- **Both readings are kept.** The AI's original values stay next to the clerk's, so every change is visible.
- **A backup model.** When the main Gemini model is busy, slow or out of quota, a lighter one reads the invoice. The history shows which was used.
- **Deleting really deletes.** The invoice, its file and its history are erased, and the same file can be uploaded again as new. The cost is that the tool forgets a deleted payment, so the question before deleting says so. To keep an invoice out of payment but still on record, reject it instead.
- **Undoing goes back to review, never straight to approved.** The checks and the comparison have to be done again.
- **Export is a separate step that happens once.** Approving says the invoice is correct; exporting says it has gone to be paid. An exported invoice cannot be exported again or reopened. The same file can be downloaded again if it is lost, without any invoices deleted since.
- **One app and three tables.** Original files are stored in Postgres to avoid another service.

### Known limits

- A clear but misread invoice number can pass every check. That is why the clerk must compare it.
- The main model allowed 20 free requests a day when I tested it. After that the backup model does the reading, and it made more mistakes on the poor scan.
- Warnings about poor scans and planted instructions depend on the AI noticing them.
- No login, so the history shows what was done but not who did it. Visitors to the demo share one list. Any of them can open the others' uploads, delete one invoice or the whole history, or run the export.
- Once an invoice sent for payment is deleted, a second copy of it is no longer caught. Real use would need a rule on who may delete, and how long to keep records.
- "Export for payment" only makes a CSV file. If nobody pays from it, the tool does not know and nobody is told.
- Past payments are matched by vendor name or GSTIN, together with the invoice number. A vendor spelt differently, with no GSTIN in the file, may only raise a "possible duplicate" or be missed.
- A valid check digit means the GSTIN was probably read correctly. It does not prove that the GSTIN is registered or belongs to that supplier.
- The amount in words is only compared when it is printed in English and every word is recognised. Otherwise nothing is said.
- If a supplier restarts its invoice numbers each year, a repeated number is blocked as a duplicate. Wrongly stopping an invoice is safer than paying twice.
- Invoices with a discount on individual lines are blocked, because quantity x price will not match the amount.
- The checks load all invoices each time, and files sit in the database. Both are fine for a demo, not for years of records.
- Google may use free-tier content to improve its products. Real invoices would need a paid tier and a data protection review.
- GST rates are checked for arithmetic only. The tool does not know which rate a product should have, or whether the two states call for IGST or for CGST and SGST.
- Invoices saved before GST rates were added are read again, from their stored file, the next time someone opens the list or the invoice. That uses the AI limit once for each.
- No TIFF files, purchase order matching or bank detail checks.

## How I checked it works

- `npm test` covers each rule, rounding, CSV import and export, undoing an approval, deleting, exporting once, and moving version 1 data to version 2.
- `npm run verify` sends nine invoices through the running app and compares every field with an answer key. The key comes from the script that made the invoices, not from the AI. Start from an empty database: `npm run db:reset` deletes all invoices.
- Results and mistakes are in the [verification log](docs/VERIFICATION_LOG.md).

## How I used AI tools

- **In the product:** Gemini reads each invoice, and nothing else. A second model is tried only if the first is unavailable.
- **To build it:** Claude Code helped plan the work and wrote most of the code, tests, sample invoices and first drafts of these documents. I chose the scope, the stack and the priorities. _Add what you reviewed, changed or rejected._
- Transcripts: [`docs/ai-transcripts/`](docs/ai-transcripts).

## What I'd do next with more time

1. Login and roles, so the history names people, and large invoices can need a second approver.
2. Warn when a supplier's bank details change.
3. Match invoices to purchase orders.
4. Use the two states to check whether IGST, or CGST and SGST, should have been charged.
5. A page for each supplier, with past invoices and payments.

## Demo: _add link to a 3-5 minute video_
