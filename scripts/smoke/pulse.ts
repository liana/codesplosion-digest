// Slice 5: the Pulse card on stubbed Anthropic and GitHub responses and fixture session logs.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import type { SmokeContext } from "./context.ts";
import { materializeSessionLogs, SENTINEL } from "../../test/fixtures/session-logs/materialize.ts";

// This module loads before the server starts, so the server inherits the fixture log folder and never reads real logs.
const logs = fs.mkdtempSync(path.join(os.tmpdir(), "digest-smoke-logs-"));
materializeSessionLogs(logs, new Date());
process.env.DIGEST_SESSION_LOGS_DIR = logs;
process.on("exit", () => fs.rmSync(logs, { recursive: true, force: true }));

export async function pulse(ctx: SmokeContext) {
  const { page, context } = await ctx.open(ctx.at(10, 0));
  try {
    ctx.step("Pulse shows spend, Anthropic today, session sizes and commits");
    const card = page.locator("#pulse");
    await card.waitFor();
    await card.getByText("$0.00 of $1.50 AI budget").waitFor();
    await card.getByText("$6.12 · 5K tokens").waitFor(); // 4,600 tokens rounds to 5K
    const text = (await card.textContent()) ?? "";
    assert.match(text, /Sessions past 150K\s*2/);
    assert.match(text, /Sessions past 200K\s*1/);
    assert.match(text, /Largest session\s*portal · 210K/);
    assert.match(text, /Commits today\s*2/);
    await card.getByRole("link", { name: "Split export into its own job" }).waitFor();
    assert.equal(await card.getByText("Longer body that is never shown").count(), 0);
    assert.equal(await card.getByText("couldn't load").count() + (await card.getByText("didn't load").count()), 0);
    assert.ok(!(await page.content()).includes(SENTINEL), "session log content never reaches the page");
    ctx.ok();
  } finally {
    await context.close();
  }
}
