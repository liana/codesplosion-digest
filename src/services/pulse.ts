// Slice 5 (wave 1 stub). The Pulse card: AI spend this week by tier (src/lib/ai-spend.ts), Anthropic usage and cost today,
// Claude Code session sizes from local logs (token counts only), and commits from ./github.ts.
import type { Db } from "../lib/db.ts";
import { dayKey } from "../lib/dates.ts";
import { NotBuilt } from "../lib/not-built.ts";
import { todaySections } from "../../test/fixtures/today.ts";
import type { Section } from "../lib/view-types.ts";

export async function getPulseSection(_db: Db, now: Date): Promise<Section<"pulse">> {
  return todaySections(dayKey(now), now.toISOString()).pulse;
}

export async function refreshPulse(_db: Db, _now: Date): Promise<Section<"pulse">> {
  throw new NotBuilt("PULSE refresh");
}
