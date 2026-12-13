// Slice 2 (wave 1 stub). The Shutdown card: what shipped, roll-forward state and tomorrow's priority.
// What shipped reads today's commits from getCommits in ./github.ts (slice 5), so it fills in when slice 5 merges.
import type { Db } from "../lib/db.ts";
import { dayKey } from "../lib/dates.ts";
import { NotBuilt } from "../lib/not-built.ts";
import { todaySections } from "../../test/fixtures/today.ts";
import type { Section } from "../lib/view-types.ts";

export async function getShutdownSection(_db: Db, now: Date): Promise<Section<"shutdown">> {
  return todaySections(dayKey(now), now.toISOString()).shutdown;
}

export async function refreshShutdown(_db: Db, _now: Date): Promise<Section<"shutdown">> {
  throw new NotBuilt("SHUTDOWN refresh");
}

// Records Day.shutdownAt for `date`.
export async function shutdownNow(_db: Db, _date: string, _now: Date): Promise<void> {
  throw new NotBuilt("shutdown");
}

// The user's own line under what shipped, 280 characters at most; null clears it.
export async function saveShippedNote(_db: Db, _date: string, _note: string | null): Promise<void> {
  throw new NotBuilt("shipped note");
}
