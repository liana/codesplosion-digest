import { test } from "node:test";
import assert from "node:assert/strict";
import { tempDb } from "../db.ts";
import { acceptPriority, getPrioritySection } from "../../src/services/priority.ts";
import { at } from "./stub-client.ts";

const FRI = "2026-12-11";
const MON = "2026-12-14";

test("an accepted priority is saved for forDate with acceptedAt set", async () => {
  const t = await tempDb();
  try {
    const now = at(FRI, 16, 45);
    await acceptPriority(t.db, MON, "Finish the intake workflow spec", now);
    const row = await t.db.priority.findUnique({ where: { forDate: MON } });
    assert.equal(row?.text, "Finish the intake workflow spec");
    assert.equal(row?.acceptedAt?.getTime(), now.getTime());
    assert.equal(await t.db.priority.findUnique({ where: { forDate: FRI } }), null);
  } finally {
    await t.cleanup();
  }
});

test("the morning section reads back the priority chosen the night before", async () => {
  const t = await tempDb();
  try {
    const now = at(FRI, 16, 45);
    await acceptPriority(t.db, MON, "Finish the intake workflow spec", now);
    const section = await getPrioritySection(t.db, at(MON, 8, 30));
    assert.equal(section.data.forDate, MON);
    assert.equal(section.data.text, "Finish the intake workflow spec");
    assert.equal(Date.parse(section.data.acceptedAt ?? ""), now.getTime());
  } finally {
    await t.cleanup();
  }
});

test("a morning with no accepted priority shows an empty one for that day", async () => {
  const t = await tempDb();
  try {
    await acceptPriority(t.db, MON, "Something for Monday", at(FRI, 16, 45));
    const section = await getPrioritySection(t.db, at("2026-12-15", 8, 30));
    assert.equal(section.data.forDate, "2026-12-15");
    assert.equal(section.data.text, null);
    assert.equal(section.data.acceptedAt, null);
  } finally {
    await t.cleanup();
  }
});

test("accepting again for the same day replaces the text and keeps the first acceptedAt", async () => {
  const t = await tempDb();
  try {
    await acceptPriority(t.db, MON, "First idea", at(FRI, 16, 40));
    const later = at(FRI, 16, 50);
    await acceptPriority(t.db, MON, "Better idea", later);
    assert.equal(await t.db.priority.count({ where: { forDate: MON } }), 1);
    const row = await t.db.priority.findUnique({ where: { forDate: MON } });
    assert.equal(row?.text, "Better idea");
    // The KPI counts when the priority was first chosen, so an edit keeps the first acceptedAt.
    assert.equal(row?.acceptedAt?.getTime(), at(FRI, 16, 40).getTime());
    assert.ok(later > (row?.acceptedAt ?? later));
  } finally {
    await t.cleanup();
  }
});
