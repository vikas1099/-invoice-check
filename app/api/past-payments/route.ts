import { readPastPayments } from "@/lib/csv";
import { importPastPayments } from "@/lib/db";

const MAX_BYTES = 2 * 1024 * 1024;

export async function POST(request: Request) {
  const fail = (status: number, error: string) => Response.json({ error }, { status });
  try {
    const file = (await request.formData().catch(() => null))?.get("file");
    if (!(file instanceof File) || file.size === 0) return fail(400, "Choose a CSV file.");
    if (file.size > MAX_BYTES) return fail(413, "This file is over 2 MB. Split it into smaller files.");
    const text = await file.text();
    if (text.includes("\0")) return fail(415, "This is not a CSV file. In Excel, use Save As and choose CSV.");
    const { payments, problems } = readPastPayments(text);
    if (!payments.length) return fail(422, problems[0] ?? "This file has no payments in it.");
    const added = await importPastPayments(payments);
    return Response.json({ added, known: payments.length - added, problems });
  } catch (error) {
    console.error(error);
    return fail(500, "Something went wrong and nothing was imported. Please try again.");
  }
}
