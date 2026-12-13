import { NextResponse } from "next/server";
import { PriorityAccept } from "../../../contracts/requests.ts";
import { parseBody } from "../../../lib/api.ts";
import { db } from "../../../lib/db.ts";
import { acceptPriority } from "../../../services/priority.ts";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const body = await parseBody(req, PriorityAccept);
  if ("error" in body) return body.error;
  await acceptPriority(db, body.data.forDate, body.data.text, new Date());
  return NextResponse.json({ ok: true });
}
