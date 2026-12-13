// Gate 3 (docs/ai-guidelines.md): each brief statement's quote must appear in the source its sourceId names.
// Both sides get whitespace collapsed and curly quotes straightened, and nothing else, so case and wording must match.
import type { BriefOutput, BriefStatement } from "../../contracts/ai.ts";

export function normalizeForQuote(text: string): string {
  return text
    .replace(/[‘’‚‛]/g, "'")
    .replace(/[“”„‟]/g, '"')
    .replace(/\s+/g, " ")
    .trim();
}

export type QuoteCheck = { kept: BriefStatement[]; dropped: BriefStatement[] };

// `sources` maps a sourceId to the text that was sent to the model under that id.
export function quoteCheck(output: BriefOutput, sources: ReadonlyMap<string, string>): QuoteCheck {
  const normalized = new Map([...sources].map(([id, text]) => [id, normalizeForQuote(text)]));
  const kept: BriefStatement[] = [];
  const dropped: BriefStatement[] = [];
  for (const statement of output.statements) {
    const source = normalized.get(statement.sourceId);
    const quote = normalizeForQuote(statement.quote);
    (source !== undefined && quote.length > 0 && source.includes(quote) ? kept : dropped).push(statement);
  }
  return { kept, dropped };
}
