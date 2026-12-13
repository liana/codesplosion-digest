import { test } from "node:test";
import assert from "node:assert/strict";
import { tempDb } from "../../test/db.ts";
import { PulseView } from "../contracts/views.ts";
import { buildPulse, refreshPulseWith, type PulseSources } from "./pulse.ts";

const NOW = new Date(2026, 11, 16, 10, 0); // Wednesday; the week began Monday Dec 14
const sessions = { over150k: 1, over200k: 0, largest: { project: "portal", tokens: 160_000 }, byProjectDay: [] };
const good: PulseSources = {
  anthropicToday: async () => ({ costUsd: 1.25, tokens: 900 }),
  sessions: async () => ({ summary: sessions, skipped: 0 }),
  commits: async () => [{ repo: "alpha", sha: "abc1234", message: "Do it", url: "https://git.example/abc1234", at: NOW.toISOString() }],
};
const boom = async () => { throw new Error("down"); };

test("with no AiCall rows, spend is $0.00 against the cap and every source shows", async () => {
  const t = await tempDb();
  try {
    const { data, failures } = await buildPulse(t.db, NOW, good);
    PulseView.parse(data);
    assert.equal(data.week.spentUsd, 0);
    assert.equal(data.week.capUsd, 1.5);
    assert.equal(data.week.startsOn, "2026-12-14");
    assert.deepEqual(data.week.byTier.map((b) => [b.tier, b.usd, b.calls]), [["FAST", 0, 0], ["BALANCED", 0, 0]]);
    assert.equal(data.anthropicToday?.costUsd, 1.25);
    assert.equal(data.commits.length, 1);
    assert.deepEqual(failures, []);
  } finally {
    await t.cleanup();
  }
});

test("week spend converts micro-dollars to dollars by tier and ignores last week", async () => {
  const t = await tempDb();
  try {
    const row = (tier: "FAST" | "BALANCED", costMicroUsd: number, createdAt: Date) => ({ tier, costMicroUsd, createdAt, task: "DOSSIER_BRIEF" as const, model: "m", effort: "low", promptVersion: "v1", inputHash: "h", outcome: "OK" as const });
    await t.db.aiCall.create({ data: row("FAST", 100_000, new Date(2026, 11, 15, 9)) });
    await t.db.aiCall.create({ data: row("BALANCED", 310_000, new Date(2026, 11, 16, 9)) });
    await t.db.aiCall.create({ data: row("BALANCED", 900_000, new Date(2026, 11, 13, 9)) });
    const { data } = await buildPulse(t.db, NOW, good);
    assert.equal(data.week.spentUsd, 0.41);
    assert.deepEqual(data.week.byTier.map((b) => [b.tier, b.usd, b.calls]), [["FAST", 0.1, 1], ["BALANCED", 0.31, 1]]);
  } finally {
    await t.cleanup();
  }
});

test("one failing source leaves the others and is named", async () => {
  const t = await tempDb();
  try {
    const a = await buildPulse(t.db, NOW, { ...good, anthropicToday: boom });
    assert.equal(a.data.anthropicToday, null);
    assert.equal(a.data.commits.length, 1);
    assert.equal(a.data.sessions.over150k, 1);
    assert.deepEqual(a.failures.map((f) => f.source), ["the Anthropic Admin API"]);

    const b = await buildPulse(t.db, NOW, { ...good, commits: boom, sessions: boom });
    assert.deepEqual(b.data.commits, []);
    assert.equal(b.data.sessions.largest, null);
    assert.equal(b.data.anthropicToday?.tokens, 900);
    assert.deepEqual(b.failures.map((f) => f.source).sort(), ["GitHub", "your Claude Code logs"]);
  } finally {
    await t.cleanup();
  }
});

test("refresh records a PULSE run with its failures", async () => {
  const t = await tempDb();
  try {
    const s = await refreshPulseWith(t.db, NOW, { ...good, commits: boom });
    assert.equal(s.status.scope, "PULSE");
    assert.equal(s.status.failures.length, 1);
    const run = await t.db.refreshRun.findFirstOrThrow({ where: { scope: "PULSE" } });
    assert.ok(run.finishedAt);
    assert.equal((run.failures as unknown[]).length, 1);
  } finally {
    await t.cleanup();
  }
});

test("a throwing build records a failure in the run, then rethrows", async () => {
  const t = await tempDb();
  try {
    await assert.rejects(refreshPulseWith(t.db, NOW, { ...good, weekSpend: boom }), /down/);
    const run = await t.db.refreshRun.findFirstOrThrow({ where: { scope: "PULSE" } });
    assert.ok(run.finishedAt);
    assert.deepEqual(run.failures, [{ source: "the database", message: "Spend didn't load from the database." }]);
  } finally {
    await t.cleanup();
  }
});
