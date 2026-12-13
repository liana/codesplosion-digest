// The banner refresh with the browser's location: weather, plus the day's quote and horoscope. No coordinates means the fallback city.
import { NextResponse } from "next/server";
import { z } from "zod";
import { WeatherQuery } from "../../../contracts/requests.ts";
import { db } from "../../../lib/db.ts";
import { refreshContext } from "../../../services/refresh.ts";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const p = new URL(req.url).searchParams;
  const parsed = WeatherQuery.safeParse(p.has("lat") || p.has("lon") ? { lat: p.get("lat"), lon: p.get("lon") } : undefined);
  if (!parsed.success) return NextResponse.json({ error: z.prettifyError(parsed.error) }, { status: 400 });
  return NextResponse.json(await refreshContext(db, new Date(), parsed.data));
}
