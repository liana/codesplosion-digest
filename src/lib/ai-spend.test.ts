import { test } from "node:test";
import assert from "node:assert/strict";
import { tempDb } from "../../test/db.ts";
import { weekSpend, weekStart } from "./ai-spend.ts";

const call = (tier: "FAST" | "BALANCED", costMicroUsd: number, createdAt: Date) => ({
  task: "DOSSIER_BRIEF" as const, tier, model: "invented-model", effort: "low", promptVersion: "v0", inputHash: "h",
  costMicroUsd, outcome: "OK" as const, createdAt,
});

test("the week starts at local midnight Monday, including on a Sunday", () => {
  const sunday = new Date(2026, 11, 13, 22, 0); // Sun Dec 13, 2026
  assert.equal(weekStart(sunday).key, "2026-12-07");
  assert.equal(weekStart(sunday).at.getTime(), new Date(2026, 11, 7, 0, 0).getTime());
  assert.equal(weekStart(new Date(2026, 11, 14, 0, 0)).key, "2026-12-14");
});

test("weekSpend sums this week's calls by tier and ignores last week's", async () => {
  const { db, cleanup } = await tempDb();
  try {
    const now = new Date(2026, 11, 10, 15, 0); // Thu
    await db.aiCall.createMany({ data: [
      call("FAST", 1_200, new Date(2026, 11, 7, 0, 0)), // Monday midnight counts
      call("FAST", 800, new Date(2026, 11, 9, 9, 0)),
      call("BALANCED", 50_000, new Date(2026, 11, 10, 9, 0)),
      call("FAST", 0, new Date(2026, 11, 10, 9, 5)), // a budget refusal costs nothing but still counts as a call
      call("BALANCED", 99_999, new Date(2026, 11, 6, 23, 59)), // last Sunday
    ] });
    const spend = await weekSpend(db, now);
    assert.equal(spend.startsOn, "2026-12-07");
    assert.equal(spend.spentMicroUsd, 52_000);
    assert.deepEqual(spend.byTier, [
      { tier: "FAST", microUsd: 2_000, calls: 3 },
      { tier: "BALANCED", microUsd: 50_000, calls: 1 },
    ]);
  } finally {
    await cleanup();
  }
});

test("weekSpend counts calls logged after the `now` it was given, so a refresh reusing one `now` sees its own spend", async () => {
  const { db, cleanup } = await tempDb();
  try {
    const now = new Date(2026, 11, 10, 9, 0);
    await db.aiCall.create({ data: call("FAST", 150_000, new Date(2026, 11, 10, 9, 0, 5)) }); // written after `now`
    assert.equal((await weekSpend(db, now)).spentMicroUsd, 150_000);
  } finally {
    await cleanup();
  }
});
