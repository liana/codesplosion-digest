// The Pulse card: Anthropic usage and cost, Claude Code context use and GitHub activity.
export const PULSE = {
  // Sessions past these sizes this week, matching the Claude Code context guard.
  contextThresholds: { warn: 150_000, high: 200_000 },
  // Local Claude Code session logs, read for token counts only, never message content.
  sessionLogs: { dir: "~/.claude/projects", pattern: "*/*.jsonl" },
  // Page loads reuse the Anthropic, session-log and GitHub readings for this long; Refresh always reads live.
  cacheMs: 5 * 60_000,
} as const;

// Anthropic Admin API, read-only: usage and cost only.
export const ANTHROPIC_ADMIN = {
  secretKey: "ANTHROPIC_ADMIN_KEY",
  base: "https://api.anthropic.com/v1/organizations",
  costPath: "/analytics/cost", // amounts are decimal strings in cents ("41280.000000" is $412.80), up to its data_refreshed_at; the only same-day cost source
  usagePath: "/usage_report/messages", // tokens; with bucket_width 1h it lags about 30 minutes
  analyticsBeta: "analytics-usage-cost-2026-08-24", // anthropic-beta header for /analytics/*
  version: "2023-06-01", // anthropic-version header
} as const;

// GitHub, through a fine-grained read-only token.
export const GITHUB = {
  secretKey: "GITHUB_TOKEN",
  api: "https://api.github.com",
  apiVersion: "2022-11-28", // X-GitHub-Api-Version header
} as const;
