import { NextResponse } from "next/server";
import { MoodUpsert } from "../../../contracts/requests.ts";
import { parseBody } from "../../../lib/api.ts";
import { db } from "../../../lib/db.ts";
import { upsertMood } from "../../../services/mood.ts";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const body = await parseBody(req, MoodUpsert);
  if ("error" in body) return body.error;
  return NextResponse.json(await upsertMood(db, body.data));
}
