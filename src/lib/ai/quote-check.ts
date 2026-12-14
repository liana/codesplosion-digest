// Gate 3 (docs/ai-guidelines.md): each brief statement's quote must appear in the source its sourceId names.
// Both sides get whitespace collapsed and curly quotes straightened, and nothing else, so case and wording must match.
// A quote must also be long enough to prove something (AI_CALL.minQuoteChars and minQuoteWords), match whole words in the
// source, and share a content word with the statement's text, so a prompt-injected email can't pass invented text off
// with a quote of "the".
import type { BriefOutput, BriefStatement } from "../../contracts/ai.ts";
import { AI_CALL } from "../../config/models.ts";

export function normalizeForQuote(text: string): string {
  return text
    .replace(/[‘’‚‛]/g, "'")
    .replace(/[“”„‟]/g, '"')
    .replace(/\s+/g, " ")
    .trim();
}

const WORD_CHAR = /[\p{L}\p{N}]/u;
const words = (text: string) => text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];

// Common words of four or more letters that say nothing on their own.
const STOPWORDS = new Set([
  "about", "above", "after", "again", "also", "been", "before", "being", "below", "between", "both", "could", "does", "doing",
  "down", "during", "each", "from", "further", "have", "having", "here", "into", "just", "like", "more", "most", "much",
  "must", "only", "other", "over", "said", "same", "should", "some", "such", "than", "that", "their", "them", "then",
  "there", "these", "they", "this", "those", "through", "under", "until", "very", "were", "what", "when",
  "where", "which", "while", "will", "with", "would", "your", "yours",
]);

// Words of four or more letters that aren't stopwords.
function contentWords(text: string): Set<string> {
  return new Set(words(text).filter((w) => (w.match(/\p{L}/gu)?.length ?? 0) >= 4 && !STOPWORDS.has(w)));
}

// True when `quote` occurs in `source` without starting or ending in the middle of a word.
function includesOnWordBoundaries(source: string, quote: string): boolean {
  const startsWord = WORD_CHAR.test(quote[0]);
  const endsWord = WORD_CHAR.test(quote[quote.length - 1]);
  for (let at = source.indexOf(quote); at !== -1; at = source.indexOf(quote, at + 1)) {
    const before = source[at - 1];
    const after = source[at + quote.length];
    if (startsWord && before !== undefined && WORD_CHAR.test(before)) continue;
    if (endsWord && after !== undefined && WORD_CHAR.test(after)) continue;
    return true;
  }
  return false;
}

function survives(statement: BriefStatement, source: string | undefined): boolean {
  if (source === undefined) return false;
  const quote = normalizeForQuote(statement.quote);
  if (quote.length < AI_CALL.minQuoteChars || words(quote).length < AI_CALL.minQuoteWords) return false;
  if (!includesOnWordBoundaries(source, quote)) return false;
  const quoted = contentWords(quote);
  return [...contentWords(statement.text)].some((w) => quoted.has(w));
}

export type QuoteCheck = { kept: BriefStatement[]; dropped: BriefStatement[] };

// `sources` maps a sourceId to the text exactly as the model saw it under that id (after escaping).
export function quoteCheck(output: BriefOutput, sources: ReadonlyMap<string, string>): QuoteCheck {
  const normalized = new Map([...sources].map(([id, text]) => [id, normalizeForQuote(text)]));
  const kept: BriefStatement[] = [];
  const dropped: BriefStatement[] = [];
  for (const statement of output.statements) (survives(statement, normalized.get(statement.sourceId)) ? kept : dropped).push(statement);
  return { kept, dropped };
}
