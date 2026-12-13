// The AI gateway: the only module that imports @anthropic-ai/sdk. One request, no tools, structured output, then the task's
// own check, and exactly one AiCall row per call whatever happens (docs/ai-guidelines.md).
import Anthropic from "@anthropic-ai/sdk";
import { zodOutputFormat } from "@anthropic-ai/sdk/helpers/zod";
import { createHash } from "node:crypto";
import type { ZodType } from "zod";
import { AI_BUDGET, AI_CALL, AI_TASKS, TIERS, type AiTaskName, type Tier } from "../../config/models.ts";
import { getSecret } from "../secrets.ts";
import { weekSpend } from "../ai-spend.ts";
import type { Db } from "../db.ts";

export const API_KEY_SECRET = "ANTHROPIC_API_KEY";

export type AppTier = Exclude<Tier, "deep">;
export type FailureOutcome =
  | "BUDGET_REFUSED" | "API_ERROR" | "AUTH_ERROR" | "REFUSAL" | "MAX_TOKENS" | "SCHEMA_FAIL" | "QUOTE_FAIL" | "ID_FAIL";

// What the gateway sends and reads. A stub client implements just this; the real one wraps the SDK below.
export type AiRequest = {
  model: string;
  maxTokens: number;
  effort: "low" | "medium" | "high";
  system: string;
  user: string;
  schema: ZodType;
};
export type AiResponse = {
  stopReason: string | null;
  text: string | null; // the first text block, if any
  inputTokens: number;
  outputTokens: number;
};
export type AiClient = { send(request: AiRequest): Promise<AiResponse> };

// The failure kinds the gateway tells apart, so the log row and the caller agree on the outcome.
export class AuthFailure extends Error {}

export function makeSdk(apiKey: string, fetchImpl?: typeof fetch): Anthropic {
  return new Anthropic({ apiKey, timeout: AI_CALL.timeoutMs, maxRetries: AI_CALL.maxRetries, ...(fetchImpl ? { fetch: fetchImpl } : {}) });
}

export function sdkClient(apiKey: string, fetchImpl?: typeof fetch): AiClient {
  const client = makeSdk(apiKey, fetchImpl);
  return {
    async send(r) {
      // No tools, no sampling parameters and no thinking settings; effort always comes from config.
      let message;
      try {
        message = await client.messages.create({
          model: r.model,
          max_tokens: r.maxTokens,
          system: r.system,
          messages: [{ role: "user", content: r.user }],
          output_config: { effort: r.effort, format: zodOutputFormat(r.schema) },
        });
      } catch (err) {
        if (err instanceof Anthropic.AuthenticationError) throw new AuthFailure("Invalid API key.");
        throw err;
      }
      const text = message.content.find((b) => b.type === "text");
      return {
        stopReason: message.stop_reason,
        text: text && text.type === "text" ? text.text : null,
        inputTokens: message.usage.input_tokens,
        outputTokens: message.usage.output_tokens,
      };
    },
  };
}

// Integer micro-dollars. A token costs (price per million tokens) micro-dollars, so the sum needs no scaling.
// The small epsilon keeps float noise (0.1 * 3 = 0.30000000000000004) from rounding a whole number up.
export function costMicroUsd(tier: AppTier, inputTokens: number, outputTokens: number): number {
  const t = TIERS[tier];
  return Math.ceil(inputTokens * t.inputPerMTok + outputTokens * t.outputPerMTok - 1e-6);
}

// Worst case before a request: the input at one token per three characters plus every allowed output token.
export function worstCaseMicroUsd(tier: AppTier, inputChars: number, maxTokens: number): number {
  return costMicroUsd(tier, Math.ceil(inputChars / AI_CALL.charsPerTokenEstimate), maxTokens);
}

export function hashInput(task: AiTaskName, promptVersion: string, system: string, user: string): string {
  return createHash("sha256").update([task, promptVersion, system, user].join("\u0000")).digest("hex");
}

export type CheckResult<R> =
  | { ok: true; data: R; returned?: number; kept?: number }
  | { ok: false; outcome: "QUOTE_FAIL" | "ID_FAIL"; returned?: number; kept?: number };

export type CallOptions<S, R> = {
  db: Db;
  now: Date;
  task: AiTaskName;
  promptVersion: string;
  system: string;
  user: string;
  schema: ZodType<S>;
  check: (parsed: S) => CheckResult<R>; // gates 3 and 4, run on the parsed output
  tier?: AppTier; // evals compare tiers; app code leaves it to config
  client?: AiClient; // tests and evals inject a stub
};
export type CallResult<R> = { ok: true; data: R; aiCallId: string } | { ok: false; outcome: FailureOutcome; aiCallId: string };

export async function callAi<S, R>(o: CallOptions<S, R>): Promise<CallResult<R>> {
  const cfg = AI_TASKS[o.task];
  const tier: AppTier = o.tier ?? cfg.tier;
  const price = TIERS[tier];
  const inputHash = hashInput(o.task, o.promptVersion, o.system, o.user);
  const started = Date.now();

  const log = async (
    outcome: "OK" | FailureOutcome,
    extra: { inputTokens?: number; outputTokens?: number; returned?: number; kept?: number } = {},
  ) => {
    const inputTokens = extra.inputTokens ?? 0;
    const outputTokens = extra.outputTokens ?? 0;
    const row = await o.db.aiCall.create({
      data: {
        task: o.task,
        tier: tier === "fast" ? "FAST" : "BALANCED",
        model: price.model,
        effort: cfg.effort,
        promptVersion: o.promptVersion,
        inputHash,
        inputTokens,
        outputTokens,
        costMicroUsd: costMicroUsd(tier, inputTokens, outputTokens),
        latencyMs: outcome === "BUDGET_REFUSED" ? 0 : Date.now() - started,
        outcome,
        statementsReturned: extra.returned ?? null,
        statementsKept: extra.kept ?? null,
      },
    });
    return row.id;
  };
  const fail = async (outcome: FailureOutcome, extra?: Parameters<typeof log>[1]): Promise<CallResult<R>> => ({
    ok: false,
    outcome,
    aiCallId: await log(outcome, extra),
  });

  // Budget first, before any request. Input is never truncated to fit.
  const spent = (await weekSpend(o.db, o.now)).spentMicroUsd;
  const worst = worstCaseMicroUsd(tier, o.system.length + o.user.length, cfg.maxTokens);
  if (spent + worst > Math.round(AI_BUDGET.weeklyUsd * 1e6)) return fail("BUDGET_REFUSED");

  let client = o.client;
  if (!client) {
    const key = getSecret(API_KEY_SECRET);
    if (!key) return fail("AUTH_ERROR");
    client = sdkClient(key);
  }

  let response: AiResponse;
  try {
    response = await client.send({ model: price.model, maxTokens: cfg.maxTokens, effort: cfg.effort, system: o.system, user: o.user, schema: o.schema });
  } catch (err) {
    return fail(err instanceof AuthFailure ? "AUTH_ERROR" : "API_ERROR"); // the error text can carry request details, so it is not kept
  }
  const usage = { inputTokens: response.inputTokens, outputTokens: response.outputTokens };

  // Gate 1: a refusal or a cut-off answer is a failure and nothing is parsed.
  if (response.stopReason === "refusal") return fail("REFUSAL", usage);
  if (response.stopReason === "max_tokens") return fail("MAX_TOKENS", usage);

  // Gate 2: the Zod schema. A failure is a failure, with no second request.
  let parsed: S;
  try {
    if (response.stopReason !== "end_turn" || response.text === null) throw new Error("no complete answer");
    const result = o.schema.safeParse(JSON.parse(response.text));
    if (!result.success) throw new Error("schema");
    parsed = result.data;
  } catch {
    return fail("SCHEMA_FAIL", usage);
  }

  const checked = o.check(parsed);
  if (!checked.ok) return fail(checked.outcome, { ...usage, returned: checked.returned, kept: checked.kept });
  return { ok: true, data: checked.data, aiCallId: await log("OK", { ...usage, returned: checked.returned, kept: checked.kept }) };
}
