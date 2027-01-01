import { decide, deleteInvoice, getInvoice, Refusal, reopen, restoreInvoice } from "@/lib/db";
import { actionSchema } from "@/lib/schema";

type Context = { params: Promise<{ id: string }> };

export async function GET(_: Request, { params }: Context) {
  const invoice = await getInvoice((await params).id);
  return invoice ? Response.json(invoice) : Response.json({ error: "Invoice not found." }, { status: 404 });
}

async function run(work: () => Promise<Response>) {
  try {
    return await work();
  } catch (error) {
    if (error instanceof Refusal) return Response.json({ error: error.message }, { status: error.status });
    console.error(error);
    return Response.json({ error: "Something went wrong and nothing was saved. Please try again." }, { status: 500 });
  }
}

export async function PATCH(request: Request, { params }: Context) {
  const { id } = await params;
  const body = actionSchema.safeParse(await request.json().catch(() => null));
  if (!body.success) {
    const issue = body.error.issues[0];
    return Response.json({ error: `Check ${issue.path.slice(1).join(" ") || "the form"}: ${issue.message}` }, { status: 400 });
  }
  return run(async () => {
    if (body.data.action === "reopen") await reopen(id, body.data.note);
    else if (body.data.action === "restore") await restoreInvoice(id);
    else await decide(id, body.data);
    return Response.json(await getInvoice(id));
  });
}

export async function DELETE(_: Request, { params }: Context) {
  const { id } = await params;
  return run(async () => {
    await deleteInvoice(id);
    return Response.json({ id });
  });
}
