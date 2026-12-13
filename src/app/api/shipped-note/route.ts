import { ShippedNote } from "../../../contracts/requests.ts";
import { parseBody } from "../../../lib/api.ts";
import { db } from "../../../lib/db.ts";
import { futureDateResponse } from "../../../lib/request-date.ts";
import { saveShippedNote } from "../../../services/shutdown.ts";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const body = await parseBody(req, ShippedNote);
  if ("error" in body) return body.error;
  try {
    await saveShippedNote(db, body.data.date, body.data.note);
    return Response.json({ ok: true });
  } catch (err) {
    const answer = futureDateResponse(err);
    if (answer) return answer;
    throw err;
  }
}
