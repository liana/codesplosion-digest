import { test } from "node:test";
import assert from "node:assert/strict";
import os from "node:os";
import path from "node:path";
import { tempDb } from "../../test/db.ts";
import { TodayView } from "../contracts/views.ts";
import { upsertMood } from "./mood.ts";
import { getTodayView } from "./today.ts";

test("the Today view satisfies the contract, with a live banner", async () => {
  const { db, cleanup } = await tempDb();
  // No Google token, so dossiers, tasks and shutdown show the sign-in message and the test never reaches Google.
  const before = process.env.DIGEST_SECRETS_FILE;
  process.env.DIGEST_SECRETS_FILE = path.join(os.tmpdir(), "digest-no-such-secrets.env");
  try {
    const now = new Date(2026, 11, 14, 8, 0);
    let view = await getTodayView(db, now);
    TodayView.parse(view);
    assert.equal(view.banner.defaultExpanded, true);
    assert.equal(view.dossiers.data.length, 0);
    assert.match(view.dossiers.status.failures[0].message, /npm run check:google -- --sign-in/);
    assert.match(view.tasks.status.failures[0].message, /npm run check:google -- --sign-in/);

    await upsertMood(db, { date: "2026-12-14", slot: "morning", value: 5 });
    view = await getTodayView(db, now);
    assert.equal(view.banner.today.morning, 5);
    assert.equal(view.banner.defaultExpanded, false);
    assert.equal(view.banner.history.length, 1);
  } finally {
    if (before === undefined) delete process.env.DIGEST_SECRETS_FILE;
    else process.env.DIGEST_SECRETS_FILE = before;
    await cleanup();
  }
});
