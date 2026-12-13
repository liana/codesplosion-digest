// Anthropic usage and cost for the local day so far, through the Admin key. Two GET reads and nothing else:
// cost from /analytics/cost (the only same-day dollar source) and tokens from /usage_report/messages in 1-hour buckets.
import { z } from "zod";
import { ANTHROPIC_ADMIN } from "../config/pulse.ts";
import { politeFetch } from "../lib/fetch.ts";
import { getSecret } from "../lib/secrets.ts";

type Fetcher = typeof politeFetch;

// Both endpoints take UTC instants; the day starts at the local midnight.
export const dayStart = (now: Date) => new Date(now.getFullYear(), now.getMonth(), now.getDate());
const iso = (d: Date) => d.toISOString().replace(/\.\d{3}Z$/, "Z");

const Cost = z.object({
  data: z.array(z.object({ cost: z.object({ amount: z.string() }) })),
});

const Tokens = z.object({
  data: z.array(
    z.object({
      results: z.array(
        z.object({
          uncached_input_tokens: z.number().default(0),
          cache_creation: z.object({ ephemeral_1h_input_tokens: z.number().default(0), ephemeral_5m_input_tokens: z.number().default(0) }).default({ ephemeral_1h_input_tokens: 0, ephemeral_5m_input_tokens: 0 }),
          cache_read_input_tokens: z.number().default(0),
          output_tokens: z.number().default(0),
        }),
      ),
    }),
  ),
  has_more: z.boolean().default(false),
  next_page: z.string().nullable().optional(),
});

const USAGE_PAGE_LIMIT = 10;

async function get(url: string, headers: Record<string, string>, fetcher: Fetcher): Promise<unknown> {
  const res = await fetcher(url, { method: "GET", headers });
  if (!res.ok) throw new Error(`Anthropic answered ${res.status}.`);
  return res.json();
}

export async function fetchAnthropicToday(now: Date, fetcher: Fetcher = politeFetch): Promise<{ costUsd: number; tokens: number }> {
  const key = getSecret(ANTHROPIC_ADMIN.secretKey);
  if (!key) throw new Error("No Anthropic admin key is saved.");
  const base = { "x-api-key": key, "anthropic-version": ANTHROPIC_ADMIN.version };
  const range = new URLSearchParams({ starting_at: iso(dayStart(now)), ending_at: iso(now) });

  // /analytics/cost: no bucket width and no grouping, so each row totals the range. Amounts are decimal strings in cents.
  const cost = Cost.parse(
    await get(`${ANTHROPIC_ADMIN.base}${ANTHROPIC_ADMIN.costPath}?${range}`, { ...base, "anthropic-beta": ANTHROPIC_ADMIN.analyticsBeta }, fetcher),
  );
  const costUsd = cost.data.reduce((sum, row) => sum + Number(row.cost.amount), 0) / 100;
  if (!Number.isFinite(costUsd)) throw new Error("Anthropic returned a cost that isn't a number.");

  // /usage_report/messages: hourly buckets, followed while has_more.
  let tokens = 0;
  let page: string | null | undefined;
  for (let i = 0; i < USAGE_PAGE_LIMIT; i++) {
    const q = new URLSearchParams({ starting_at: iso(dayStart(now)), ending_at: iso(now), bucket_width: "1h", limit: "168" });
    if (page) q.set("page", page);
    const usage = Tokens.parse(await get(`${ANTHROPIC_ADMIN.base}${ANTHROPIC_ADMIN.usagePath}?${q}`, base, fetcher));
    for (const bucket of usage.data) {
      for (const r of bucket.results) {
        tokens += r.uncached_input_tokens + r.cache_creation.ephemeral_1h_input_tokens + r.cache_creation.ephemeral_5m_input_tokens + r.cache_read_input_tokens + r.output_tokens;
      }
    }
    if (!usage.has_more || !usage.next_page) break;
    if (i === USAGE_PAGE_LIMIT - 1) throw new Error("Anthropic usage had more pages than the page limit allows.");
    page = usage.next_page;
  }
  return { costUsd: Math.max(0, costUsd), tokens: Math.round(tokens) };
}
