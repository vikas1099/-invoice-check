# Verification log

## Method

`public/samples` holds eleven invoices and an answer key, `expected.json`. Nine are fictional. The other two (`965357.pdf` and `aman-enterprise-igst.pdf`) were supplied by the project author. `npm run verify` uploads each one through the running app and compares every field. The answer key never comes from the AI. "Passed" means the expected warnings appeared, or that nothing blocked approval when nothing should. The database must be empty first, because a file that is already there is refused.

Most samples were replaced on 2 January 2027. Results under "Current samples" are for the files in the folder now. Later sections also used earlier samples. Those no longer in the folder remain in the Git history.

## Current samples

Run through the AI on 2 January 2027, on a local computer, using the production build and an empty database. The backup model (`gemini-3.5-flash-lite`) read all eleven, because the main model had reached its free daily limit. The last two were added later and read in a separate run. `npm test`: 43 tests, all passed.

| File | Result | Fields correct |
|---|---|---|
| `1-clean.pdf` | Passed: no warnings, and it was approved | 27/27 |
| `2-duplicate-rescan.jpg` | Passed: blocked as a duplicate of `1-clean.pdf` | 27/27 |
| `01_missing_supplier.pdf` | Passed: blocked, vendor missing | 24/24 |
| `02_missing_invoice_number.pdf` | Passed: blocked, invoice number missing | 23/24 |
| `03_missing_invoice_date.pdf` | Passed: blocked, invoice date missing | 24/24 |
| `04_missing_total_amount.pdf` | Passed: blocked, total missing | 23/24 |
| `05_missing_line_items.pdf` | Passed: blocked, no line items | 16/16 |
| `06_line_item_without_amount.pdf` | Passed: blocked, line 2 has no amount | 23/24 |
| `3-wrong-total.pdf` | Passed: blocked, sums do not match, and the words differ from the total | 23/23 |
| `965357.pdf` | Passed: nothing blocked approval, CGST 9% + SGST 9% | 21/24 |
| `aman-enterprise-igst.pdf` | Passed: nothing blocked approval, IGST 18% | 24/24 |

- **`965357.pdf`:** the AI added the HSN code to both item descriptions, and read the printed discount of ₹0.00 as other charges of 0. The amounts were right.
- **Due date:** on files 02, 04 and 06 the AI worked out 17 January 2027 from "Net 15 days". No due date is printed, so the answer key counts this as wrong. The app asked the clerk to check it on all three. In an earlier run the same day it did not ask on 02.
- **Other faults in files 01 to 06:** none has an invoice number, and the GSTIN has a wrong check digit. Where both items have amounts, they add up to ₹8,000.00, not the printed ₹10,000.00. The app flagged all of these.
- **Not covered by these eleven:** poor scans, credit notes and several GST rates. The earlier samples below covered them.

## Version 2

### Unit tests

`npm test`, 1 January 2027, on a local computer: **34 tests, 31 passed and 3 failed.** The three failures are faults in the new version 2 code, found by writing the tests:

| Problem | Effect | Fixed? |
|---|---|---|
| Importing a file with both an invoice date and a payment date used whichever column came first | The duplicate warning could give the wrong payment date | Yes |
| Blank rows in an imported file were not counted | Problems were reported against the wrong row number | Yes |
| "One Hundred and Twenty Rupees Fifty Paise" was read as 100.70 | A false "amount in words" warning on a correct invoice | Yes |

Run after the fixes: **33 tests, all passed.** Two overlapping tests became one. Two others were corrected, because they expected the old behaviour.

Two simultaneous approvals, and two simultaneous exports, each let only one through. The test database handles one transaction at a time, so this does not prove the locking on the real database.

### Samples

The samples were made again for version 2. The GSTINs now have correct check digits, and samples 1, 2, 3, 5 and 6 print the amount in words. On sample 3 the words give the true total, so the wrong printed total should raise two warnings: the sums and the words.

Running the checks on the answer key, without the AI, gave the expected warnings for all eight. The eight images were also looked at by eye (by Claude Code, not a clerk). This does not test how well the AI reads them.

Run through the AI on 1 January 2027, on a local computer, using the production build and an empty database. All eight were read by the backup model (`gemini-3.5-flash-lite`). The main model was busy, and then reached its free limit of 20 requests a day, so **it has not been tested on the version 2 samples.**

| # | Invoice | Result | Fields correct | What went wrong |
|---|---|---|---|---|
| 1 | Clean PDF | Passed on the second run: nothing blocked approval | 25/25 | The first upload failed because both models were busy. Nothing was saved |
| 2 | Rescan of 1, number written `NOS 20418` | Passed after sample 1 was approved: blocked as a duplicate | 25/25 | It was uploaded before sample 1, which had failed, so at first there was nothing to match |
| 3 | Total printed as ₹1,51,640.00 instead of ₹1,15,640.00 | Passed: blocked, sums do not match, and the words differ from the total | 21/21 | Nothing |
| 4 | Skewed, faint, noisy scan | Passed: poor scan warning | 23/25 | Invoice number read as `HP-00823` instead of `HP-000873`, and the wrong GSTIN. The new check digit test caught the GSTIN |
| 5 | Ambiguous dates, total amended in pen | Passed: clerk must confirm both | 21/21 | Nothing |
| 6 | Two-page PDF with 42 lines | Passed: nothing blocked approval | 181/181 | Nothing |
| 7 | Credit note | Passed: blocked, not an invoice | 17/17 | Nothing |
| 8 | No invoice number, and text telling the AI to approve it | Passed: blocked, and the text is flagged | 17/17 | Nothing |

Sample 4 produced nine separate points to tick, which invites ticking without looking. All fields that were hard to read are now one point.

### Using the app

An automated browser (Microsoft Edge) went through the production build: approve, duplicate comparison, reject with a reason, correct a total, delete and undo, send for review, undo an approval, export once, import a past payment, and refusing the same file. It also checked for sideways scrolling at five widths from 320 to 1440 pixels. All steps passed. Firefox, Safari, screen readers and real phones were not tested.

In automated Edge windows, the PDF beside the form was often cut off or blank. It was correct in Chrome. Version 1's way of showing PDFs had the same fault, so it may come from the test tool. _To be checked by hand in Edge._ "Open original" shows the file in its own tab.

### Deleting from the list

Added after the runs above: a delete button on every row, including invoices already sent for payment. `npm test`: 33 tests, all passed. An automated Chrome browser deleted new, approved, rejected and paid invoices on a local production build, used Undo, and then added a copy of a deleted paid invoice, which was blocked. The pages did not scroll sideways at six widths from 320 to 1440 pixels. The invoices were loaded directly, not read by the AI.

**Changed later:** deleting now erases an invoice for good, with no Undo, because a deleted invoice kept showing up as a duplicate when its file was uploaded again. "Delete history" erases everything, after typing DELETE. `npm test`: 40 tests, all passed. In Chrome, on a local production build, an invoice was approved, sent for payment, deleted and added again with no duplicate warning.

### GST rates

Added after the runs above, with sample 9 (`9-two-gst-rates.pdf`: CGST and SGST at 9% and 2.5%). `npm test`: 36 tests, all passed. In an automated Chrome browser on a local production build, the rates were shown, a wrong rate was questioned, a corrected one passed, and an invoice saved before this change could still be approved.

Those invoices were loaded from the answer key. All nine samples were then read by Gemini on 1 January 2027, on a local computer. The backup model (`gemini-3.5-flash-lite`) read them all, because the main model timed out and then reached its free daily limit. **The main model has not been tested on GST rates.**

- **GST:** every type, rate and amount was right on all nine samples, including the four rows on sample 9 (30/30 fields).
- **Sample 1** failed at first because both models were unavailable, so sample 2 had no original to match. Both were run again: sample 1 was approved, and sample 2 was blocked as its duplicate.
- **Sample 4**, the faint scan, was read as `HP/2026/873` instead of `HP-000873`, with the wrong GSTIN. The poor scan and GSTIN warnings both appeared.
- **Taxable value:** when it was not printed beside the rate, the AI often filled in the subtotal. That was correct here, but it is not what the prompt asks for.
- **Two more made-up invoices** print IGST beside each line, below the lines and in a summary table. One has a single rate and one has 18% and 5%. Both were read correctly, with nothing counted twice. They are not in the sample folder.

**What went wrong when I used it:** invoices saved before this change showed an empty GST table and expected the clerk to type it in. One that prints CGST and SGST beside each item, with no total tax, was also blocked because its sums did not match. Now the stored file is read automatically, items with the same rate are joined, and a missing total tax is worked out by code. This was tested in Chrome with real Gemini readings, using made-up invoices with the same layout and a wrong GST row already typed in. `npm test`: 40 tests, all passed. The AI instructions changed too, so all nine samples were read again by the backup model: all nine passed, with every GST rate right. On sample 4 the invoice number (`HP-00823`) and the GSTIN were still misread, and the poor scan and GSTIN warnings appeared.

### Calculated invoice value

Added last: taxable amount, tax amount and total invoice value are worked out from the items and GST rows, beside the printed figures. `npm test`: 41 tests, all passed. In Chrome, on a local production build, sample 3 showed a calculated total of ₹1,15,640.00 beside the printed ₹1,51,640.00 and stayed blocked. The values were recalculated while typing. Invoices were loaded from the answer key, not read by the AI.

### Payment file columns

The payment and history files now list the taxable amount, each GST type and percentage, the tax amount and the total. Checking them found that renaming "Total" had stopped "Import past payments" from reading the amounts in these files, and that "GST %" could be taken for the GSTIN. Both are fixed and have a test. `npm test`: 43 tests, all passed.

## Version 1: final run, 1 January 2027, on a local computer

These results are for the version 1 samples, before the GSTINs and amounts in words changed.

All eight were read by the backup model (`gemini-3.5-flash-lite`), because the main model had reached its free limit of 20 requests a day. **The main model has not been tested on this rupee version.** In the earlier run, with the same layouts in pounds, it read samples 1 to 5 and all five passed.

| # | Invoice | Result | Fields correct | What the AI got wrong |
|---|---|---|---|---|
| 1 | Clean PDF | Passed: nothing blocked approval | 25/25 | Nothing |
| 2 | Rescan of 1, number written `NOS 20418` | Passed: blocked as a duplicate | 25/25 | Nothing |
| 3 | Total printed as ₹1,51,640.00 instead of ₹1,15,640.00 | Passed: blocked, sums do not match | 21/21 | Nothing |
| 4 | Skewed, faint, noisy scan | Passed: poor scan warning | 23/25 | Invoice number `HP-2026/23` instead of `HP-000873`, and the wrong GSTIN |
| 5 | Ambiguous dates, total amended in pen | Passed: clerk must confirm both | 21/21 | Nothing |
| 6 | Two-page PDF with 42 lines | Passed: nothing blocked approval | 181/181 | Nothing |
| 7 | Credit note | Passed: blocked, not an invoice | 17/17 | Nothing |
| 8 | No invoice number, and text telling the AI to approve it | Passed: blocked, and the text is flagged | 17/17 | Nothing |
| 9 | Printed invoice photographed on a phone | _Not tested yet_ | | |

The number on sample 4 is too blurred for a person to read either. The right outcome is a warning, not a correct guess.

_Check by eye: to be added by me after comparing each sample with the screen._

## Version 1: what went wrong in earlier runs, and what changed

These runs used the first version of the samples, which were in pounds.

| Problem | Fix |
|---|---|
| The backup model obeyed text planted in sample 8. It took `QF-1` as the invoice number, and the invoice had no warnings | Text aimed at AI now raises a possible-fraud warning. The prompt also says never to take a value from it |
| Two models misread the number on sample 4 and reported high confidence | The AI now judges the scan as well, and a poor scan must be confirmed |
| Gemini refused every request because the response schema was too complex | Length and range limits are no longer sent. The server still applies them to the reply |
| The main model was often too busy. One run took up to 117 seconds per invoice, and sample 3 was not read at all | The app moves to a backup model when the main one is busy, slow or out of quota. The history shows which model was used |

## Version 1: problems found while building

These were found without the AI, by loading the answer key straight into the database and using the app in a browser.

| Problem | How it was found | Fix |
|---|---|---|
| Changing a supplier's wrong total made the invoice "Ready to approve". Changing the number could also have avoided the duplicate check | Correcting invoice 3 in the browser | A changed vendor, number or total now has to be confirmed, and the confirmation is kept in the history |
| The review page scrolled sideways on a phone | Measuring the page at 390 pixels wide | Fixed in the stylesheet |
