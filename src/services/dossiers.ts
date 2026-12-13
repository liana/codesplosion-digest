// Slice 3b (wave 2 stub). Today's meetings with another attendee, each with its facts and brief.
import type { Db } from "../lib/db.ts";
import { dayKey } from "../lib/dates.ts";
import { NotBuilt } from "../lib/not-built.ts";
import { todaySections } from "../../test/fixtures/today.ts";
import type { Section } from "../lib/view-types.ts";

export async function getDossiersSection(_db: Db, now: Date): Promise<Section<"dossiers">> {
  return todaySections(dayKey(now), now.toISOString()).dossiers;
}

export async function refreshDossiers(_db: Db, _now: Date): Promise<Section<"dossiers">> {
  throw new NotBuilt("DOSSIERS refresh");
}
