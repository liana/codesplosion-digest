import { NextResponse } from "next/server";
import { ShutdownNow } from "../../../contracts/requests.ts";
import { parseBody } from "../../../lib/api.ts";
import { db } from "../../../lib/db.ts";
import { shutdownNow } from "../../../services/shutdown.ts";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const body = await parseBody(req, ShutdownNow);
  if ("error" in body) return body.error;
  await shutdownNow(db, body.data.date, new Date());
  return NextResponse.json({ ok: true });
}
