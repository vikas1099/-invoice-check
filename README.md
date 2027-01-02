# The Invoice That Almost Got Paid: Vikas Kumar

## The problem, in my words

A city council receives hundreds of supplier invoices every week. Employees manually enter invoice information into the payment system, which creates opportunities for data-entry mistakes and accidental duplicate payments.

The goal is to build an AI-powered invoice processing application that extracts important invoice information, validates the extracted data, identifies potential issues and helps the accounts team make safer approval decisions.

My main design principle is that **AI extracts the information, application logic validates it, and humans make the final approval decision.**

## Questions I asked (and the answers), and questions I'd still ask

I raised the following questions to clarify the council's existing workflow and requirements. As no responses were provided, I proceeded with reasonable assumptions while developing the application.

1. Which invoice formats do you receive PDF, JPG, PNG or scanned documents?

2. How many invoices does the team process every day?
   
3. What financial validation rules should an invoice pass before it can move forward for approval?

4. When AI extracts unclear or conflicting information from an invoice, who should be responsible for verifying and correcting it?

5. Does the council have different approval levels or financial limits depending on the invoice amount, supplier or department?

6. How are credit notes and debit notes currently linked to their original invoices, and how should these adjustments affect the payable amount?

## Assumptions I made

Since detailed business rules and answers were not provided, I made the following assumptions:

- The application should support PDF and common image formats for invoice uploads.
- Each uploaded file represents one invoice.
- The system should extract supplier details, GSTIN, invoice number, invoice dates, line items, taxes and totals.
- Indian GST invoice formats such as the GST types and there percentages for each invoices should be considered.
- Mandatory fields and financial calculations should be checked using application-side validation.
- Previously available invoice and payment records should be considered when identifying potential duplicates.
- Duplicate detection should generate a warning rather than automatically treating an invoice as fraudulent.
- Unclear, missing or conflicting information should be sent for human review.
- Users should be able to correct extracted information before making an approval decision.
- Important invoice actions should be recorded.
- The application should support invoice review and approval workflows, not directly process payments.
- Credit note and debit note management are outside the current implementation scope.

## What I built and how to run it

I developed an AI-powered invoice processing application to reduce manual invoice entry and help identify potential payment errors.

### Key features

**1. Invoice Upload and AI Extraction**

- Upload invoice documents for processing.
- Use Google Gemini to extract relevant invoice information.
- Extract supplier details, GSTIN, invoice number, dates, line items, taxes and totals.

**2. Invoice Validation**

- Check mandatory invoice fields.
- Validate invoice details and date information.
- Check calculations involving line items, taxes and invoice totals.
- Identify missing or potentially incorrect information.
- Support GST-related validation checks.

**3. Duplicate Detection**

- Identify potential duplicate invoices using invoice details.
- Compare invoice records against previously available records.
- Help identify invoices that may have already been submitted or paid.

**4. Manual Review and Correction**

- Allow users to review extracted invoice information.
- Correct incorrect or incomplete information.
- Recheck invoice details after corrections.
- Keep human review part of the decision-making process.

**5. Invoice Approval Workflow**

- Support invoice review and approval-related actions.
- Provide options to approve, reject or send invoices for further review.
- Maintain invoice status and relevant activity history.

**6. Payment Records and Export**

- Maintain invoice and payment-related records.
- Export invoice data into an Excel-compatible CSV file.
- Include all available invoice details in the export, such as supplier information, GSTIN, invoice number, dates, line items, quantities, amounts, tax breakdowns and invoice totals.
- Ensure all invoice items and their corresponding details are visible in the exported file for easy review and record-keeping.

**7. AI Reliability**

- Use AI for information extraction rather than financial approval decisions.
- Apply application-side validation to check extracted information.
- Keep uncertain or problematic invoices available for human review.

### Technology Stack

| Technology | Purpose |
|---|---|
| Next.js | Frontend and application framework |
| TypeScript | Application development |
| Google Gemini API | AI-powered invoice extraction |
| PostgreSQL | Database |
| Neon | Hosted PostgreSQL database |
| Vercel | Application deployment and hosting |

### How to run locally

**Prerequisites**

- Node.js 22.18 or later
- npm
- Google Gemini API key
- Neon PostgreSQL database URL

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

Create a `.env.local` file using `.env.example` as a reference.

```env
GEMINI_API_KEY=your_gemini_api_key
DATABASE_URL=your_neon_database_url
```

**4. Set up the database**

```bash
npm run db:setup
```

**5. Start the development server**

```bash
npm run dev
```

Open `http://localhost:3000` in your browser.

**6. Run tests and verification**

```bash
npm test
npm run verify
```

## How I checked it works

I tested the application using different invoice scenarios to evaluate its extraction, validation and duplicate detection behaviour.

The testing scenarios include:

- Normal invoices with clearly visible information.
- Low-quality or blurry invoice scans.
- Invoices with missing mandatory information.
- Invoices with incorrect calculations.
- Previously submitted invoices to check duplicate detection.

I compared extracted information against the original invoice and checked whether the application identified missing or inconsistent details.

I maintained a separate verification log containing the test scenarios, expected results, actual results, observed errors and manual verification details.

**Detailed testing evidence:** [VERIFICATION_LOG.md](./VERIFICATION_LOG.md)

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

1. **Credit Note Management:** Link credit notes to original invoices and calculate their impact on payable amounts.

2. **Debit Note Management:** Track debit notes and reflect adjustments in invoice records.

3. **Purchase Order Matching:** Compare invoice details with purchase orders to identify differences before approval.

4. **Supplier Verification:** Add stronger supplier verification and validation against trusted records.

5. **Multi-user Approval Workflow:** Introduce role-based access, approval limits and multi-level authorisation for larger organisations.

## Demo: <link to a 3–5 minute video>

**Live Application:** https://invoice-check-navy.vercel.app

**GitHub Repository:** https://github.com/vikas1099/-invoice-check

**Video Demonstration:** https://drive.google.com/file/d/1nMf7TPcdLxceNZxOwoe42LjstvA27SDN/view?usp=drivesdk
