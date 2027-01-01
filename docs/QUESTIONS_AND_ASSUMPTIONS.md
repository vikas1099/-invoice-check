# Questions & Assumptions

One question has been sent through the challenge page: which formats are received (PDF, JPG, PNG or scans). _No answer yet._

| Question for the council | Why it matters | What I assumed instead |
|---|---|---|
| How was last month's invoice paid twice: the same file, a rescan, or a reissued number? | It decides which duplicate check matters most | Any of them, so the tool checks the file, the supplier and number, and the supplier and amount |
| Who may approve, and does a large amount need a second person? | It decides whether sign-in and roles are needed | One clerk's decision is enough |
| Which payment system is used, and can it export past payments? | Payments made before this tool existed are invisible until they are imported | It can save a CSV file with at least the vendor and invoice number |
| How do approved invoices reach the payment system, and who confirms they were paid? | The tool only knows that a file was made, not that anyone paid from it | A clerk takes the exported CSV file to the payment system. Each invoice is exported once |
| Who may undo an approval, or delete an invoice, and how long must records be kept? | It decides the roles, and whether deleted files should ever be removed for good | Any clerk. An approval can be undone until the invoice is exported. Deleting erases the invoice for good, and the tool then forgets it was paid |
| Must invoices match a purchase order? | An invoice can be correct and still not have been ordered | Not checked |
| May invoices be sent to an external AI service, and where must data be kept? | It could rule out this AI provider or hosting | Made-up invoices only until this is agreed |
| Which currencies, date formats and tax rules apply? | 07/12/2026 means two different days | Rupees, GST and day-first dates, because the brief does not name a country. Ambiguous dates must be confirmed. GST rates and amounts must add up, but the tool does not check whether the right rate, or the right choice of IGST or CGST and SGST, was used |
| Do suppliers restart invoice numbers each financial year? | Invoice "1" from the same supplier could then be genuine twice | A repeated number is blocked as a duplicate |
| How are changes to supplier bank details verified? | Changed bank details are a common kind of invoice fraud | Not checked, and listed as a next step |
| Is a GSTIN always expected, and may it be looked up on the GST portal? | A check digit finds misreadings, but cannot show that a supplier is registered | Suppliers without a GSTIN are allowed. If one is printed, its format and check digit are checked |
| Which formats arrive, and how large are the scans? | It sets the upload limits | PDF, JPG and PNG up to 4 MB |
