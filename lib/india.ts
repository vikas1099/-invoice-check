const DIGITS = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ";

/** The last character of a GSTIN is worked out from the other 14, so most misreadings can be caught without AI. */
export function gstinCheckDigit(first14: string) {
  let sum = 0;
  for (let i = 0; i < 14; i++) {
    const product = DIGITS.indexOf(first14[i]) * (i % 2 === 0 ? 1 : 2);
    sum += Math.floor(product / 36) + (product % 36);
  }
  return DIGITS[(36 - (sum % 36)) % 36];
}

/** Returns a message for the clerk, or null when the number is valid or absent. */
export function gstinProblem(value: string | null): string | null {
  const gstin = (value ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "").replace(/^[A-Z]+/, ""); // drops a "GSTIN:" label
  if (!value?.trim()) return null;
  if (!/^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(gstin)) return `${value} is not in the format of a GSTIN. Check it against the document.`;
  if (gstinCheckDigit(gstin) !== gstin[14]) return `${value} is not a valid GSTIN: its check digit is wrong, so a character was probably misread or mistyped.`;
  return null;
}

const SMALL = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve", "thirteen",
  "fourteen", "fifteen", "sixteen", "seventeen", "eighteen", "nineteen"];
const TENS = ["", "", "twenty", "thirty", "forty", "fifty", "sixty", "seventy", "eighty", "ninety"];
const SCALES: Record<string, number> = { thousand: 1e3, lakh: 1e5, lakhs: 1e5, lac: 1e5, lacs: 1e5, million: 1e6, crore: 1e7, crores: 1e7 };
const IGNORED = new Set(["and", "only", "inr", "rs", "rupee", "rupees", "indian", "total", "amount"]);

/** Strict on purpose: words that do not form one normal number give null, because no check is better than a false warning. */
function wordsToNumber(words: string[]): number | null {
  let total = 0;
  let group = 0;
  let lastScale = Infinity;
  let seen = false;
  for (const word of words) {
    if (IGNORED.has(word)) continue;
    const small = SMALL.indexOf(word);
    const ten = TENS.indexOf(word === "fourty" ? "forty" : word);
    const rest = group % 100;
    if (small > 0 && small < 10 && rest % 10 === 0 && rest !== 10) group += small;
    else if (small >= 10 && rest === 0) group += small;
    else if (ten > 0 && rest === 0) group += ten * 10;
    else if (word === "zero" && !seen) group = 0;
    else if (word === "hundred" && group < 100) group = (group || 1) * 100;
    else if (SCALES[word] < lastScale) {
      lastScale = SCALES[word];
      total += (group || 1) * lastScale;
      group = 0;
    } else return null;
    seen = true;
  }
  return seen ? total + group : null;
}

const isRupee = (word: string) => /^(rupees?|rs|inr)$/.test(word);

/** "INR Three Lakh Eighteen Thousand Six Hundred Only" becomes 318600. Returns null when it cannot be read with certainty. */
export function amountFromWords(text: string | null | undefined): number | null {
  const words = (text ?? "").toLowerCase().match(/[a-z]+/g);
  if (!words || /\d/.test(text!)) return null;
  const paiseAt = words.findIndex((word) => word === "paise" || word === "paisa");
  if (paiseAt === -1) return wordsToNumber(words);

  const before = words.slice(0, paiseAt);
  const after = wordsToNumber(words.slice(paiseAt + 1));
  // "Rupees Ten and Paise Fifty", "Ten Rupees and Fifty Paise", or "Rupees Ten and Fifty Paise".
  const split = after !== null ? paiseAt : before.findLastIndex(isRupee) > 0 ? before.findLastIndex(isRupee) : before.lastIndexOf("and");
  if (split === -1) return null;
  const rupees = wordsToNumber(before.slice(0, split));
  const paise = after ?? wordsToNumber(before.slice(split + 1));
  return rupees === null || paise === null || paise > 99 ? null : rupees + paise / 100;
}
