import { NextResponse } from "next/server";
import { ShippedNote } from "../../../contracts/requests.ts";
import { parseBody } from "../../../lib/api.ts";
import { db } from "../../../lib/db.ts";
import { saveShippedNote } from "../../../services/shutdown.ts";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const body = await parseBody(req, ShippedNote);
  if ("error" in body) return body.error;
  await saveShippedNote(db, body.data.date, body.data.note);
  return NextResponse.json({ ok: true });
}
