import { test } from "node:test";
import assert from "node:assert/strict";
import { tempDb } from "../db.ts";
import { saveShippedNote, shutdownNow } from "../../src/services/shutdown.ts";
import { at } from "./stub-client.ts";

const FRI = "2026-12-11";

test("shutting down records Day.shutdownAt for that date only", async () => {
  const t = await tempDb();
  try {
    const now = at(FRI, 15, 12);
    await shutdownNow(t.db, FRI, now);
    const day = await t.db.day.findUnique({ where: { date: FRI } });
    assert.equal(day?.shutdownAt?.getTime(), now.getTime());
    assert.equal(await t.db.day.count(), 1);
  } finally {
    await t.cleanup();
  }
});

test("shutting down keeps the note and roll-forward record already on the day", async () => {
  const t = await tempDb();
  try {
    const stamp = at(FRI, 16, 40);
    await t.db.day.create({ data: { date: FRI, shippedNote: "Sent the proposal", rolledForwardAt: stamp } });
    await shutdownNow(t.db, FRI, at(FRI, 16, 45));
    const day = await t.db.day.findUnique({ where: { date: FRI } });
    assert.equal(day?.shippedNote, "Sent the proposal");
    assert.equal(day?.rolledForwardAt?.getTime(), stamp.getTime());
    assert.ok(day?.shutdownAt);
  } finally {
    await t.cleanup();
  }
});

test("a shipped note saves, edits and clears with null; 280 characters is allowed", async () => {
  const t = await tempDb();
  try {
    await saveShippedNote(t.db, FRI, "Fixed the intake form");
    assert.equal((await t.db.day.findUnique({ where: { date: FRI } }))?.shippedNote, "Fixed the intake form");
    const max = "x".repeat(280);
    await saveShippedNote(t.db, FRI, max);
    assert.equal((await t.db.day.findUnique({ where: { date: FRI } }))?.shippedNote, max);
    await saveShippedNote(t.db, FRI, null);
    assert.equal((await t.db.day.findUnique({ where: { date: FRI } }))?.shippedNote, null);
  } finally {
    await t.cleanup();
  }
});

test("saving a note keeps an existing shutdown record", async () => {
  const t = await tempDb();
  try {
    const now = at(FRI, 16, 45);
    await shutdownNow(t.db, FRI, now);
    await saveShippedNote(t.db, FRI, "Wrote the report");
    const day = await t.db.day.findUnique({ where: { date: FRI } });
    assert.equal(day?.shutdownAt?.getTime(), now.getTime());
  } finally {
    await t.cleanup();
  }
});
