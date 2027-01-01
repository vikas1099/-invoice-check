import assert from "node:assert/strict";
import { test } from "node:test";
import { amountFromWords, gstinCheckDigit, gstinProblem } from "./india.ts";

const gstin = "36AAAAA0001A1Z" + gstinCheckDigit("36AAAAA0001A1Z"); // made up

test("GSTIN check digit", () => {
  assert.equal(gstinCheckDigit("27AAPFU0939F1Z"), "V"); // the example used in published descriptions of the format
  for (const fine of [gstin, gstin.toLowerCase(), `GSTIN: ${gstin}`, `GSTIN/UIN ${gstin}`, null, "", " "]) assert.equal(gstinProblem(fine), null, String(fine));
  for (const misread of [gstin.replace("0001", "0007"), gstin.replace("36", "38"), gstin.replace("AAAAA", "AAAAB")])
    assert.match(gstinProblem(misread)!, /check digit is wrong/, misread);
  for (const malformed of ["12345", gstin.slice(0, 14), `${gstin}9`, gstin.replace("0001", "OOO1")])
    assert.match(gstinProblem(malformed)!, /not in the format/, malformed);
});

test("amount in words", () => {
  const cases: [string, number][] = [
    ["INR Three Lakh Eighteen Thousand Six Hundred Only", 318600],
    ["Rupees One Crore Two Lakhs Three Thousand Four Hundred and Five Only", 10203405],
    ["Twenty-Five Lac Rupees", 2500000],
    ["INR Sixty Thousand Five Hundred Thirty and Forty Six Paise Only", 60530.46],
    ["Ten Rupees and Fifty Paise Only", 10.5],
    ["Ten Rupees Fifty Paise", 10.5],
    ["Rupees One Hundred and Twenty Rupees Fifty Paise Only", 120.5],
    ["Rupees Five Hundred and Thirty Paise Forty Six Only", 530.46],
    ["Rupees Five Hundred and Thirty and Paise Forty Six Only", 530.46],
  ];
  for (const [words, amount] of cases) assert.equal(amountFromWords(words), amount, words);
  for (const unreadable of [null, undefined, "", "INR Only", "INR 500 Only", "Three Lakh Eightcen Thousand", "तीन लाख रुपये", "One Two Zero Only", "Rupees One Hundred and Twenty Fifty Paise"])
    assert.equal(amountFromWords(unreadable), null, String(unreadable));
});
