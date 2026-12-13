import { z } from "zod";
import { QUOTE } from "../config/context-sources.ts";
import { politeFetch } from "../lib/fetch.ts";

const QuoteResponse = z.object({ text: z.string().min(1), author: z.string().min(1) });

export async function fetchQuote(): Promise<{ text: string; author: string }> {
  const res = await politeFetch(QUOTE.url);
  if (!res.ok) throw new Error(`stoic-quotes.com answered ${res.status}.`);
  return QuoteResponse.parse(await res.json());
}
