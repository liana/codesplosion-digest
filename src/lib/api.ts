// Route guards. The app is loopback-only; these checks also stop DNS rebinding and a web page in the browser from reaching it.
import { z } from "zod";

const refuse = (status: number, error: string) => Response.json({ error }, { status });

const LOCAL_HOST = /^(127\.0\.0\.1|localhost):\d{1,5}$/i;
const JSON_TYPE = /^application\/json\s*(;\s*charset=[^;]+)?$/i;

// Every route: Host must be 127.0.0.1 or localhost with a port (stops DNS rebinding), and any Origin must be this app.
export function guard(req: Request): Response | null {
  const host = req.headers.get("host") ?? new URL(req.url).host;
  if (!LOCAL_HOST.test(host)) return refuse(403, "This app only answers on 127.0.0.1 or localhost.");
  const origin = req.headers.get("origin");
  if (origin !== null) {
    let originHost: string;
    try {
      originHost = new URL(origin).host;
    } catch {
      return refuse(403, "Cross-origin request refused.");
    }
    if (originHost !== host) return refuse(403, "Cross-origin request refused.");
  }
  return null;
}

// A write also needs a JSON body with the exact content type.
export function guardJson(req: Request): Response | null {
  const refused = guard(req);
  if (refused) return refused;
  if (!JSON_TYPE.test(req.headers.get("content-type")?.trim() ?? "")) return refuse(415, "Send application/json.");
  return null;
}

export async function parseBody<T extends z.ZodType>(req: Request, schema: T): Promise<{ data: z.infer<T> } | { error: Response }> {
  const refused = guardJson(req);
  if (refused) return { error: refused };
  const parsed = schema.safeParse(await req.json().catch(() => undefined));
  if (!parsed.success) return { error: refuse(400, z.prettifyError(parsed.error)) };
  return { data: parsed.data };
}
