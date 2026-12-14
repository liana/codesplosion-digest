import { test } from "node:test";
import assert from "node:assert/strict";
import { bannerDefaultExpanded, bannerReopens, dossierPast, shutdownOpen, sunPosition } from "./workday.ts";

// Dec 14, 2026 is a Monday; Dec 12 is a Saturday.
const at = (day: number, h: number, m = 0) => new Date(2026, 11, day, h, m);

test("the banner is open at 8:00 before the morning check-in, collapsed after it, open again at 16:30", () => {
  assert.equal(bannerDefaultExpanded(at(14, 8), { morning: null, evening: null }), true);
  assert.equal(bannerDefaultExpanded(at(14, 9), { morning: 5, evening: null }), false);
  assert.equal(bannerDefaultExpanded(at(14, 16, 29), { morning: 5, evening: null }), false);
  assert.equal(bannerDefaultExpanded(at(14, 16, 30), { morning: 5, evening: null }), true);
  assert.equal(bannerDefaultExpanded(at(14, 17), { morning: 5, evening: 4 }), false);
});

test("a dossier is open until its meeting ends, then past", () => {
  const ends = at(14, 11, 30).toISOString();
  assert.equal(dossierPast(ends, at(14, 10)), false);
  assert.equal(dossierPast(ends, at(14, 11, 29)), false);
  assert.equal(dossierPast(ends, at(14, 11, 30)), true);
  assert.equal(dossierPast(ends, at(14, 13)), true);
});

test("shutdown opens at 16:30", () => {
  assert.equal(shutdownOpen(at(14, 16, 29)), false);
  assert.equal(shutdownOpen(at(14, 16, 30)), true);
});

test("the sun sits on the ground at 8:30, tops the arc at midday and returns at 16:30", () => {
  const start = sunPosition(at(14, 8, 30));
  assert.equal(start.progress, 0);
  assert.ok(Math.abs(start.lift) < 1e-9);
  const noon = sunPosition(at(14, 12, 30));
  assert.equal(noon.progress, 0.5);
  assert.ok(Math.abs(noon.lift - 1) < 1e-9);
  const end = sunPosition(at(14, 16, 30));
  assert.equal(end.progress, 1);
  assert.ok(Math.abs(end.lift) < 1e-9);
});

test("the sun is set outside work hours and all weekend", () => {
  assert.equal(sunPosition(at(14, 7)).lift, -1);
  assert.equal(sunPosition(at(14, 17)).lift, -1);
  assert.equal(sunPosition(at(12, 12, 30)).lift, -1); // Saturday midday
});

test("while the page is open the banner only opens, once, when the clock crosses reopen time with no evening check-in", () => {
  assert.equal(bannerReopens(false, true, null), true);
  assert.equal(bannerReopens(false, true, 4), false); // evening already recorded
  assert.equal(bannerReopens(true, true, null), false); // already past: the user's toggle holds
  assert.equal(bannerReopens(false, false, null), false);
  assert.equal(bannerReopens(true, false, null), false); // midnight rollover never closes it
});
