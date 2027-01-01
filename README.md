# The Invoice That Almost Got Paid — Vikas Kumar

## The problem, in my words

The problem is not simply that accounts teams have to read hundreds of invoices. The real problem is that they have to trust the information in those invoices before allowing them to move towards payment.

When invoices arrive as PDFs or scanned documents, employees often have to manually enter supplier details, invoice numbers, dates, line items, GST amounts, and totals into their systems. This process is repetitive and creates opportunities for human error.

A small mistake can have a financial impact. An incorrect total, an overlooked duplicate, or an invalid invoice could potentially result in an incorrect payment.

I approached this problem by building an application that combines AI-based document extraction with rule-based financial validation.

The idea is straightforward:

1. Upload an invoice.
2. Extract its information using AI.
3. Verify the extracted information using application-level rules.
4. Highlight errors, inconsistencies, and possible duplicates.
5. Allow the user to correct the information and review the result.
6. Let the user make the final approval decision.
7. Export approved invoice information into a structured file that can be opened in Excel.

My main design decision was to keep AI responsible for reading the document, not deciding whether money should be paid. Financial checks should be deterministic wherever possible, and uncertain cases should be brought to human attention.

## Questions I asked (and the answers), and questions I'd still ask

While breaking down the problem, I considered the following questions and made decisions based on the requirements of the challenge.

**1. Should AI make the final invoice approval decision?**

**Answer:** No. AI is used for document reading and information extraction. The application performs the validation, and the user makes the final decision. This avoids relying on an AI-generated judgement for a financial decision.

**2. What happens if AI extracts an incorrect invoice number, date, or amount?**

**Answer:** The extracted information is presented for review. Users can correct individual fields, and the application runs the validation checks again after the changes.

**3. How can the application identify duplicate invoices?**

**Answer:** It checks supplier and invoice information against existing records. It also supports importing previously paid invoice records through CSV, allowing potential duplicates to be identified.

**4. How should the application handle incorrect calculations?**

**Answer:** Calculations should be performed using application logic rather than trusting the AI's interpretation of the final amount. The extracted line items, subtotal, taxes, and total are checked for inconsistencies.

**5. Should every successfully extracted invoice be considered safe to approve?**

**Answer:** No. Successful extraction does not mean an invoice is correct. Missing fields, calculation mismatches, invalid dates, uncertain extraction, and duplicate warnings must be considered separately.

**6. What should happen when an invoice contains unclear or conflicting information?**

**Answer:** It should be flagged for human review instead of silently accepting uncertain information.

**Questions I'd still ask:**

- Is there an existing purchase order against which each invoice should be verified?
- What are the organisation's actual approval policies and financial limits?
- Should supplier GSTIN and bank account details be verified against authorised external sources?
- How should credit notes and debit notes be connected to their original invoices?

## Assumptions I made

The challenge describes the business problem but does not specify every operational or technical requirement. I made the following assumptions to build a working solution within the available scope.

- The initial application focuses on Indian supplier invoices and GST-related information.
- Supported uploads are PDF, JPG, and PNG files.
- Each uploaded file contains one invoice, with a maximum file size of 4 MB.
- The system needs to extract supplier details, GSTIN, invoice number, invoice dates, due dates, line items, quantities, prices, taxes, and totals.
- A user should be able to review and correct extracted information before making a decision.
- Previously paid invoice records can be imported through CSV for duplicate checking.
- A duplicate warning should be treated as a reason for investigation, not automatic proof of fraud.
- The application should maintain a record of important review and correction actions.
- The application is a verification and decision-support tool, not a payment processing system.
- Credit note and debit note management are outside the current implementation scope and can be added in a future version.

## What I built and how to run it

I built an AI-powered invoice extraction and verification application using Next.js, TypeScript, Google Gemini API, and PostgreSQL.

The application takes an uploaded invoice, extracts its information, performs validation checks, and presents the results through a review workflow.

### What is implemented

**1. Document Upload and AI Extraction**

- Upload PDF and image-based invoices.
- Extract structured invoice information using Google Gemini.
- Identify supplier details, GSTIN, invoice number, invoice dates, and due dates.
- Extract line items, quantities, unit prices, taxes, and totals.
- Present extracted information in an organised interface.

**2. Validation and Error Detection**

- Identify missing mandatory fields.
- Check invoice arithmetic and total calculations.
- Validate invoice dates and important document information.
- Validate GSTIN format and check digit.
- Check GST components, including CGST, SGST, UTGST, IGST, and other applicable taxes.
- Identify inconsistencies between extracted values and calculated values.
- Flag uncertain extraction results and other conditions requiring human attention.

**3. Duplicate Detection**

- Check for repeated invoice uploads.
- Compare supplier and invoice number information against existing records.
- Support CSV import of previously paid invoice records.
- Identify potential duplicate payments before an invoice proceeds further.

**4. Manual Review and Correction**

- Allow users to inspect extracted invoice information.
- Correct individual fields manually.
- Run validation again after corrections.
- Preserve the original AI extraction alongside the corrected information.
- Display issues that require attention rather than hiding them.

**5. Approval and Document History**

- Support approval, rejection, and human review decisions.
- Maintain records of important document actions.
- Provide undo and reopening safeguards where permitted.
- Use soft deletion to retain document history.
- Apply additional safeguards to approved and exported invoices.

**6. Payment Records and Excel-Compatible Export**

- Import existing payment records through CSV for duplicate checking.
- Export approved invoice records into a structured CSV file that can be opened directly in Microsoft Excel.
- Generate the exported file with the required column headings and corresponding invoice information.
- Organise supplier details, GSTIN, invoice number, invoice dates, due dates, line items, taxable amounts, GST breakdown, and total invoice amount under their respective headings, where available in the export.
- Make the exported information easier to read, filter, sort, and use for further accounting work.
- Prevent the same approved invoices from being exported as new records repeatedly.
- Allow previously generated exports to be downloaded again when required.

**7. AI Reliability**

- Keep AI extraction separate from financial validation.
- Use deterministic application logic for calculations and checks.
- Flag low-confidence extraction results.
- Support a backup AI model when the primary model is unavailable or unsuitable.

### Technology stack

| Technology | Purpose |
|---|---|
| Next.js | Web application framework |
| TypeScript | Application development |
| Google Gemini API | Invoice information extraction |
| PostgreSQL | Database |
| Neon | Hosted PostgreSQL database |
| Vercel | Application deployment |

### Running the application locally

**Prerequisites**

- Node.js 22.18 or later
- npm
- Google Gemini API key
- PostgreSQL database connection

**1. Clone the repository**

```bash
git clone https://github.com/vikas1099/-invoice-check.git
cd -invoice-check
```

**2. Install dependencies**

```bash
npm install
```

**3. Configure environment variables**

Create a `.env.local` file using the provided `.env.example` file.

```env
GEMINI_API_KEY=your_gemini_api_key
DATABASE_URL=your_database_url
```

**4. Set up the database**

For the configured Neon database:

```bash
npm run db:setup
```

**5. Start the development server**

```bash
npm run dev
```

Open the application at:

`http://localhost:3000`

**Run the available checks**

```bash
npm test
npm run verify
```

## How I checked it works

I approached testing from the perspective of an accounts team rather than checking only whether the application opens and the AI returns information.

The important question was whether the application could identify problems that might otherwise go unnoticed during manual invoice processing.

I used sample invoices and automated tests to check the following areas:

**Document extraction**

- Whether supplier details and invoice numbers are extracted.
- Whether invoice dates and due dates are identified.
- Whether line items, taxes, and totals are extracted correctly.

**Financial validation**

- Whether line-item calculations match the expected amounts.
- Whether subtotal, GST, and final total calculations are consistent.
- Whether missing or invalid information is flagged.

**Duplicate detection**

- Whether repeated invoice records are identified.
- Whether imported payment records can be used for duplicate checking.

**Review workflow**

- Whether users can correct extracted information.
- Whether validation runs again after corrections.
- Whether approval, rejection, and review actions work correctly.

**Data handling and export**

- Whether CSV import works as expected.
- Whether approved invoice information is exported with the required column headings.
- Whether the exported file opens correctly in Excel.
- Whether invoice details appear under the appropriate headings.
- Whether previously exported invoices are protected against repeated new exports.
- Whether undo and document history safeguards work.

The project includes automated tests for validation rules, rounding, CSV operations, document workflows, and export behaviour.

The detailed verification results and test cases are documented separately:

`docs/VERIFICATION_LOG.md`

I have also included sample documents in the repository so the extraction and review workflow can be explored.

## How I used AI tools

I used AI tools as development assistance during the project, particularly for understanding the requirements, exploring implementation approaches, debugging, and improving the application.

**Google Gemini API** is integrated into the application itself. It reads uploaded invoice documents and extracts structured information that can be reviewed by the user.

I used AI assistance during development to help with:

- Breaking down the challenge into smaller implementation tasks.
- Exploring suitable application architecture and workflows.
- Understanding and resolving development issues.
- Improving document extraction and handling.
- Reviewing edge cases and testing approaches.

I did not treat AI-generated output as automatically correct. I reviewed the implementation and used application-level validation to check the extracted information.

The most important distinction in the design is that AI reads the invoice, but the application performs the checks and the user makes the final decision.

## What I'd do next with more time

The current version focuses on invoice extraction, validation, duplicate detection, and approval workflows. With more time, I would extend it in the following directions.

**1. Credit Note Management**

Introduce a separate workflow for credit notes. The system should extract credit note details, identify the original invoice, validate the adjustment amount, and track how the credit affects the outstanding payable balance.

**2. Debit Note Management**

Add support for debit notes, including document extraction, tax validation, original invoice matching, and tracking additional financial adjustments.

**3. Purchase Order Matching**

Compare invoice line items, quantities, and amounts against the corresponding purchase order to identify differences before approval.

**4. Supplier Verification**

Integrate authorised services to verify supplier information, GSTIN details, and other relevant business information.

**5. Multi-user Approval Workflow**

Introduce user roles, approval limits, access permissions, and multi-level approval processes.

My next priority would be to expand the system beyond standalone invoice verification into a connected financial document workflow, while maintaining the same principle: automate repetitive work, validate financial information carefully, and keep important decisions transparent and under human control.

## Demo: <link to your 3–5 minute video>

**Live Application:** https://invoice-check-navy.vercel.app

**GitHub Repository:** https://github.com/vikas1099/-invoice-check

**Sample Invoices:** https://github.com/vikas1099/-invoice-check/tree/main/public/samples

**Questions and Assumptions:** `docs/QUESTIONS_AND_ASSUMPTIONS.md`

**Verification Log:** `docs/VERIFICATION_LOG.md`
