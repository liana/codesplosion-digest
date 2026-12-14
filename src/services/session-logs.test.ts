import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { extractUsage, projectLabel, readSessionLogs, summarizeSessions } from "./session-logs.ts";
import { materializeSessionLogs, SENTINEL } from "../../test/fixtures/session-logs/materialize.ts";

const NOW = new Date(2026, 11, 16, 10, 0); // a Wednesday; the week began Monday Dec 14

test("the project label is the last segment of the decoded directory name", () => {
  assert.equal(projectLabel("-Users-example-work-northwind-intake"), "intake");
  assert.equal(projectLabel("digest"), "digest");
});

test("a line gives context size and billed tokens, and nothing else", () => {
  const line = JSON.stringify({ type: "assistant", sessionId: "s1", timestamp: "2026-12-16T15:00:00Z", message: { content: "secret", usage: { input_tokens: 10, cache_creation_input_tokens: 20, cache_read_input_tokens: 300, output_tokens: 4 } } });
  const e = extractUsage(line, "file", "p");
  assert.deepEqual(e, { dedupeKey: null, sessionId: "s1", project: "p", day: "2026-12-16", context: 330, billed: 34 });
  assert.ok(!JSON.stringify(e).includes("secret"));
});

test("non-assistant lines are ignored and malformed ones are flagged without throwing", () => {
  assert.equal(extractUsage(JSON.stringify({ type: "user", message: { content: "hi" } }), "f", "p"), null);
  assert.equal(extractUsage("null", "f", "p"), null);
  assert.equal(extractUsage("{not json", "f", "p"), "bad");
  assert.equal(extractUsage(JSON.stringify({ type: "assistant", timestamp: "nope", message: { usage: {} } }), "f", "p"), "bad");
});

test("thresholds, the largest session and project-day tokens use this week's entries only", () => {
  const e = (sessionId: string, project: string, day: string, context: number, billed = 1) => ({ dedupeKey: null, sessionId, project, day, context, billed });
  const s = summarizeSessions(
    [e("a", "x", "2026-12-15", 100_000), e("a", "x", "2026-12-15", 210_000, 5), e("b", "x", "2026-12-16", 150_001), e("c", "y", "2026-12-16", 150_000), e("old", "x", "2026-12-13", 400_000, 9)],
    "2026-12-14",
  );
  assert.equal(s.over150k, 2); // a and b; c is exactly 150K, and "old" is last week
  assert.equal(s.over200k, 1);
  assert.deepEqual(s.largest, { project: "x", tokens: 210_000 });
  assert.deepEqual(s.byProjectDay.find((r) => r.project === "x" && r.date === "2026-12-15"), { project: "x", date: "2026-12-15", tokens: 6 });
  assert.equal(s.byProjectDay.some((r) => r.date === "2026-12-13"), false);
});

test("no sessions gives zeroes and no largest", () => {
  assert.deepEqual(summarizeSessions([], "2026-12-14"), { over150k: 0, over200k: 0, largest: null, byProjectDay: [] });
});

test("fixture logs are summarized, bad lines are counted, and message content reaches no output", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "digest-logs-test-"));
  const captured: string[] = [];
  const out = process.stdout.write;
  const err = process.stderr.write;
  process.stdout.write = ((c: unknown) => (captured.push(String(c)), true)) as typeof process.stdout.write;
  process.stderr.write = ((c: unknown) => (captured.push(String(c)), true)) as typeof process.stderr.write;
  try {
    materializeSessionLogs(dir, NOW);
    const { summary, skipped } = await readSessionLogs(NOW, dir);
    assert.equal(summary.over150k, 2);
    assert.equal(summary.over200k, 1);
    assert.deepEqual(summary.largest, { project: "portal", tokens: 210_000 });
    assert.equal(skipped, 2); // the non-JSON line and the unreadable timestamp
    assert.deepEqual(summary.byProjectDay.find((r) => r.project === "portal"), { project: "portal", date: "2026-12-16", tokens: 21_340 });
    assert.equal(summary.byProjectDay.length, 2); // last week's session is left out
    for (const text of [JSON.stringify(summary), String(skipped), captured.join("")]) assert.ok(!text.includes(SENTINEL));
  } finally {
    process.stdout.write = out;
    process.stderr.write = err;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("an unreadable folder throws once, and an unreadable file is counted instead", async () => {
  await assert.rejects(readSessionLogs(NOW, "/nonexistent-digest-logs"));
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "digest-logs-test-"));
  try {
    const bogus = path.join(dir, "-a-b", "locked.jsonl");
    fs.mkdirSync(path.dirname(bogus), { recursive: true });
    fs.writeFileSync(bogus, "{}\n", { mode: 0o000 }); // a log we're not allowed to read
    fs.utimesSync(bogus, NOW, NOW);
    const { summary, skipped } = await readSessionLogs(NOW, dir);
    assert.equal(skipped, 1);
    assert.equal(summary.largest, null);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("repeated lines of one message count once; lines with no ids count normally", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "digest-logs-test-"));
  try {
    fs.mkdirSync(path.join(dir, "-a-dupes"));
    const text = fs.readFileSync(path.join(import.meta.dirname, "../../test/fixtures/session-logs-dupes/dupes.jsonl"), "utf8").replaceAll("{{DAY}}", NOW.toISOString());
    fs.writeFileSync(path.join(dir, "-a-dupes", "dupes.jsonl"), text);
    fs.utimesSync(path.join(dir, "-a-dupes", "dupes.jsonl"), NOW, NOW);
    const { summary } = await readSessionLogs(NOW, dir);
    // msg_1 once (110) + msg_2 (220) + two id-less lines (3 each) = 336
    assert.deepEqual(summary.byProjectDay, [{ project: "dupes", date: "2026-12-16", tokens: 336 }]);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("symlinked logs are skipped, and oversized lines are counted as skipped", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "digest-logs-test-"));
  const outside = fs.mkdtempSync(path.join(os.tmpdir(), "digest-logs-outside-"));
  try {
    const line = JSON.stringify({ type: "assistant", sessionId: "s", timestamp: NOW.toISOString(), message: { usage: { input_tokens: 5, output_tokens: 5 } } });
    fs.writeFileSync(path.join(outside, "real.jsonl"), line + "\n");
    fs.utimesSync(path.join(outside, "real.jsonl"), NOW, NOW);
    fs.mkdirSync(path.join(dir, "-a-linked"));
    fs.symlinkSync(path.join(outside, "real.jsonl"), path.join(dir, "-a-linked", "link.jsonl"));
    fs.mkdirSync(path.join(dir, "-a-big"));
    fs.writeFileSync(path.join(dir, "-a-big", "big.jsonl"), `${line}\n${"x".repeat(1024 * 1024 + 1)}\n`);
    fs.utimesSync(path.join(dir, "-a-big", "big.jsonl"), NOW, NOW);
    const { summary, skipped } = await readSessionLogs(NOW, dir);
    assert.equal(summary.byProjectDay.some((r) => r.project === "linked"), false);
    assert.deepEqual(summary.byProjectDay, [{ project: "big", date: "2026-12-16", tokens: 10 }]);
    assert.equal(skipped, 1); // the long line; the symlink is not even opened
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
    fs.rmSync(outside, { recursive: true, force: true });
  }
});

test("the project label is the session's own folder name, so a hyphenated folder keeps its hyphen", () => {
  const line = (cwd?: string) => JSON.stringify({ type: "assistant", timestamp: "2026-12-10T15:00:00Z", sessionId: "s1", ...(cwd ? { cwd } : {}), message: { usage: { input_tokens: 10, output_tokens: 5 } } });
  const withCwd = extractUsage(line("/Users/example/Claude/daily-digest"), "s1", "digest");
  assert.ok(withCwd && withCwd !== "bad");
  assert.equal(withCwd.project, "daily-digest");
  const without = extractUsage(line(), "s1", "digest");
  assert.ok(without && without !== "bad");
  assert.equal(without.project, "digest"); // falls back to the directory label
  const relative = extractUsage(line("not/absolute"), "s1", "digest");
  assert.ok(relative && relative !== "bad");
  assert.equal(relative.project, "digest");
});
