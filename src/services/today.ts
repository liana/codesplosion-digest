// The Today page data. The banner is live; every other section is invented fixture data until slices 2 to 5 replace it.
import type { Db } from "../lib/db.ts";
import type { TodayView } from "../contracts/views.ts";
import { dayKey } from "../lib/dates.ts";
import { todaySections } from "../../test/fixtures/today.ts";
import { getBanner } from "./refresh.ts";

export async function getTodayView(db: Db, now: Date = new Date()): Promise<TodayView> {
  const date = dayKey(now);
  const banner = await getBanner(db, now);
  return { date, banner, ...todaySections(date, banner.status.refreshedAt ?? now.toISOString()) };
}
