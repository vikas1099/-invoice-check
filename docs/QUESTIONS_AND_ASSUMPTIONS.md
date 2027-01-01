# Questions & Assumptions

One question has been sent through the challenge page: which formats are received (PDF, JPG, PNG or scans). _No answer yet._

| Question for the council | Why it matters | What I assumed instead |
|---|---|---|
| How was last month's invoice paid twice: the same file, a rescan, or a reissued number? | It decides which duplicate check matters most | Any of them, so the tool checks the file, the supplier and number, and the supplier and amount |
| Who may approve, and does a large amount need a second person? | It decides whether sign-in and roles are needed | One clerk's decision is enough |
| Which payment system is used, and can it export past invoices? | Duplicates paid before this tool existed are invisible to it | History starts empty, and approved data leaves as a CSV file |
| Must invoices match a purchase order? | An invoice can be correct and still not have been ordered | Not checked |
| May invoices be sent to an external AI service, and where must data be kept? | It could rule out this AI provider or hosting | Made-up invoices only until this is agreed |
| Which currencies, date formats and tax rules apply? | 07/12/2026 means two different days | Rupees, GST and day-first dates, because the brief does not name a country. Ambiguous dates must be confirmed. Tax must add up, but the rate is not checked |
| Do suppliers restart invoice numbers each financial year? | Invoice "1" from the same supplier could then be genuine twice | A repeated number is blocked as a duplicate |
| How are changes to supplier bank details verified? | Changed bank details are a common kind of invoice fraud | Not checked, and listed as a next step |
| Which formats arrive, and how large are the scans? | It sets the upload limits | PDF, JPG and PNG up to 4 MB |
