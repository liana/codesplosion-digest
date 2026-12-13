// The source names Pulse uses in section failures. The service writes them and the card reads them to hide rows
// that would otherwise look like a quiet week.
export const PULSE_SOURCES = { anthropic: "the Anthropic Admin API", logs: "your Claude Code logs", github: "GitHub" } as const;

// Rows to hide because their source failed: an empty list from a dead source would read as a quiet week.
export function hiddenRows(failures: { source: string }[]): { sessions: boolean; commits: boolean } {
  const down = (source: string) => failures.some((f) => f.source === source);
  return { sessions: down(PULSE_SOURCES.logs), commits: down(PULSE_SOURCES.github) };
}
