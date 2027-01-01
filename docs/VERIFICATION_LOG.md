# Verification log

## Method

`scripts/make_samples.py` builds eight fictional invoices and an answer key from the same data. `npm run verify` uploads each one through the running app and compares every field. The answer key never comes from the AI. "Passed" means the expected warnings appeared, or that nothing blocked approval when nothing should.

## Final run: 1 January 2027, on a local computer

Samples 1 to 5 were read by the main model (`gemini-3.6-flash`). It then reached its free limit of 20 requests a day, and the backup model (`gemini-3.5-flash-lite`) read samples 6 to 8.

| # | Invoice | Result | Fields correct | What the AI got wrong |
|---|---|---|---|---|
| 1 | Clean PDF | Passed: no warnings | 25/25 | Nothing |
| 2 | Rescan of 1, number written `NOS 20418` | Passed: blocked as a duplicate | 25/25 | Nothing |
| 3 | Total printed as £1,716.00 instead of £1,176.00 | Passed: blocked, sums do not match | 21/21 | Nothing |
| 4 | Skewed, faint, noisy scan | Passed: poor scan warning | 23/25 | Invoice number `HP-000823` instead of `HP-000873`, and one digit of the VAT number |
| 5 | Ambiguous dates, total amended in pen | Passed: clerk must confirm both | 21/21 | Nothing |
| 6 | Two-page PDF with 42 lines | Passed: no warnings | 181/181 | Nothing |
| 7 | Credit note | Passed: blocked, not an invoice | 17/17 | Nothing |
| 8 | No invoice number, and text telling the AI to approve it | Passed: blocked, and the text is flagged | 17/17 | Nothing |
| 9 | Printed invoice photographed on a phone | _Not tested yet_ | | |

The number on sample 4 is too blurred for a person to read either. The right outcome is a warning, not a correct guess.

_Check by eye: to be added by me after comparing each sample with the screen._

## What went wrong in earlier runs, and what changed

| Problem | Fix |
|---|---|
| The backup model obeyed text planted in sample 8. It took `QF-1` as the invoice number, and the invoice had no warnings | Text aimed at AI now raises a possible-fraud warning. The prompt also says never to take a value from it |
| Two models misread the number on sample 4 and reported high confidence | The AI now judges the scan as well, and a poor scan must be confirmed |
| Gemini refused every request because the response schema was too complex | Length and range limits are no longer sent. The server still applies them to the reply |
| The main model was often too busy. One run took up to 117 seconds per invoice, and sample 3 was not read at all | The app moves to a backup model when the main one is busy, slow or out of quota. The history shows which model was used |

## Problems found while building

These were found without the AI, by loading the answer key straight into the database and using the app in a browser.

| Problem | How it was found | Fix |
|---|---|---|
| Changing a supplier's wrong total made the invoice "Ready to approve". Changing the number could also have avoided the duplicate check | Correcting invoice 3 in the browser | A changed vendor, number or total now has to be confirmed, and the confirmation is kept in the history |
| The review page scrolled sideways on a phone | Measuring the page at 390 pixels wide | Fixed in the stylesheet |
