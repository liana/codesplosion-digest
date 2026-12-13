import { ShutdownNow } from "../../../contracts/requests.ts";
import { parseBody } from "../../../lib/api.ts";
import { db } from "../../../lib/db.ts";
import { futureDateResponse } from "../../../lib/request-date.ts";
import { shutdownNow } from "../../../services/shutdown.ts";

export const dynamic = "force-dynamic";

// Answers the stored shutdown time, so the page shows the server's record, not its own clock.
export async function POST(req: Request) {
  const body = await parseBody(req, ShutdownNow);
  if ("error" in body) return body.error;
  try {
    return Response.json({ ok: true, shutdownAt: await shutdownNow(db, body.data.date, new Date()) });
  } catch (err) {
    const answer = futureDateResponse(err);
    if (answer) return answer;
    throw err;
  }
}
