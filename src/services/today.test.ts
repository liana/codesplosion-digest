import { test } from "node:test";
import assert from "node:assert/strict";
import { tempDb } from "../../test/db.ts";
import { TodayView } from "../contracts/views.ts";
import { upsertMood } from "./mood.ts";
import { getTodayView } from "./today.ts";

test("the Today view satisfies the contract, with a live banner over fixture sections", async () => {
  const { db, cleanup } = await tempDb();
  try {
    const now = new Date(2026, 11, 14, 8, 0);
    let view = await getTodayView(db, now);
    TodayView.parse(view);
    assert.equal(view.banner.defaultExpanded, true);
    assert.equal(view.dossiers.data.length, 2);

    await upsertMood(db, { date: "2026-12-14", slot: "morning", value: 5 });
    view = await getTodayView(db, now);
    assert.equal(view.banner.today.morning, 5);
    assert.equal(view.banner.defaultExpanded, false);
    assert.equal(view.banner.history.length, 1);
  } finally {
    await cleanup();
  }
});
