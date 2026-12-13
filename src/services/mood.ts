// Mood check-ins: upsert any day, clear a slot, read history, and convert the old app's export.
import type { Db } from "../lib/db.ts";
import type { MoodDay } from "../contracts/views.ts";
import type { MoodUpsert } from "../contracts/requests.ts";
import { MOOD_IMPORT } from "../config/mood.ts";
import { moodScore } from "../lib/mood.ts";
import { addDays, mondayOf } from "../lib/dates.ts";
import type { z } from "zod";

type Row = { date: string; morning: number | null; evening: number | null };

const toDay = (r: Row): MoodDay => ({ date: r.date, morning: r.morning, evening: r.evening, score: moodScore(r.morning, r.evening) });

export async function getMoodDay(db: Db, date: string): Promise<MoodDay> {
  const row = await db.moodEntry.findUnique({ where: { date } });
  return toDay(row ?? { date, morning: null, evening: null });
}

// Back-fill, edit or clear (value null) one slot of any day. A day with both slots empty is removed.
export async function upsertMood(db: Db, input: z.infer<typeof MoodUpsert>): Promise<MoodDay> {
  const existing = await db.moodEntry.findUnique({ where: { date: input.date } });
  const next: Row = { date: input.date, morning: existing?.morning ?? null, evening: existing?.evening ?? null };
  next[input.slot] = input.value;
  if (next.morning === null && next.evening === null) {
    if (existing) await db.moodEntry.delete({ where: { date: input.date } });
    return toDay(next);
  }
  await db.moodEntry.upsert({
    where: { date: input.date },
    create: { date: next.date, morning: next.morning, evening: next.evening },
    update: { morning: next.morning, evening: next.evening },
  });
  return toDay(next);
}

// Recorded days from `weeks` weeks back (from the Monday) through today, oldest first.
export async function getMoodHistory(db: Db, today: string, weeks: number): Promise<MoodDay[]> {
  const from = addDays(mondayOf(today), -7 * (weeks - 1));
  const rows = await db.moodEntry.findMany({ where: { date: { gte: from, lte: today } }, orderBy: { date: "asc" } });
  return rows.filter((r) => r.morning !== null || r.evening !== null).map(toDay);
}

// The old app used an even 0 to 10 scale. new = old / 2 + 1, so 0 to 10 becomes 1 to 6.
export function convertLegacyMood(old: number | null): number | null {
  if (old === null || old === undefined || Number.isNaN(old)) return null;
  const v = Math.round(old / MOOD_IMPORT.divisor + MOOD_IMPORT.offset);
  return Math.min(6, Math.max(1, v));
}

export type LegacyMood = { date: string; morning: number | null; evening: number | null };

// Morning and evening only; the old dailyScore is dropped. The date's own day is kept, never shifted through UTC.
export function parseMoodExport(raw: unknown): Row[] {
  if (!Array.isArray(raw)) throw new Error("The mood export must be a JSON array.");
  const rows: Row[] = [];
  for (const e of raw as unknown[]) {
    if (e === null || typeof e !== "object") continue;
    const entry = e as Record<string, unknown>;
    const date = typeof entry.date === "string" ? entry.date.slice(0, 10) : "";
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) continue;
    const num = (v: unknown) => (typeof v === "number" ? v : null);
    const row = { date, morning: convertLegacyMood(num(entry.morning)), evening: convertLegacyMood(num(entry.evening)) };
    if (row.morning !== null || row.evening !== null) rows.push(row);
  }
  return rows;
}

// Safe to run twice: an existing day is left as it is, so later edits survive a re-run.
export async function importMood(db: Db, rows: Row[]): Promise<{ created: number; kept: number }> {
  let created = 0;
  for (const r of rows) {
    const before = await db.moodEntry.findUnique({ where: { date: r.date } });
    await db.moodEntry.upsert({ where: { date: r.date }, create: r, update: {} });
    if (!before) created++;
  }
  return { created, kept: rows.length - created };
}
