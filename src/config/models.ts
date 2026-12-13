// The tier map: the only place a model ID or price appears (build plan, Model tiers). When a model ships or a price
// changes, edit this file, rerun `npm run eval`, record the result in DECISIONS.md, then ship.
// Prices are US dollars per million tokens, from the Anthropic pricing table as of Dec 13, 2026.
export const TIERS = {
  fast: { model: "claude-haiku-5-5", inputPerMTok: 0.1, outputPerMTok: 0.5 }, // prompts up to 100K tokens; app prompts stay far below
  balanced: { model: "claude-sonnet-5-5", inputPerMTok: 2, outputPerMTok: 10 },
  deep: { model: "claude-opus-5-5", inputPerMTok: 4, outputPerMTok: 20 }, // Claude Code work only, never an app task
} as const;
export type Tier = keyof typeof TIERS;

// App tasks may use only `fast` or `balanced`; a test fails if one names `deep`. Evals move a task up, never a guess.
export const AI_TASKS = {
  DOSSIER_BRIEF: { tier: "fast", effort: "low", maxTokens: 4_000 },
  TOMORROW_PRIORITY: { tier: "fast", effort: "low", maxTokens: 2_000 },
} as const satisfies Record<string, { tier: Exclude<Tier, "deep">; effort: "low" | "medium" | "high"; maxTokens: number }>;
export type AiTaskName = keyof typeof AI_TASKS;

export const AI_CALL = {
  // Pinned so ANTHROPIC_BASE_URL in the environment can never send the key or client notes elsewhere.
  baseURL: "https://api.anthropic.com",
  logLevel: "warn", // never "debug", which prints request bodies
  timeoutMs: 30_000,
  maxRetries: 1, // network, 429 and 5xx only; the SDK does the retry
  charsPerTokenEstimate: 2, // worst-case input estimate for the budget check; conservative for CJK, emoji and base64 in email
  minQuoteChars: 20, // a brief quote shorter than this proves nothing and is dropped (3a security review, Dec 13)
  minQuoteWords: 4,
} as const;

// Resets at midnight Monday, local time (decided Dec 13).
export const AI_BUDGET = { weeklyUsd: 1.5 } as const;
