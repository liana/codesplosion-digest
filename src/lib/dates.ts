// Local calendar days as "YYYY-MM-DD" strings. Never toISOString().slice, which shifts across midnight UTC.
import { WORK_HOURS } from "../config/work-hours.ts";

const pad = (n: number) => String(n).padStart(2, "0");

export function dayKey(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

// True once the clock has passed midnight since the page's data was loaded.
export function dayChanged(viewDate: string, now: Date): boolean {
  return dayKey(now) !== viewDate;
}

// A "YYYY-MM-DD" key as a local-noon Date, safe against DST shifts.
export function fromDayKey(key: string): Date {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(y, m - 1, d, 12, 0, 0, 0);
}

export function addDays(key: string, n: number): string {
  const d = fromDayKey(key);
  d.setDate(d.getDate() + n);
  return dayKey(d);
}

export function isWorkday(d: Date): boolean {
  return (WORK_HOURS.days as readonly number[]).includes(d.getDay());
}

// The next business day after `key`; business days skip weekends only.
export function nextBusinessDay(key: string): string {
  let next = addDays(key, 1);
  while (!isWorkday(fromDayKey(next))) next = addDays(next, 1);
  return next;
}

// "HH:MM" to minutes after midnight.
export function minutesOf(hhmm: string): number {
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + m;
}

export function minutesNow(d: Date): number {
  return d.getHours() * 60 + d.getMinutes();
}

// An instant in ISO 8601 with the local offset, for a local day and "HH:MM".
export function localInstant(key: string, hhmm: string): string {
  const [y, mo, da] = key.split("-").map(Number);
  const [h, mi] = hhmm.split(":").map(Number);
  const d = new Date(y, mo - 1, da, h, mi, 0, 0);
  const off = -d.getTimezoneOffset();
  const sign = off >= 0 ? "+" : "-";
  return `${key}T${pad(h)}:${pad(mi)}:00${sign}${pad(Math.floor(Math.abs(off) / 60))}:${pad(Math.abs(off) % 60)}`;
}

// "10:15" style clock text, 12-hour without am/pm, matching the rail.
export function clockText(d: Date): string {
  return `${(d.getHours() + 11) % 12 + 1}:${pad(d.getMinutes())}`;
}

export function hhmmText(hhmm: string): string {
  const [h, m] = hhmm.split(":").map(Number);
  return `${(h + 11) % 12 + 1}:${pad(m)}`;
}

const SHORT_DATE = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric" });
export const shortDate = (iso: string | Date) => SHORT_DATE.format(typeof iso === "string" ? new Date(iso) : iso);

export const weekdayName = (key: string) => fromDayKey(key).toLocaleDateString("en-US", { weekday: "long" });
export const longDay = (key: string) => fromDayKey(key).toLocaleDateString("en-US", { weekday: "long", month: "short", day: "numeric" });

// The Monday on or before `key`.
export function mondayOf(key: string): string {
  const d = fromDayKey(key);
  return addDays(key, d.getDay() === 0 ? -6 : 1 - d.getDay());
}
