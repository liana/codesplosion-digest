import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { getCommits } from "./github.ts";

function withSecrets(content: string) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "digest-secrets-"));
  const file = path.join(dir, "secrets.env");
  fs.writeFileSync(file, content);
  process.env.DIGEST_SECRETS_FILE = file;
  return () => fs.rmSync(dir, { recursive: true, force: true });
}

const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status });
const at = (h: number, m = 0) => new Date(2026, 11, 16, h, m).toISOString();
const commit = (sha: string, message: string, date: string) => ({ sha, html_url: `https://git.example/${sha}`, commit: { message, author: { date }, committer: { date } } });

test("commits are the user's, from repos pushed today, newest first, first line only, GET only", async () => {
  const cleanup = withSecrets("GITHUB_TOKEN=invented-token\n");
  const calls: { url: URL; init: RequestInit }[] = [];
  const fetcher = (async (url: string, init: RequestInit = {}) => {
    const u = new URL(url);
    calls.push({ url: u, init });
    if (u.pathname === "/user/repos") return json([
      { full_name: "me/alpha", pushed_at: at(9) },
      { full_name: "me/stale", pushed_at: new Date(2026, 11, 10).toISOString() },
    ]);
    if (u.pathname === "/repos/me/alpha/commits") return json([
      commit("aaaaaaa1111", "Early change\n\nbody text", at(9, 5)),
      commit("bbbbbbb2222", "Late change", at(15)),
      commit("ccccccc3333", "Yesterday's", new Date(2026, 11, 15, 23, 59).toISOString()),
    ]);
    return json({}, 404);
  }) as typeof fetch;
  try {
    const out = await getCommits("2026-12-16", fetcher);
    assert.deepEqual(out.map((c) => [c.repo, c.sha, c.message]), [["alpha", "bbbbbbb", "Late change"], ["alpha", "aaaaaaa", "Early change"]]);
    assert.ok(calls.every((c) => (c.init.method ?? "GET") === "GET"));
    assert.equal(calls.some((c) => c.url.pathname.includes("stale")), false);
    const q = calls.find((c) => c.url.pathname.endsWith("/commits"))!.url.searchParams;
    assert.equal(q.get("author"), "liana");
    assert.equal(new Date(q.get("since")!).getTime(), new Date(2026, 11, 16).getTime());
    assert.equal(new Date(q.get("until")!).getTime(), new Date(2026, 11, 17).getTime());
    assert.equal(new Headers(calls[0].init.headers).get("authorization"), "Bearer invented-token");
  } finally {
    cleanup();
  }
});

test("no token or a failed answer throws", async () => {
  let cleanup = withSecrets("OTHER=1\n");
  await assert.rejects(getCommits("2026-12-16", (async () => json([])) as typeof fetch), /token/);
  cleanup();
  cleanup = withSecrets("GITHUB_TOKEN=t\n");
  try {
    await assert.rejects(getCommits("2026-12-16", (async () => json({}, 401)) as typeof fetch), /401/);
  } finally {
    cleanup();
  }
});
