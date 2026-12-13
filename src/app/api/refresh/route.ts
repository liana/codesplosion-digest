import { NextResponse } from "next/server";
import { RefreshRequest } from "../../../contracts/requests.ts";
import { parseBody } from "../../../lib/api.ts";
import { db } from "../../../lib/db.ts";
import { refreshContext } from "../../../services/refresh.ts";

export const dynamic = "force-dynamic";

// Slice 1 refreshes the context banner. TODAY behaves like CONTEXT for now; the other scopes arrive with their slices.
export async function POST(req: Request) {
  const body = await parseBody(req, RefreshRequest);
  if ("error" in body) return body.error;
  if (body.data.scope !== "TODAY" && body.data.scope !== "CONTEXT") {
    return NextResponse.json({ error: `The ${body.data.scope} refresh isn't built yet.` }, { status: 400 });
  }
  return NextResponse.json(await refreshContext(db, new Date(), body.data.coords));
}
