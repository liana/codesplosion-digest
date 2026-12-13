// Pure mood rules shared by the service and the components.
import type { MoodDay } from "../contracts/views.ts";
import { addDays, mondayOf } from "./dates.ts";

// The daily score is the average of morning and evening, or whichever one exists.
export function moodScore(morning: number | null, evening: number | null): number | null {
  if (morning !== null && evening !== null) return (morning + evening) / 2;
  return morning ?? evening;
}

// The week narrative, from daily scores on the 1 to 6 scale (rescaled from the old 0 to 10 thresholds).
export function weekNarrative(days: Pick<MoodDay, "score">[]): string {
  const scores = days.map((d) => d.score).filter((s): s is number => s !== null);
  if (scores.length < 2) return "Just getting started this week.";
  const half = Math.ceil(scores.length / 2);
  const avgOf = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
  const diff = avgOf(scores.slice(half)) - avgOf(scores.slice(0, half));
  if (diff > 0.5) return "Building momentum this week.";
  if (diff < -0.5) return "A taxing week. Time to recharge.";
  const avg = avgOf(scores);
  const variance = scores.reduce((sum, s) => sum + Math.abs(s - avg), 0) / scores.length;
  if (variance < 0.5) return "An incredibly stable week.";
  return "A mixed week with ups and downs.";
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
