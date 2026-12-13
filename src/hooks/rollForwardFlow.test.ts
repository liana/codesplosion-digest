import { test } from "node:test";
import assert from "node:assert/strict";
import { ROLL_FORWARD_FAILED, runRollForward } from "./rollForwardFlow.ts";

test("a failed roll-forward still refreshes, and says some tasks didn't move", async () => {
  let refreshed = 0;
  const out = await runRollForward(async () => ({ ok: false, message: "Google Tasks answered 500." }), async () => void refreshed++);
  assert.equal(refreshed, 1);
  assert.deepEqual(out, { ok: false, error: "Some tasks didn't move. Try again." });
  assert.equal(ROLL_FORWARD_FAILED, "Some tasks didn't move. Try again.");
});

test("a successful roll-forward refreshes and has no error", async () => {
  let refreshed = 0;
  assert.deepEqual(await runRollForward(async () => ({ ok: true, data: {} }), async () => void refreshed++), { ok: true, error: null });
  assert.equal(refreshed, 1);
});
