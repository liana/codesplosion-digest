import { test } from "node:test";
import assert from "node:assert/strict";
import { chosenBeforeDay } from "./priority-label.ts";

test("chosen last night only when accepted on a local day before the day it is for", () => {
  assert.equal(chosenBeforeDay(new Date(2026, 11, 11, 16, 45).toISOString(), "2026-12-14"), true);
  assert.equal(chosenBeforeDay(new Date(2026, 11, 14, 8, 0).toISOString(), "2026-12-14"), false); // typed the same morning
  assert.equal(chosenBeforeDay(new Date(2026, 11, 14, 23, 30).toISOString(), "2026-12-14"), false);
  assert.equal(chosenBeforeDay(null, "2026-12-14"), false);
});
