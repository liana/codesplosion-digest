import { test } from "node:test";
import assert from "node:assert/strict";
import { dayChanged, dayKey, localInstant, mondayOf, nextBusinessDay } from "./dates.ts";

test("a day key is the local day, even just before and after midnight", () => {
  assert.equal(dayKey(new Date(2026, 11, 13, 23, 59)), "2026-12-13");
  assert.equal(dayKey(new Date(2026, 11, 14, 0, 1)), "2026-12-14");
});

test("business days skip weekends", () => {
  assert.equal(nextBusinessDay("2026-12-11"), "2026-12-14"); // Friday to Monday
  assert.equal(nextBusinessDay("2026-12-13"), "2026-12-14"); // Sunday
  assert.equal(nextBusinessDay("2026-12-14"), "2026-12-15");
});

test("mondayOf returns the Monday on or before a day", () => {
  assert.equal(mondayOf("2026-12-13"), "2026-12-07"); // Sunday belongs to the week that began Dec 7
  assert.equal(mondayOf("2026-12-14"), "2026-12-14");
});

test("localInstant is an ISO instant for that local wall time", () => {
  const iso = localInstant("2026-12-14", "11:00");
  assert.match(iso, /^2026-12-14T11:00:00[+-]\d\d:\d\d$/);
  assert.equal(new Date(iso).getHours(), 11);
});

test("the day changes when the clock passes midnight, and only then", () => {
  assert.equal(dayChanged("2026-12-14", new Date(2026, 11, 14, 23, 59)), false);
  assert.equal(dayChanged("2026-12-14", new Date(2026, 11, 15, 0, 0)), true);
  assert.equal(dayChanged("2026-12-14", new Date(2026, 11, 13, 12, 0)), true); // a clock set back also means stale data
});
