# The Invoice That Almost Got Paid: Vikas

A web tool that reads a supplier invoice with AI, checks it with ordinary code, and tells the clerk whether it is ready to approve or needs a human look.

**Live demo:** https://invoice-check-navy.vercel.app | **Use made-up invoices only.** Files to try are in [`samples/`](samples).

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
- Payment history starts empty. Duplicates are only found among invoices uploaded here.

## What I built and how to run it

1. The clerk uploads an invoice. Gemini returns the fields, line items and its confidence in each field.
2. The server runs the checks and shows the result beside the original document.
3. The clerk corrects misread values, and the checks run again.
4. The clerk approves it or sends it for review. Every edit and decision goes into the invoice's history.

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

To deploy, import the repo into Vercel, add a Neon database, and set `GEMINI_API_KEY`. Each deployment creates any missing tables (`vercel-build` in `package.json`) and never deletes data.

### What stops an approval

| Approval is blocked | The clerk must confirm |
|---|---|
| Missing vendor, number, date, lines or total | The AI was not highly confident about a field |
| Line, subtotal or total sums do not match | A date such as 07/12/2026 could be read two ways |
| Date is invalid or in the future, or due date is before invoice date | Handwritten or amended values |
| Credit note, statement, or several invoices in one file | The clerk changed the vendor, number or total |
| **Duplicate:** same file, or same supplier and number | Possible duplicate, or a currency other than INR |
| | Poor scan, or text aimed at AI systems |

Every approval also needs the clerk to confirm they compared the vendor, number and total with the document.

### Design choices

- **AI confidence can raise a flag but never clear one.** A model can be confidently wrong.
- **The server decides again on every save.** It ignores anything the browser says about whether an invoice is safe.
- **Duplicates survive reformatting.** `NOS-20418` and `NOS 20418` match, as do "Ltd" and "Limited". Approvals run one at a time, and the database also refuses a second approval.
- **Both readings are kept.** The AI's original values stay next to the clerk's, so every change is visible.
- **A backup model.** When the main Gemini model is busy, slow or out of quota, a lighter one reads the invoice. The history shows which was used.
- **One app and two tables.** Original files are stored in Postgres to avoid another service.

### Known limits

- A clear but misread invoice number can pass every check. That is why the clerk must compare it.
- The main model allowed 20 free requests a day when I tested it. After that the backup model does the reading, and it made more mistakes on the poor scan.
- Warnings about poor scans and planted instructions depend on the AI noticing them.
- No login, so the history shows what was done but not who did it. Visitors to the demo share one history and can open each other's uploads.
- If a supplier restarts its invoice numbers each year, a repeated number is blocked as a duplicate. Wrongly stopping an invoice is safer than paying twice.
- Invoices with a discount on individual lines are blocked, because quantity x price will not match the amount.
- The checks load all invoices each time, and files sit in the database. Both are fine for a demo, not for years of records.
- Google may use free-tier content to improve its products. Real invoices would need a paid tier and a data protection review.
- No TIFF files, purchase order matching or bank detail checks.

## How I checked it works

- `npm test` covers each rule, rounding, the audit history, and two clerks approving the same invoice at the same moment.
- `npm run verify` sends eight invoices through the running app and compares every field with an answer key. The key comes from the script that made the invoices, not from the AI. Start from an empty database: `npm run db:reset` deletes all invoices.
- Results and mistakes are in the [verification log](docs/VERIFICATION_LOG.md).

## How I used AI tools

- **In the product:** Gemini reads each invoice, and nothing else. A second model is tried only if the first is unavailable.
- **To build it:** Claude Code helped plan the work and wrote most of the code, tests, sample invoices and first drafts of these documents. I chose the scope, the stack and the priorities. _Add what you reviewed, changed or rejected._
- Transcripts: [`docs/ai-transcripts/`](docs/ai-transcripts).

## What I'd do next with more time

1. Load past payments, so duplicates are caught from the first day.
2. Add sign-in, so the history names people and large invoices can need a second approver.
3. Warn when a supplier's bank details change.
4. Match invoices to purchase orders.

## Demo: _add link to a 3-5 minute video_
