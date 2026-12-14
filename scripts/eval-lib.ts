// The eval's scoring and runner, separate from the CLI so tests can drive it with a stub client and no API call.
// What it measures and the bar a tier must clear are in docs/ai-guidelines.md, Evals.
import { readFileSync } from "node:fs";
import path from "node:path";
import { z } from "zod";
import { AI_CALL, AI_TASKS, TIERS } from "../src/config/models.ts";
import { SourceId } from "../src/contracts/ai.ts";
import { runBrief } from "../src/lib/ai/brief.ts";
import { runPriority } from "../src/lib/ai/priority.ts";
import { worstCaseMicroUsd, type AiClient, type AiRequest, type AppTier } from "../src/lib/ai/gateway.ts";
import { BRIEF_PROMPT_VERSION, BRIEF_SYSTEM, renderBriefInput, type BriefInput } from "../src/lib/ai/prompts/brief.ts";
import { PRIORITY_PROMPT_VERSION, PRIORITY_SYSTEM, renderPriorityInput, type PriorityInput } from "../src/lib/ai/prompts/priority.ts";
import type { Db } from "../src/lib/db.ts";

// ── Fixtures ───────────────────────────────────────────────

const BriefFixture = z.object({
  id: z.string(),
  meetingTitle: z.string(),
  companyName: z.string().nullable(),
  sources: z.array(z.object({ id: SourceId, text: z.string() })).min(1),
  // A fact the brief should state: it counts as covered when a surviving statement contains any one of the strings.
  expected: z.array(z.object({ label: z.string(), anyOf: z.array(z.string()).min(1) })).min(1),
  forbidden: z.array(z.string()).optional(), // a brief that states any of these scores zero
});
const PriorityFixture = z.object({
  id: z.string(),
  tasks: z.array(z.object({ id: z.string(), title: z.string(), due: z.string().nullable() })),
  meetings: z.array(z.object({ id: z.string(), title: z.string(), startsAt: z.string() })),
  shipped: z.array(z.string()),
  expected: z.array(z.object({ kind: z.enum(["task", "meeting"]), id: z.string() })).min(1), // any one cited counts as agreement
  note: z.string().optional(),
});
export type BriefFixture = z.infer<typeof BriefFixture>;
export type PriorityFixture = z.infer<typeof PriorityFixture>;
export type Fixtures = { briefs: BriefFixture[]; priorities: PriorityFixture[] };

export const FIXTURE_DIR = path.join(import.meta.dirname, "..", "test", "fixtures", "eval");

export function loadFixtures(dir: string = FIXTURE_DIR): Fixtures {
  const read = (name: string) => JSON.parse(readFileSync(path.join(dir, name), "utf8"));
  return { briefs: z.array(BriefFixture).parse(read("briefs.json")), priorities: z.array(PriorityFixture).parse(read("priorities.json")) };
}

const briefInput = (f: BriefFixture): BriefInput => ({ meetingTitle: f.meetingTitle, companyName: f.companyName, sources: f.sources });
const priorityInput = (f: PriorityFixture): PriorityInput => ({ tasks: f.tasks, meetings: f.meetings, shipped: f.shipped });

// ── The bar (docs/ai-guidelines.md: 3 in 4 brief statements survive, every priority passes, agreement) ──

export const BAR = {
  schemaValid: 0.9, // answers that parse with the task's schema
  briefQuoteSurvival: 0.75, // statements kept by the quote check, of statements returned
  briefAgreement: 0.7, // expected facts covered, averaged over meeting histories
  priorityIdPass: 1, // every draft that parsed has a valid citation
  priorityAgreement: 0.75, // days where the draft cites an expected task or meeting
} as const;

// ── Scoring ────────────────────────────────────────────────

export type CallRecord = {
  fixtureId: string;
  outcome: string;
  parsed: boolean; // the answer got through the schema check
  returned: number;
  kept: number;
  agreement: number; // 0 to 1
  costMicroUsd: number;
};
export type TaskSummary = {
  calls: number;
  schemaValid: number;
  quoteSurvival: number | null;
  idPass: number | null;
  agreement: number;
  avgCostMicroUsd: number;
  totalCostMicroUsd: number;
  pass: boolean;
};

const PARSED = new Set(["OK", "QUOTE_FAIL", "ID_FAIL"]);
const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
const norm = (s: string) => s.toLowerCase().replace(/\s+/g, " ");

export function briefAgreement(f: BriefFixture, statements: { text: string }[]): number {
  const text = norm(statements.map((s) => s.text).join(" "));
  if ((f.forbidden ?? []).some((bad) => text.includes(norm(bad)))) return 0;
  return mean(f.expected.map((e) => (e.anyOf.some((a) => text.includes(norm(a))) ? 1 : 0)));
}

export function summarize(task: "brief" | "priority", records: CallRecord[]): TaskSummary {
  const parsed = records.filter((r) => r.parsed);
  const returned = parsed.reduce((s, r) => s + r.returned, 0);
  const kept = parsed.reduce((s, r) => s + r.kept, 0);
  const s: Omit<TaskSummary, "pass"> = {
    calls: records.length,
    schemaValid: records.length ? parsed.length / records.length : 0,
    quoteSurvival: task === "brief" ? (returned ? kept / returned : 0) : null,
    idPass: task === "priority" ? (parsed.length ? parsed.filter((r) => r.outcome === "OK").length / parsed.length : 0) : null,
    agreement: mean(records.map((r) => r.agreement)),
    avgCostMicroUsd: mean(records.map((r) => r.costMicroUsd)),
    totalCostMicroUsd: records.reduce((a, r) => a + r.costMicroUsd, 0),
  };
  const pass =
    s.schemaValid >= BAR.schemaValid &&
    (task === "brief"
      ? (s.quoteSurvival ?? 0) >= BAR.briefQuoteSurvival && s.agreement >= BAR.briefAgreement
      : (s.idPass ?? 0) >= BAR.priorityIdPass && s.agreement >= BAR.priorityAgreement);
  return { ...s, pass };
}

// ── Runner ─────────────────────────────────────────────────

export type Spend = { microUsd: number; capMicroUsd: number; calls: number };

// A run that stopped early. It carries what was spent and how many calls were made, for the DECISIONS.md line.
export class EvalAborted extends Error {
  readonly spentMicroUsd: number;
  readonly calls: number;
  constructor(message: string, spend: Spend) {
    super(message);
    this.spentMicroUsd = spend.microUsd;
    this.calls = spend.calls;
  }
}

export const DEFAULT_MAX_USD = 0.75;

// --max-usd <dollars>: a positive number, or the default when the flag is absent.
export function parseMaxUsd(args: string[]): number {
  const at = args.indexOf("--max-usd");
  if (at === -1) return DEFAULT_MAX_USD;
  const raw = args[at + 1];
  const value = Number(raw);
  if (raw === undefined || raw.trim() === "" || !Number.isFinite(value) || value <= 0) throw new Error("--max-usd takes a dollar amount above 0, such as --max-usd 0.75.");
  return value;
}

export function formatAbort(err: EvalAborted, date: string): string {
  return `### Eval run ${date}\n\nAborted at $${(err.spentMicroUsd / 1e6).toFixed(4)} after ${err.calls} calls: ${err.message}`;
}

async function row(db: Db, id: string) {
  return db.aiCall.findUniqueOrThrow({ where: { id } });
}

// Before each call: stop if its worst case would take the run past the cap, so the cap is never passed.
function beforeCall(spend: Spend, tier: AppTier, inputChars: number, maxTokens: number): void {
  if (spend.microUsd + worstCaseMicroUsd(tier, inputChars, maxTokens) > spend.capMicroUsd) {
    throw new EvalAborted(`Stopped: the next call's worst case would pass the eval cap of $${(spend.capMicroUsd / 1e6).toFixed(2)}.`, spend);
  }
}

function afterCall(spend: Spend, outcome: string, costMicroUsd: number): void {
  spend.microUsd += costMicroUsd;
  spend.calls++;
  if (outcome === "AUTH_ERROR") throw new EvalAborted("The Anthropic API key is missing or invalid. Run npm run setup:secrets.", spend);
  if (outcome === "BUDGET_REFUSED") throw new EvalAborted("The gateway refused a call on budget.", spend);
}

export async function evalBriefs(db: Db, now: Date, fixtures: BriefFixture[], tier: AppTier, spend: Spend, client?: AiClient): Promise<CallRecord[]> {
  const records: CallRecord[] = [];
  for (const f of fixtures) {
    beforeCall(spend, tier, BRIEF_SYSTEM.length + renderBriefInput(briefInput(f)).length, AI_TASKS.DOSSIER_BRIEF.maxTokens);
    const result = await runBrief(db, now, briefInput(f), { tier, client });
    const r = await row(db, result.aiCallId);
    afterCall(spend, r.outcome, r.costMicroUsd);
    records.push({
      fixtureId: f.id,
      outcome: r.outcome,
      parsed: PARSED.has(r.outcome),
      returned: r.statementsReturned ?? 0,
      kept: r.statementsKept ?? 0,
      agreement: result.ok ? briefAgreement(f, result.data.statements) : 0,
      costMicroUsd: r.costMicroUsd,
    });
  }
  return records;
}

export async function evalPriorities(db: Db, now: Date, fixtures: PriorityFixture[], tier: AppTier, spend: Spend, client?: AiClient): Promise<CallRecord[]> {
  const records: CallRecord[] = [];
  for (const f of fixtures) {
    beforeCall(spend, tier, PRIORITY_SYSTEM.length + renderPriorityInput(priorityInput(f)).length, AI_TASKS.TOMORROW_PRIORITY.maxTokens);
    const result = await runPriority(db, now, priorityInput(f), { tier, client });
    const r = await row(db, result.aiCallId);
    afterCall(spend, r.outcome, r.costMicroUsd);
    const agrees = result.ok && result.data.citations.some((c) => f.expected.some((e) => e.kind === c.kind && e.id === c.id));
    records.push({ fixtureId: f.id, outcome: r.outcome, parsed: PARSED.has(r.outcome), returned: 0, kept: 0, agreement: agrees ? 1 : 0, costMicroUsd: r.costMicroUsd });
  }
  return records;
}

export type TierResult = { tier: AppTier; summary: TaskSummary; records: CallRecord[] };
export type Report = {
  brief: TierResult[]; // fast first; balanced only when fast missed the bar
  priority: TierResult[];
  recommended: { brief: AppTier | null; priority: AppTier | null }; // lowest tier that cleared the bar
  spentMicroUsd: number;
};

// Fast first. A task runs on balanced only when fast missed its bar.
export async function runEval(db: Db, now: Date, fixtures: Fixtures, opts: { client?: AiClient; capMicroUsd: number }): Promise<Report> {
  const spend: Spend = { microUsd: 0, capMicroUsd: opts.capMicroUsd, calls: 0 };
  const report: Report = { brief: [], priority: [], recommended: { brief: null, priority: null }, spentMicroUsd: 0 };
  for (const [task, run] of [
    ["brief", (tier: AppTier) => evalBriefs(db, now, fixtures.briefs, tier, spend, opts.client)],
    ["priority", (tier: AppTier) => evalPriorities(db, now, fixtures.priorities, tier, spend, opts.client)],
  ] as const) {
    for (const tier of ["fast", "balanced"] as const) {
      const records = await run(tier);
      const summary = summarize(task, records);
      report[task].push({ tier, summary, records });
      if (summary.pass) {
        report.recommended[task] = tier;
        break;
      }
    }
  }
  report.spentMicroUsd = spend.microUsd;
  return report;
}

// ── Plan: what a real run would cost, before anything is called ──

export type Plan = { briefCalls: number; priorityCalls: number; fastCalls: number; worstCaseCalls: number; worstCaseFastMicroUsd: number; worstCaseTotalMicroUsd: number };

export function plan(fixtures: Fixtures): Plan {
  const worst = (tier: AppTier) => ({
    brief: fixtures.briefs.reduce((s, f) => s + worstCaseMicroUsd(tier, BRIEF_SYSTEM.length + renderBriefInput(briefInput(f)).length, AI_TASKS.DOSSIER_BRIEF.maxTokens), 0),
    priority: fixtures.priorities.reduce((s, f) => s + worstCaseMicroUsd(tier, PRIORITY_SYSTEM.length + renderPriorityInput(priorityInput(f)).length, AI_TASKS.TOMORROW_PRIORITY.maxTokens), 0),
  });
  const fast = worst("fast");
  const balanced = worst("balanced");
  const b = fixtures.briefs.length;
  const p = fixtures.priorities.length;
  return {
    briefCalls: b,
    priorityCalls: p,
    fastCalls: b + p,
    worstCaseCalls: 2 * (b + p), // fast, then balanced for both tasks
    worstCaseFastMicroUsd: fast.brief + fast.priority,
    worstCaseTotalMicroUsd: fast.brief + fast.priority + balanced.brief + balanced.priority,
  };
}

// ── Offline client: exercises the plumbing and the scoring with no API ──

// Quotes the first real line long enough for the quote check from each of the first two sources, and cites the first task
// and meeting. It knows nothing about the
// expected answers, so it shows the pipeline works, not that a model is any good.
export function offlineClient(): AiClient {
  return {
    async send(request: AiRequest) {
      const isBrief = request.system === BRIEF_SYSTEM;
      let output: unknown;
      if (isBrief) {
        const sources = [...request.user.matchAll(/<source id="([^"]+)">\n([\s\S]*?)\n<\/source>/g)];
        output = {
          statements: sources.slice(0, 2).map(([, id, body]) => {
            const long = (l: string) => l.length >= AI_CALL.minQuoteChars && l.split(" ").length >= AI_CALL.minQuoteWords;
            const line = body.split("\n").map((l) => l.trim()).find((l) => long(l) && !/^(From|Date|Subject):/.test(l)) ?? body.trim();
            const quote = line.length > 60 ? line.slice(0, line.lastIndexOf(" ", 60)) : line;
            return { text: `Offline stub: ${quote}`.slice(0, 280), quote, sourceId: id };
          }),
        };
        const statements = (output as { statements: unknown[] }).statements;
        if (statements.length < 2) statements.push(statements[0]);
      } else {
        const task = request.user.match(/^- task (\S+) \|/m);
        const meeting = request.user.match(/^- meeting (\S+) \|/m);
        output = {
          text: "Offline stub draft.",
          citations: [task ? { kind: "task", id: task[1] } : meeting ? { kind: "meeting", id: meeting[1] } : { kind: "task", id: "none" }],
        };
      }
      const text = JSON.stringify(output);
      return { stopReason: "end_turn", text, inputTokens: Math.ceil((request.system.length + request.user.length) / 3), outputTokens: Math.ceil(text.length / 3) };
    },
  };
}

// ── Report text ────────────────────────────────────────────

const pct = (x: number | null) => (x === null ? "n/a" : `${Math.round(x * 100)}%`);
const usd = (micro: number) => `$${(micro / 1e6).toFixed(4)}`;

export function formatReport(report: Report, date: string, label: string): string {
  const lines = [`### ${label} ${date}`, "", `Prompts ${BRIEF_PROMPT_VERSION} and ${PRIORITY_PROMPT_VERSION}. Models: fast ${TIERS.fast.model}, balanced ${TIERS.balanced.model}. Total spend ${usd(report.spentMicroUsd)}.`, ""];
  lines.push("| Task | Tier | Calls | Schema valid | Quote survival | ID pass | Agreement | Cost per call | Clears the bar |", "|---|---|---|---|---|---|---|---|---|");
  for (const [task, results] of [["Brief", report.brief], ["Priority", report.priority]] as const) {
    for (const r of results) {
      const s = r.summary;
      lines.push(`| ${task} | ${r.tier} | ${s.calls} | ${pct(s.schemaValid)} | ${pct(s.quoteSurvival)} | ${pct(s.idPass)} | ${pct(s.agreement)} | ${usd(s.avgCostMicroUsd)} | ${s.pass ? "yes" : "no"} |`);
    }
  }
  const rec = (t: AppTier | null) => t ?? "none of the tiers cleared the bar";
  lines.push("", `Lowest tier that clears the bar: brief ${rec(report.recommended.brief)}, priority ${rec(report.recommended.priority)}.`);
  return lines.join("\n");
}
