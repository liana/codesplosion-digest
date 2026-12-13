import { NextResponse } from "next/server";
import { RefreshRequest } from "../../../contracts/requests.ts";
import { parseBody } from "../../../lib/api.ts";
import { db } from "../../../lib/db.ts";
import { NotBuilt } from "../../../lib/not-built.ts";
import { REFRESHERS } from "../../../services/refreshers.ts";

export const dynamic = "force-dynamic";

// Every scope dispatches through REFRESHERS. A scope whose stream hasn't landed answers 400 with a plain message.
export async function POST(req: Request) {
  const body = await parseBody(req, RefreshRequest);
  if ("error" in body) return body.error;
  try {
    return NextResponse.json(await REFRESHERS[body.data.scope](db, new Date(), body.data.coords));
  } catch (e) {
    if (e instanceof NotBuilt) return NextResponse.json({ error: e.message }, { status: 400 });
    throw e;
  }
}
