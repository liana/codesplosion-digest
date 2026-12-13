import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fetchAnthropicToday } from "./anthropic-usage.ts";

const NOW = new Date("2026-12-16T15:00:00Z");

function withSecrets(content: string) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "digest-secrets-"));
  const file = path.join(dir, "secrets.env");
  fs.writeFileSync(file, content);
  process.env.DIGEST_SECRETS_FILE = file;
  return () => fs.rmSync(dir, { recursive: true, force: true });
}

const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status });

test("cost comes from /analytics/cost in cents, tokens from hourly usage buckets across pages, GET only", async () => {
  const cleanup = withSecrets("ANTHROPIC_ADMIN_KEY=invented-admin\n");
  const calls: { url: URL; init: RequestInit }[] = [];
  const fetcher = (async (url: string, init: RequestInit = {}) => {
    const u = new URL(url);
    calls.push({ url: u, init });
    if (u.pathname.endsWith("/analytics/cost")) return json({ data: [{ cost: { amount: "250.5" } }, { cost: { amount: "100" } }] });
    const first = !u.searchParams.has("page");
    const row = (n: number) => ({ starting_at: "x", results: [{ uncached_input_tokens: n, cache_creation: { ephemeral_5m_input_tokens: n, ephemeral_1h_input_tokens: n }, cache_read_input_tokens: n, output_tokens: n }] });
    return json(first ? { data: [row(1)], has_more: true, next_page: "p2" } : { data: [row(2)], has_more: false });
  }) as typeof fetch;
  try {
    const r = await fetchAnthropicToday(NOW, fetcher);
    assert.deepEqual(r, { costUsd: 3.505, tokens: 5 * 1 + 5 * 2 });
    assert.ok(calls.every((c) => (c.init.method ?? "GET") === "GET"));
    const cost = calls[0];
    assert.equal(new Headers(cost.init.headers).get("anthropic-beta"), "analytics-usage-cost-2026-08-24");
    assert.equal(new Headers(cost.init.headers).get("x-api-key"), "invented-admin");
    assert.equal(calls[1].url.searchParams.get("bucket_width"), "1h");
    assert.equal(calls[2].url.searchParams.get("page"), "p2");
  } finally {
    cleanup();
  }
});

test("no admin key or a failed answer throws, so Pulse can name the failure", async () => {
  let cleanup = withSecrets("OTHER=1\n");
  await assert.rejects(fetchAnthropicToday(NOW, (async () => json({})) as typeof fetch), /admin key/);
  cleanup();
  cleanup = withSecrets("ANTHROPIC_ADMIN_KEY=invented-admin\n");
  try {
    await assert.rejects(fetchAnthropicToday(NOW, (async () => json({}, 403)) as typeof fetch), /403/);
  } finally {
    cleanup();
  }
});

test("hitting the page limit with more pages still pending throws instead of under-counting", async () => {
  const cleanup = withSecrets("ANTHROPIC_ADMIN_KEY=invented\n");
  try {
    const fetcher = (async (url: string) => {
      const body = new URL(url).pathname.includes("cost") ? { data: [] } : { data: [], has_more: true, next_page: "more" };
      return new Response(JSON.stringify(body));
    }) as typeof fetch;
    await assert.rejects(fetchAnthropicToday(NOW, fetcher), /page limit/);
  } finally {
    cleanup();
  }
});
