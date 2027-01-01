import { createHash } from "node:crypto";
import { createInvoice, deleteHistory, findByHash } from "@/lib/db";
import { readInvoice, ReadError } from "@/lib/gemini";

export const maxDuration = 200;
const MAX_BYTES = 4 * 1024 * 1024; // Vercel rejects requests over 4.5 MB

/** Trust the file's first bytes, not its name or the type the browser claims. */
function detectType(data: Buffer) {
  if (data.subarray(0, 5).toString("latin1") === "%PDF-") return "application/pdf";
  if (data.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]))) return "image/jpeg";
  if (data.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "image/png";
  return null;
}

export async function POST(request: Request) {
  const fail = (status: number, error: string) => Response.json({ error }, { status });
  try {
    const file = (await request.formData().catch(() => null))?.get("file");
    if (!(file instanceof File) || file.size === 0) return fail(400, "Choose a file to upload.");
    if (file.size > MAX_BYTES) return fail(413, "This file is over 4 MB. Upload a smaller copy.");
    const data = Buffer.from(await file.arrayBuffer());
    const type = detectType(data);
    if (!type) return fail(415, "This is not a PDF, JPG or PNG file.");

    const hash = createHash("sha256").update(data).digest("hex");
    const existing = await findByHash(hash);
    if (existing) return Response.json({ error: "This exact file was already uploaded.", id: existing.id, status: existing.status }, { status: 409 });

    const { extraction, model } = await readInvoice(data, type);
    const id = await createInvoice({ name: file.name.slice(0, 200), type, hash, data }, extraction, model);
    return Response.json({ id }, { status: 201 });
  } catch (error) {
    if (error instanceof ReadError) return fail(error.status, error.message);
    console.error(error);
    return fail(500, "Something went wrong and the invoice was not saved. Please try again.");
  }
}

/** Deletes all history. The page asks the clerk to type DELETE first. */
export async function DELETE() {
  try {
    await deleteHistory();
    return Response.json({ deleted: true });
  } catch (error) {
    console.error(error);
    return Response.json({ error: "The history was not deleted. Please try again." }, { status: 500 });
  }
}
