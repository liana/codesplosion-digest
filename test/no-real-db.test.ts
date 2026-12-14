// Regression: test/review-fixes-routes.test.ts once wrote a shutdown into the real prisma/digest.db, because importing
// src/lib/db.ts opened it before the test set DATABASE_URL. Under node --test that import now fails without DATABASE_URL.
import { test } from "node:test";
import assert from "node:assert/strict";

test("opening the app database in a test without DATABASE_URL fails instead of touching the real one", async () => {
  delete process.env.DATABASE_URL;
  await assert.rejects(import("../src/lib/db.ts"), /without DATABASE_URL/);
});
