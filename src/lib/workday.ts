// Pure rules that derive from the clock and the config in src/config. No I/O.
import { TODAY } from "../config/today.ts";
import { WORK_HOURS } from "../config/work-hours.ts";
import { isWorkday, minutesNow, minutesOf } from "./dates.ts";

export type Sun = {
  progress: number; // 0 at the start of the workday, 1 at the end
  lift: number; // 0 on the ground line, 1 at the top of the arc, -1 fully set
};

// The sun crosses the strip between work start and work end, and is set outside work hours and on weekends.
export function sunPosition(now: Date): Sun {
  const start = minutesOf(WORK_HOURS.start);
  const end = minutesOf(WORK_HOURS.end);
  const m = minutesNow(now);
  const progress = Math.min(1, Math.max(0, (m - start) / (end - start)));
  if (!isWorkday(now) || m < start || m > end) return { progress, lift: -1 };
  return { progress, lift: Math.sin(Math.PI * progress) };
}

export type MoodSlots = { morning: number | null; evening: number | null };

// Open until the morning check-in is recorded, then collapsed; open again from shutdown time until the evening check-in.
export function bannerDefaultExpanded(now: Date, today: MoodSlots): boolean {
  if (TODAY.banner.collapseAfterMorningCheckIn && today.morning === null) return true;
  return minutesNow(now) >= minutesOf(TODAY.banner.reopenAt) && today.evening === null;
}

// While the page is open the banner never closes on its own: it opens once, when the clock crosses the reopen time with no
// evening check-in yet. Everything else is the user's toggle (decided Dec 13).
export function bannerReopens(wasPastReopen: boolean, isPastReopen: boolean, evening: number | null): boolean {
  return !wasPastReopen && isPastReopen && evening === null;
}

// A dossier is open until its meeting ends.
export function dossierPast(endsAt: string, now: Date): boolean {
  return Date.parse(endsAt) <= now.getTime();
}

export function shutdownOpen(now: Date): boolean {
  return minutesNow(now) >= minutesOf(TODAY.shutdownAt);
}

export function greeting(now: Date): string {
  const h = now.getHours();
  return h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
}
