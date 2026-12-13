// Shared route helpers. The app is loopback-only; these checks also stop a web page in the browser from posting to it.
import { NextResponse } from "next/server";
import { z } from "zod";

// A write must be JSON from this app's own origin.
export function sameOriginJson(req: Request): NextResponse | null {
  const origin = req.headers.get("origin");
  if (origin && new URL(origin).host !== req.headers.get("host")) return NextResponse.json({ error: "Cross-origin request refused." }, { status: 403 });
  if (!req.headers.get("content-type")?.includes("application/json")) return NextResponse.json({ error: "Send JSON." }, { status: 415 });
  return null;
}

export async function parseBody<T extends z.ZodType>(req: Request, schema: T): Promise<{ data: z.infer<T> } | { error: NextResponse }> {
  const refused = sameOriginJson(req);
  if (refused) return { error: refused };
  const parsed = schema.safeParse(await req.json().catch(() => undefined));
  if (!parsed.success) return { error: NextResponse.json({ error: z.prettifyError(parsed.error) }, { status: 400 }) };
  return { data: parsed.data };
}
