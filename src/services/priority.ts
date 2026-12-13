// Slice 2 (wave 1 stub). The top priority: the one chosen last night, shown this morning, and tomorrow's, saved at shutdown.
// Saved only in the local Priority row, never to Google Tasks or Notion. The AI draft arrives in 3b.
import type { Db } from "../lib/db.ts";
import { dayKey } from "../lib/dates.ts";
import { NotBuilt } from "../lib/not-built.ts";
import { todaySections } from "../../test/fixtures/today.ts";
import type { Section } from "../lib/view-types.ts";

export async function getPrioritySection(_db: Db, now: Date): Promise<Section<"priority">> {
  return todaySections(dayKey(now), now.toISOString()).priority;
}

// Saves what the user accepted or typed for `forDate` and sets acceptedAt.
export async function acceptPriority(_db: Db, _forDate: string, _text: string, _now: Date): Promise<void> {
  throw new NotBuilt("priority save");
}
