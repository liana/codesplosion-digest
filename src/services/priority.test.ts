import { test } from "node:test";
import assert from "node:assert/strict";
import { tempDb } from "../../test/db.ts";
import { acceptPriority, getPrioritySection } from "./priority.ts";

test("nothing is saved until accepted; accepting for tomorrow shows on tomorrow's card with acceptedAt set", async () => {
  const { db, cleanup } = await tempDb();
  try {
    const evening = new Date(2026, 11, 14, 16, 45);
    const morning = new Date(2026, 11, 15, 8, 0);
    assert.equal((await getPrioritySection(db, morning)).data.text, null);
    assert.equal(await db.priority.count(), 0);

    await acceptPriority(db, "2026-12-15", "  Send the revised SOW  ", evening);
    const section = await getPrioritySection(db, morning);
    assert.equal(section.data.forDate, "2026-12-15");
    assert.equal(section.data.text, "Send the revised SOW");
    assert.equal(section.data.acceptedAt, evening.toISOString());
    assert.equal(section.data.draft, null);
    assert.equal((await getPrioritySection(db, evening)).data.text, null); // tonight's own day is unaffected
  } finally {
    await cleanup();
  }
});

test("editing the next morning changes the text and keeps the first acceptedAt; blank text is refused", async () => {
  const { db, cleanup } = await tempDb();
  try {
    const evening = new Date(2026, 11, 14, 16, 45);
    await acceptPriority(db, "2026-12-15", "First", evening);
    await acceptPriority(db, "2026-12-15", "Second", new Date(2026, 11, 15, 8, 5));
    const section = await getPrioritySection(db, new Date(2026, 11, 15, 9, 0));
    assert.equal(section.data.text, "Second");
    assert.equal(section.data.acceptedAt, evening.toISOString());
    await assert.rejects(acceptPriority(db, "2026-12-15", "   ", evening));
  } finally {
    await cleanup();
  }
});
