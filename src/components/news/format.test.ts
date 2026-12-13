import { test } from "node:test";
import assert from "node:assert/strict";
import { ageLabel } from "./format.ts";

test("an item's age reads in hours, then days, then a date", () => {
  const now = new Date(2026, 11, 9, 12, 0);
  const ago = (ms: number) => new Date(now.getTime() - ms).toISOString();
  assert.equal(ageLabel(ago(10 * 6e4), now), "just now");
  assert.equal(ageLabel(ago(5 * 36e5), now), "5h ago");
  assert.equal(ageLabel(ago(3 * 864e5), now), "3d ago");
  assert.equal(ageLabel(new Date(2026, 10, 20, 9).toISOString(), now), "Nov 20");
});
