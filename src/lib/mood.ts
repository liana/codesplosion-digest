// Pure mood rules shared by the service and the components.
import type { MoodDay } from "../contracts/views.ts";
import { addDays, mondayOf } from "./dates.ts";

// The daily score is the average of morning and evening, or whichever one exists.
export function moodScore(morning: number | null, evening: number | null): number | null {
  if (morning !== null && evening !== null) return (morning + evening) / 2;
  return morning ?? evening;
}

// Put a saved day into the banner: today's card, and the history (oldest first, recorded days only).
export function applyMoodDay<B extends { today: MoodDay; history: MoodDay[] }>(banner: B, day: MoodDay, todayKey: string): B {
  const recorded = day.morning !== null || day.evening !== null;
  const history = banner.history.filter((d) => d.date !== day.date);
  if (recorded) history.push(day);
  history.sort((a, b) => a.date.localeCompare(b.date));
  return { ...banner, today: day.date === todayKey ? day : banner.today, history };
}

// Every cell of the heatmap, Monday first, one column per week, ending with the current week.
export function heatmapDays(todayKey: string, weeks: number): { date: string; future: boolean }[] {
  const start = addDays(mondayOf(todayKey), -7 * (weeks - 1));
  return Array.from({ length: weeks * 7 }, (_, i) => {
    const date = addDays(start, i);
    return { date, future: date > todayKey };
  });
}
