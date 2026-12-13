import { z } from "zod";
import { QUOTE } from "../config/context-sources.ts";
import { politeFetch } from "../lib/fetch.ts";

const QuoteResponse = z.object({ quote: z.string().trim().min(1).max(600), author: z.string().trim().min(1).max(120) });

export async function fetchQuote(): Promise<{ text: string; author: string }> {
  const res = await politeFetch(QUOTE.url);
  if (!res.ok) throw new Error(`${QUOTE.name} answered ${res.status}.`);
  const { quote, author } = QuoteResponse.parse(await res.json());
  return { text: quote, author };
}
