// The Today page data. Each section comes from its own service, so wave streams never edit this file.
// Sections not yet live still return invented fixture data from their service stub.
import type { Db } from "../lib/db.ts";
import type { TodayView } from "../contracts/views.ts";
import { dayKey } from "../lib/dates.ts";
import { getDossiersSection } from "./dossiers.ts";
import { getPrioritySection } from "./priority.ts";
import { getPulseSection } from "./pulse.ts";
import { getBanner } from "./refresh.ts";
import { getShutdownSection } from "./shutdown.ts";
import { getTasksSection } from "./tasks.ts";

export async function getTodayView(db: Db, now: Date = new Date()): Promise<TodayView> {
  const [banner, priority, dossiers, tasks, pulse, shutdown] = await Promise.all([
    getBanner(db, now),
    getPrioritySection(db, now),
    getDossiersSection(db, now),
    getTasksSection(db, now),
    getPulseSection(db, now),
    getShutdownSection(db, now),
  ]);
  return { date: dayKey(now), banner, priority, dossiers, tasks, pulse, shutdown };
}
