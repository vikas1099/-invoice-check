# Submission form text

**Repo link:** https://github.com/vikas1099/-invoice-check
**Demo video link:** _add_
**Other link (live app):** https://invoice-check-navy.vercel.app

**Summary**

I built a web tool that helps a council clerk decide whether an invoice is safe to approve. The clerk uploads PDFs or scans, and AI reads the vendor, invoice number, dates, line items and totals. These appear beside the original document.

The AI only reads. Ordinary, tested code checks the sums, dates, missing fields, GSTIN, GST rates, amount in words and duplicates, then shows what passed and what needs a human look. The clerk can correct a misread value, then approve, send for review, or reject with a reason. Every change is recorded.

Version 2 adds the steps around that decision. New invoices wait in a list, most urgent first. Past payments can be imported, so older duplicates are found too. Approved invoices are exported for payment once only. Approvals can be undone until then. Any invoice, or the whole history, can be erased for good.

Please look at:
1. Duplicates: approve `public/samples/1-clean.pdf`, then upload `public/samples/2-duplicate-rescan.jpg`. It is a different file with the number written differently, and approval is refused. The other samples have details missing or a wrong total, and are refused too. The exact same file is refused a second time, so if someone has already uploaded these samples, open their copies from the list.
2. `lib/checks.ts`, which holds every rule in one file.
3. The verification log, including what went wrong.

The main limits: there is no login, so any visitor can delete invoices or run the export. A deleted invoice is forgotten, so a second copy of it is no longer caught. The export only makes a CSV file, so the tool does not know whether anyone paid. Duplicates are only found among invoices uploaded here and past payments that were imported. Please use made-up invoices only.

**Assumptions you made**

Indian council, rupees, GST and day-first dates; PDF, JPG and PNG with one invoice per file; one clerk's decision is enough; past payments can be exported from the current system as CSV, and approved invoices are paid outside this tool. The questions behind these are in `docs/QUESTIONS_AND_ASSUMPTIONS.md`.

**How you used AI tools**

Gemini reads the invoices inside the product. Claude Code helped me plan and wrote most of the code, tests and first drafts of the documents. _Add what you reviewed, changed or rejected._ Transcripts are in `docs/ai-transcripts/`.

**Hours spent:** _add your real figure_
