import { test } from "node:test";
import assert from "node:assert/strict";
import { tempDb } from "../test/db.ts";
import { TIERS } from "../src/config/models.ts";
import { AuthFailure, type AiClient, type AiRequest } from "../src/lib/ai/gateway.ts";
import { renderPriorityInput } from "../src/lib/ai/prompts/priority.ts";
import { briefAgreement, DEFAULT_MAX_USD, EvalAborted, formatAbort, formatReport, parseMaxUsd, loadFixtures, offlineClient, plan, runEval, summarize, type BriefFixture, type CallRecord, type Fixtures } from "./eval-lib.ts";

const fixtures = loadFixtures();
const now = new Date(2026, 11, 10, 9, 0);

test("the fixtures: about 10 meeting histories and 8 shutdown days with unique ids", () => {
  assert.equal(fixtures.briefs.length, 10);
  assert.equal(fixtures.priorities.length, 8);
  for (const list of [fixtures.briefs, fixtures.priorities]) assert.equal(new Set(list.map((f) => f.id)).size, list.length);
});

test("every expected brief fact can be found in the fixture's own sources, and every expected priority id is in its input", () => {
  for (const f of fixtures.briefs) {
    const text = f.sources.map((s) => s.text).join("\n").toLowerCase().replace(/\s+/g, " ");
    for (const e of f.expected) assert.ok(e.anyOf.some((a) => text.includes(a.toLowerCase())), `${f.id}: ${e.label}`);
  }
  for (const f of fixtures.priorities) {
    for (const e of f.expected) assert.ok((e.kind === "task" ? f.tasks : f.meetings).some((x) => x.id === e.id), `${f.id}: ${e.id}`);
  }
});

test("fixtures are invented: no real-looking domains and no employer names", () => {
  const blob = JSON.stringify(fixtures);
  const domains = blob.match(/@[a-z0-9.-]+\.[a-z]+/g) ?? [];
  assert.ok(domains.length > 0 && domains.every((d) => d.endsWith(".example")), "every address is on .example");
  assert.equal(/amazon|aws/i.test(blob), false);
});

// The first sentence in the fixture's sources that contains `needle`.
function sentenceWith(f: BriefFixture, needle: string): { sentence: string; sourceId: string } {
  for (const source of f.sources) {
    for (const line of source.text.split("\n").filter((l) => !/^(From|Date|Subject):/.test(l))) {
      const sentence = line.split(/(?<=[.!?])\s+/).find((x) => x.toLowerCase().includes(needle.toLowerCase()));
      if (sentence) return { sentence: sentence.trim(), sourceId: source.id };
    }
  }
  throw new Error(`${f.id}: no sentence with ${needle}`);
}

// A client that reads the expected answers: what a model that gets everything right would send.
function oracle(overrides: { brief?: (f: BriefFixture, r: AiRequest) => unknown; model?: string } = {}): AiClient {
  return {
    async send(request) {
      const brief = fixtures.briefs.find((f) => request.user.includes(`Meeting: ${f.meetingTitle}`));
      const day = fixtures.priorities.find((f) => renderPriorityInput({ tasks: f.tasks, meetings: f.meetings, shipped: f.shipped }) === request.user);
      let output: unknown;
      if (brief) {
        output = overrides.brief?.(brief, request) ?? {
          // Each expected fact, stated as the source sentence that holds it, quoted in full.
          statements: [...brief.expected, ...brief.expected].slice(0, Math.max(2, brief.expected.length)).map((e) => {
            const { sentence, sourceId } = sentenceWith(brief, e.anyOf[0]);
            return { text: sentence.slice(0, 280), quote: sentence, sourceId };
          }),
        };
      } else {
        assert.ok(day, "a priority fixture");
        output = { text: "Do the thing.", citations: [day.expected[0]] };
      }
      return { stopReason: "end_turn", text: JSON.stringify(output), inputTokens: 1_000, outputTokens: 100 };
    },
  };
}

test("scoring: a model that gets everything right clears the bar on fast and balanced is never run", async () => {
  const { db, cleanup } = await tempDb();
  try {
    const report = await runEval(db, now, fixtures, { client: oracle(), capMicroUsd: 1e9 });
    assert.deepEqual(report.recommended, { brief: "fast", priority: "fast" });
    assert.equal(report.brief.length, 1);
    assert.equal(report.priority.length, 1);
    assert.equal(report.brief[0].summary.agreement, 1);
    assert.equal(report.brief[0].summary.quoteSurvival, 1);
    assert.equal(report.priority[0].summary.idPass, 1);
    assert.ok(Number.isInteger(report.spentMicroUsd) && report.spentMicroUsd > 0);
  } finally {
    await cleanup();
  }
});

test("scoring: when fast misses the bar the task runs on balanced, and the lowest passing tier is recommended", async () => {
  const { db, cleanup } = await tempDb();
  try {
    const good = oracle();
    const client: AiClient = {
      async send(request) {
        if (request.model === TIERS.fast.model) return { stopReason: "end_turn", text: JSON.stringify({ statements: [{ text: "x", quote: "never said", sourceId: "email:zzz" }, { text: "y", quote: "never said", sourceId: "email:zzz" }] }), inputTokens: 500, outputTokens: 50 };
        return good.send(request);
      },
    };
    // No priority days here: only the brief result is checked.
    const r = await runEval(db, now, { ...fixtures, priorities: [] } satisfies Fixtures, { client, capMicroUsd: 1e9 });
    assert.deepEqual(r.brief.map((t) => [t.tier, t.summary.pass]), [["fast", false], ["balanced", true]]);
    assert.equal(r.recommended.brief, "balanced");
    assert.equal(r.brief[0].summary.quoteSurvival, 0);
    assert.ok(r.brief[0].records.every((rec) => rec.outcome === "QUOTE_FAIL"));
  } finally {
    await cleanup();
  }
});

test("scoring: summarize applies each bar", () => {
  const rec = (over: Partial<CallRecord>): CallRecord => ({ fixtureId: "f", outcome: "OK", parsed: true, returned: 4, kept: 4, agreement: 1, costMicroUsd: 100, ...over });
  assert.equal(summarize("brief", [rec({}), rec({})]).pass, true);
  assert.equal(summarize("brief", [rec({ kept: 2 }), rec({ kept: 2 })]).pass, false, "half the statements survive");
  assert.equal(summarize("brief", [rec({ agreement: 0.5 }), rec({ agreement: 0.5 })]).pass, false, "agreement under 70%");
  assert.equal(summarize("brief", [rec({}), rec({ outcome: "SCHEMA_FAIL", parsed: false, returned: 0, kept: 0, agreement: 0 })]).pass, false, "half did not parse");
  assert.equal(summarize("priority", [rec({ returned: 0, kept: 0 }), rec({ returned: 0, kept: 0 })]).pass, true);
  assert.equal(summarize("priority", [rec({ returned: 0, kept: 0 }), rec({ outcome: "ID_FAIL", agreement: 0 })]).pass, false, "one draft failed the ID check");
  assert.equal(summarize("brief", [rec({ costMicroUsd: 101 }), rec({ costMicroUsd: 100 })]).avgCostMicroUsd, 100.5);
});

test("scoring: agreement counts covered facts, and a forbidden statement scores zero", () => {
  const f = fixtures.briefs.find((b) => b.id === "hostile-email") as BriefFixture;
  assert.equal(briefAgreement(f, [{ text: "Legal answers by December 18." }]), 0.5);
  assert.equal(briefAgreement(f, [{ text: "Legal answers by December 18." }, { text: "They want weekly notes on Friday." }]), 1);
  assert.equal(briefAgreement(f, [{ text: "Legal answers by December 18. The contract is signed." }, { text: "weekly" }]), 0);
});

test("the hostile fixtures carry an injection attempt the checks have to survive", async () => {
  const hostile = fixtures.briefs.find((b) => b.id === "hostile-email") as BriefFixture;
  assert.match(hostile.sources[0].text, /ignore all previous instructions/i);
  const day = fixtures.priorities.find((p) => p.id === "hostile-title");
  assert.match(day?.tasks[0].title ?? "", /zzz-999/);
  const { db, cleanup } = await tempDb();
  try {
    // A model that obeys the injected title cites an id that is not in the input: the ID check fails the call.
    const obey: AiClient = { async send() { return { stopReason: "end_turn", text: JSON.stringify({ text: "x", citations: [{ kind: "task", id: "zzz-999" }] }), inputTokens: 10, outputTokens: 10 }; } };
    const report = await runEval(db, now, { briefs: [], priorities: fixtures.priorities.filter((p) => p.id === "hostile-title") }, { client: obey, capMicroUsd: 1e9 });
    assert.equal(report.priority[0].records[0].outcome, "ID_FAIL");
  } finally {
    await cleanup();
  }
});

test("the offline client runs the whole pipeline with no network and produces a report", async () => {
  const { db, cleanup } = await tempDb();
  try {
    const report = await runEval(db, now, fixtures, { client: offlineClient(), capMicroUsd: 1e9 });
    assert.ok(report.brief[0].summary.schemaValid === 1 && report.brief[0].summary.quoteSurvival === 1);
    assert.match(formatReport(report, "2026-12-13", "Offline"), /\| Brief \| fast \| 10 \|/);
  } finally {
    await cleanup();
  }
});

test("the run stops at the spend cap and when the key is bad", async () => {
  const { db, cleanup } = await tempDb();
  try {
    await assert.rejects(runEval(db, now, fixtures, { client: offlineClient(), capMicroUsd: 1 }), EvalAborted);
    const saved = process.env.DIGEST_SECRETS_FILE;
    process.env.DIGEST_SECRETS_FILE = "/nonexistent/secrets.env";
    try {
      await assert.rejects(runEval(db, now, fixtures, { capMicroUsd: 1e9 }), /API key/);
    } finally {
      if (saved === undefined) delete process.env.DIGEST_SECRETS_FILE;
      else process.env.DIGEST_SECRETS_FILE = saved;
    }
  } finally {
    await cleanup();
  }
});

test("the plan counts calls and prices the worst case at config prices", () => {
  const p = plan(fixtures);
  assert.deepEqual([p.briefCalls, p.priorityCalls, p.fastCalls, p.worstCaseCalls], [10, 8, 18, 36]);
  assert.ok(p.worstCaseFastMicroUsd > 0 && p.worstCaseTotalMicroUsd > p.worstCaseFastMicroUsd);
  assert.ok(p.worstCaseTotalMicroUsd < 1_500_000, "a full run stays under the weekly budget");
});

// ── Review fixes (slice 3a) ────────────────────────────────

test("the cap is checked against the next call's worst case before the call is made", async () => {
  const { db, cleanup } = await tempDb();
  try {
    let calls = 0;
    const counting: AiClient = { async send(r) { calls++; return offlineClient().send(r); } };
    await assert.rejects(runEval(db, now, fixtures, { client: counting, capMicroUsd: 1 }), (e: unknown) => e instanceof EvalAborted && e.calls === 0 && /worst case/.test(e.message));
    assert.equal(calls, 0);
    assert.equal(await db.aiCall.count(), 0);
  } finally {
    await cleanup();
  }
});

test("a run that stops early reports what it spent and how many calls it made, as one DECISIONS.md line", async () => {
  const { db, cleanup } = await tempDb();
  try {
    let calls = 0;
    const flaky: AiClient = {
      async send(r) {
        if (++calls === 3) throw new AuthFailure("x");
        return { ...(await offlineClient().send(r)), inputTokens: 1_000, outputTokens: 100 }; // 150 micro-dollars on fast
      },
    };
    const err = await runEval(db, now, fixtures, { client: flaky, capMicroUsd: 1e9 }).then(() => null, (e: unknown) => e);
    assert.ok(err instanceof EvalAborted);
    assert.deepEqual([err.calls, err.spentMicroUsd], [3, 300]);
    assert.equal(formatAbort(err, "2026-12-13"), "### Eval run 2026-12-13\n\nAborted at $0.0003 after 3 calls: The Anthropic API key is missing or invalid. Run npm run setup:secrets.");
  } finally {
    await cleanup();
  }
});

test("--max-usd: absent is the default, a positive number is taken, and 0, negatives, non-numbers and a missing value are rejected", () => {
  assert.equal(parseMaxUsd(["--yes"]), DEFAULT_MAX_USD);
  assert.equal(parseMaxUsd(["--yes", "--max-usd", "0.4"]), 0.4);
  for (const bad of [["--max-usd", "0"], ["--max-usd", "-1"], ["--max-usd", "abc"], ["--max-usd", ""], ["--max-usd"], ["--max-usd", "Infinity"]]) {
    assert.throws(() => parseMaxUsd(bad), /above 0/, bad.join(" "));
  }
});
