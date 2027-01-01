# Submission form text

**Repo link:** https://github.com/vikas1099/-invoice-check
**Demo video link:** _add_
**Other link (live app):** https://invoice-check-navy.vercel.app

**Summary**

I built a web tool that helps a council clerk decide whether an invoice is safe to approve. The clerk uploads a PDF or scan, and AI reads the vendor, invoice number, dates, line items and totals. These appear beside the original document.

The AI only reads. Ordinary, tested code checks the sums, dates, missing fields and duplicates, then shows either "Ready to approve" or "Needs a human look" with the reasons. The clerk can correct a misread value, approve the invoice or send it for review, and every change is recorded.

Please look at:
1. Duplicates: approve `samples/1-clean.pdf`, then upload `samples/2-duplicate-rescan.jpg`. It is a different file with the number written differently, and approval is refused. If someone has already approved sample 1, it will show as a duplicate too.
2. `lib/checks.ts`, which holds every rule in one file.
3. The verification log, including what went wrong.

The main limits are that there is no login, and duplicates are only found among invoices uploaded to this tool. Please use made-up invoices only.

**Assumptions you made**

Indian council, rupees, GST and day-first dates; PDF, JPG and PNG with one invoice per file; one clerk's decision is enough; payment history starts empty. The questions behind these are in `docs/QUESTIONS_AND_ASSUMPTIONS.md`.

**How you used AI tools**

Gemini reads the invoices inside the product. Claude Code helped me plan and wrote most of the code, tests and first drafts of the documents. _Add what you reviewed, changed or rejected._ Transcripts are in `docs/ai-transcripts/`.

**Hours spent:** _add your real figure_
