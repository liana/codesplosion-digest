import { test } from "node:test";
import assert from "node:assert/strict";
import type { MoodDay } from "../contracts/views.ts";
import { applyMoodDay, heatmapDays, moodScore } from "./mood.ts";

const day = (date: string, morning: number | null, evening: number | null): MoodDay => ({ date, morning, evening, score: moodScore(morning, evening) });

test("the score averages both slots, or takes the one that exists", () => {
  assert.equal(moodScore(4, 6), 5);
  assert.equal(moodScore(null, 3), 3);
  assert.equal(moodScore(2, null), 2);
  assert.equal(moodScore(null, null), null);
});

test("the heatmap spans whole weeks from Monday and marks future days", () => {
  const days = heatmapDays("2026-12-13", 26); // a Sunday
  assert.equal(days.length, 182);
  assert.equal(days.at(-1)?.date, "2026-12-13");
  assert.equal(days[0].date, "2026-06-15");
  assert.equal(heatmapDays("2026-12-16", 1).filter((d) => d.future).length, 4); // Thu to Sun
});

test("saving a day updates today's card and keeps history sorted; clearing a day removes it", () => {
  const banner = { today: day("2026-12-14", null, null), history: [day("2026-12-10", 5, 5)] };
  const a = applyMoodDay(banner, day("2026-12-14", 4, null), "2026-12-14");
  assert.equal(a.today.morning, 4);
  assert.deepEqual(a.history.map((d) => d.date), ["2026-12-10", "2026-12-14"]);
  const b = applyMoodDay(a, day("2026-12-01", 3, null), "2026-12-14");
  assert.deepEqual(b.history.map((d) => d.date), ["2026-12-01", "2026-12-10", "2026-12-14"]);
  assert.equal(b.today.morning, 4);
  const c = applyMoodDay(b, day("2026-12-01", null, null), "2026-12-14");
  assert.deepEqual(c.history.map((d) => d.date), ["2026-12-10", "2026-12-14"]);
});

