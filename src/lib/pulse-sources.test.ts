import { test } from "node:test";
import assert from "node:assert/strict";
import { hiddenRows } from "./pulse-sources.ts";
import { buildPulse } from "../services/pulse.ts";
import { tempDb } from "../../test/db.ts";

test("a failed source hides its own rows only, using the names the service writes", async () => {
  assert.deepEqual(hiddenRows([]), { sessions: false, commits: false });
  const t = await tempDb();
  try {
    const boom = async () => { throw new Error("down"); };
    const ok = { anthropicToday: async () => null as never, sessions: boom, commits: boom };
    const { failures } = await buildPulse(t.db, new Date(2026, 11, 16, 10), { ...ok, anthropicToday: async () => ({ costUsd: 0, tokens: 0 }) });
    assert.deepEqual(hiddenRows(failures), { sessions: true, commits: true });
    assert.deepEqual(hiddenRows([failures[0]]).commits, failures[0].source === "GitHub");
    assert.deepEqual(hiddenRows([{ source: "the Anthropic Admin API" }]), { sessions: false, commits: false });
  } finally {
    await t.cleanup();
  }
});
