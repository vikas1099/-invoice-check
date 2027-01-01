// Sends every sample through the running app and compares the result with the answer key.
// Start from an empty database (npm run db:reset): a file that is already there is refused, not read again.
// Usage: npm run verify [-- http://localhost:3000]
// The Gemini free tier allows 5 requests a minute, so uploads start 13 seconds apart. With a paid key, set GAP_SECONDS=0.
import { readFileSync, writeFileSync } from "node:fs";
import type { CheckedInvoice } from "../lib/db.ts";
import type { Fields } from "../lib/schema.ts";

const gap = Number(process.env.GAP_SECONDS ?? 13) * 1000;
const base = process.argv[2] ?? "http://localhost:3000";
const samples: { file: string; flags: string[]; fields: Fields }[] = JSON.parse(readFileSync("public/samples/expected.json", "utf8"));

async function call(path: string, init?: RequestInit) {
  const response = await fetch(base + path, init);
  const body = await response.json();
  if (response.status === 409 && body.id) throw new Error(`${body.error} The database must be empty: run npm run db:reset, which deletes all invoices.`);
  if (!response.ok) throw new Error(`${response.status}: ${body.error}`);
  return body;
}
async function upload(file: string): Promise<CheckedInvoice> {
  const form = new FormData();
  form.set("file", new File([readFileSync(`public/samples/${file}`)], file));
  const { id } = await call("/api/invoices", { method: "POST", body: form });
  return call(`/api/invoices/${id}`);
}

const clean = (value: unknown) => (typeof value === "string" ? value.toLowerCase().replace(/\s+/g, " ").trim() : (value ?? null));
function compare(expected: Fields, actual: Fields) {
  const wrong: string[] = [];
  let checked = 0;
  const check = (name: string, want: unknown, got: unknown) => {
    checked++;
    if (clean(want) !== clean(got)) wrong.push(`${name}: expected ${JSON.stringify(want)}, got ${JSON.stringify(got)}`);
  };
  for (const key of Object.keys(expected) as (keyof Fields)[]) if (key !== "line_items" && key !== "tax_lines") check(key, expected[key], actual[key]);
  check("line count", expected.line_items.length, actual.line_items.length);
  expected.line_items.forEach((line, i) => {
    for (const key of Object.keys(line) as (keyof typeof line)[]) check(`line ${i + 1} ${key}`, line[key], actual.line_items[i]?.[key]);
  });
  // Rows may come in any order, so they are matched by type and rate.
  check("GST row count", expected.tax_lines.length, actual.tax_lines.length);
  for (const want of expected.tax_lines) {
    const got = actual.tax_lines.find((t) => t.type === want.type && t.rate === want.rate);
    check(`${want.type} ${want.rate}%`, want.amount, got?.amount);
    if (want.taxable_value !== null) check(`${want.type} ${want.rate}% taxable value`, want.taxable_value, got?.taxable_value);
  }
  return { wrong, checked };
}

async function run({ file, flags: wanted, fields }: (typeof samples)[number]) {
  const started = Date.now();
  try {
    const invoice = await upload(file);
    const codes = invoice.flags.map((f) => f.code);
    const { wrong, checked } = compare(fields, invoice.fields);
    const missing = wanted.filter((w) => !codes.some((c) => c.startsWith(w)));
    return {
      invoice,
      line: { file, verdictOk: missing.length === 0 && (wanted.length > 0 || invoice.flags.every((f) => f.level === "confirm")), fields: `${checked - wrong.length}/${checked}`, wrong, missing, flags: invoice.flags.map((f) => f.message), seconds: (Date.now() - started) / 1000 },
    };
  } catch (error) {
    return { invoice: null, line: { file, verdictOk: false, fields: "0", wrong: [`failed: ${(error as Error).message}`], missing: wanted, flags: [], seconds: (Date.now() - started) / 1000 } };
  }
}

// Sample 1 must be approved before sample 2, its rescan, is uploaded. The rest do not depend on each other.
const first = await run(samples[0]);
if (first.invoice) {
  await call(`/api/invoices/${first.invoice.id}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ action: "approve", fields: first.invoice.fields, compared: true, confirmed: first.invoice.flags.map((f) => f.code) }),
  }).catch((error) => console.log("Could not approve sample 1:", error.message));
}
const rest = await Promise.all(samples.slice(1).map(async (sample, i) => {
  await new Promise((resolve) => setTimeout(resolve, (i + 1) * gap));
  return run(sample);
}));
const results = [first, ...rest].map((r) => r.line);

for (const r of results) {
  console.log(`\n${r.verdictOk ? "PASS" : "FAIL"}  ${r.file}  fields ${r.fields}  ${r.seconds.toFixed(1)}s`);
  r.missing.forEach((m) => console.log(`  missing flag: ${m}`));
  r.wrong.forEach((w) => console.log(`  wrong: ${w}`));
  r.flags.forEach((f) => console.log(`  flag: ${f}`));
}
writeFileSync("public/samples/last-run.json", JSON.stringify({ base, at: new Date().toISOString(), results }, null, 2));
process.exitCode = results.every((r) => r.verdictOk) ? 0 : 1;
