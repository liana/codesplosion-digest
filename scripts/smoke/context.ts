// What every smoke step module receives from the runner in scripts/smoke.ts.
import type { BrowserContext, Page } from "playwright";

export type SmokeContext = {
  base: string; // http://127.0.0.1:<port>
  root: string;
  todayKey: string;
  yesterdayKey: string;
  at: (h: number, m?: number) => Date; // today at a local time
  open: (time: Date, width?: number, height?: number) => Promise<{ page: Page; context: BrowserContext }>; // a fresh page on a frozen clock, outside hosts blocked
  step: (name: string) => void;
  ok: () => void;
};
