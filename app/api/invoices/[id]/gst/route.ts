import { addGst, getFile, getInvoice, Refusal } from "@/lib/db";
import { readInvoice, ReadError } from "@/lib/gemini";

export const maxDuration = 200;

/** Reads GST from the stored file of an invoice saved before the tool looked for it. Does nothing if it was already read. */
export async function POST(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const fail = (status: number, error: string) => Response.json({ error }, { status });
  try {
    const [invoice, file] = await Promise.all([getInvoice(id), getFile(id)]);
    if (!invoice || !file) return fail(404, "Invoice not found.");
    if (invoice.ai_data.tax_lines) return Response.json(invoice);
    const { extraction, model } = await readInvoice(file.file_data, file.file_type);
    await addGst(id, extraction, model);
    return Response.json(await getInvoice(id));
  } catch (error) {
    if (error instanceof ReadError || error instanceof Refusal) return fail(error.status, error.message);
    console.error(error);
    return fail(500, "The GST could not be read. Please try again.");
  }
}
