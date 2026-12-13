import { test } from "node:test";
import assert from "node:assert/strict";
import { tempDb } from "../../test/db.ts";
import { convertLegacyMood, getMoodDay, getMoodHistory, importMood, parseMoodExport, upsertMood } from "./mood.ts";

test("back-fill a past day, edit it, then clear one slot; the score is the average or whichever slot exists", async () => {
  const { db, cleanup } = await tempDb();
  try {
    const day = "2026-12-01";
    let d = await upsertMood(db, { date: day, slot: "morning", value: 4 });
    assert.deepEqual([d.morning, d.evening, d.score], [4, null, 4]);

    d = await upsertMood(db, { date: day, slot: "evening", value: 6 });
    assert.equal(d.score, 5);

    d = await upsertMood(db, { date: day, slot: "morning", value: 2 }); // edit
    assert.equal(d.score, 4);

    d = await upsertMood(db, { date: day, slot: "morning", value: null }); // clear
    assert.deepEqual([d.morning, d.evening, d.score], [null, 6, 6]);
    assert.equal((await getMoodDay(db, day)).score, 6);

    d = await upsertMood(db, { date: day, slot: "evening", value: null }); // both cleared: the day is gone
    assert.equal(d.score, null);
    assert.deepEqual(await getMoodHistory(db, "2026-12-13", 26), []);
  } finally {
    await cleanup();
  }
});

test("history lists recorded days oldest first and stops at the window", async () => {
  const { db, cleanup } = await tempDb();
  try {
    await upsertMood(db, { date: "2026-12-10", slot: "morning", value: 5 });
    await upsertMood(db, { date: "2026-12-02", slot: "evening", value: 3 });
    await upsertMood(db, { date: "2025-01-01", slot: "morning", value: 3 });
    const h = await getMoodHistory(db, "2026-12-13", 4);
    assert.deepEqual(h.map((x) => x.date), ["2026-12-02", "2026-12-10"]);
  } finally {
    await cleanup();
  }
});

test("import converts old / 2 + 1, keeps morning and evening only, and drops the daily score", () => {
  assert.deepEqual([0, 2, 4, 6, 8, 10].map(convertLegacyMood), [1, 2, 3, 4, 5, 6]);
  assert.equal(convertLegacyMood(null), null);
  const rows = parseMoodExport([
    { date: "2026-07-16T00:00:00.000+00:00", morning: 8.0, evening: 6.0, dailyScore: 6.0 },
    { date: "2026-07-22T00:00:00.000+00:00", morning: 6.0, evening: null, dailyScore: 6.0 },
    { date: "2026-07-23T00:00:00.000+00:00", morning: null, evening: null, dailyScore: null },
  ]);
  assert.deepEqual(rows, [
    { date: "2026-07-16", morning: 5, evening: 4 },
    { date: "2026-07-22", morning: 4, evening: null },
  ]);
});

test("import skips null and primitive entries instead of crashing", () => {
  const rows = parseMoodExport([null, 7, "x", [], { date: "2026-07-16T00:00:00.000+00:00", morning: 8, evening: null }]);
  assert.deepEqual(rows, [{ date: "2026-07-16", morning: 5, evening: null }]);
  assert.throws(() => parseMoodExport({}), /JSON array/);
});

test("running the import twice changes nothing, and keeps later edits", async () => {
  const { db, cleanup } = await tempDb();
  try {
    const rows = parseMoodExport([{ date: "2026-07-16T00:00:00.000+00:00", morning: 8, evening: 6 }]);
    assert.deepEqual(await importMood(db, rows), { created: 1, kept: 0 });
    await upsertMood(db, { date: "2026-07-16", slot: "morning", value: 1 });
    assert.deepEqual(await importMood(db, rows), { created: 0, kept: 1 });
    assert.equal(await db.moodEntry.count(), 1);
    assert.equal((await getMoodDay(db, "2026-07-16")).morning, 1);
  } finally {
    await cleanup();
  }
});
