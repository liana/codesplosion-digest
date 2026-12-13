// This week's AI spend from the AiCall log, by tier. The gateway's budget check and the Pulse card both read it.
// The week starts at midnight Monday, local time (decided Dec 13). Refused calls are logged at zero cost.
import type { Db } from "./db.ts";
import { dayKey, fromDayKey, mondayOf } from "./dates.ts";

export type WeekSpend = {
  startsOn: string; // the Monday, "YYYY-MM-DD"
  spentMicroUsd: number;
  byTier: { tier: "FAST" | "BALANCED"; microUsd: number; calls: number }[];
};

export function weekStart(now: Date): { key: string; at: Date } {
  const key = mondayOf(dayKey(now));
  const at = fromDayKey(key);
  at.setHours(0, 0, 0, 0);
  return { key, at };
}

export async function weekSpend(db: Db, now: Date): Promise<WeekSpend> {
  const start = weekStart(now);
  const rows = await db.aiCall.groupBy({
    by: ["tier"],
    where: { createdAt: { gte: start.at } }, // no upper bound: a caller that reuses one `now` must still see the calls it just made
    _sum: { costMicroUsd: true },
    _count: { _all: true },
  });
  const byTier = (["FAST", "BALANCED"] as const).map((tier) => {
    const row = rows.find((r) => r.tier === tier);
    return { tier, microUsd: row?._sum.costMicroUsd ?? 0, calls: row?._count._all ?? 0 };
  });
  return { startsOn: start.key, spentMicroUsd: byTier.reduce((s, t) => s + t.microUsd, 0), byTier };
}
