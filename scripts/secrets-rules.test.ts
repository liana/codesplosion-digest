import { test } from "node:test";
import assert from "node:assert/strict";
import { blockedPath, findKeys } from "./secrets-rules.ts";

test("anything under private/ is blocked", () => {
  assert.equal(blockedPath("private/secrets.env"), true);
  assert.equal(blockedPath("private/session_handoff.md"), true);
});

test(".env files are blocked except .env.example", () => {
  assert.equal(blockedPath(".env"), true);
  assert.equal(blockedPath(".env.local"), true);
  assert.equal(blockedPath(".env.example"), false);
});

test("database files are blocked", () => {
  assert.equal(blockedPath("prisma/dev.db"), true);
  assert.equal(blockedPath("dev.db-journal"), true);
});

test("ordinary source files pass", () => {
  assert.equal(blockedPath("src/services/mood.ts"), false);
  assert.equal(blockedPath("docs/privacy.md"), false);
});

test("key shapes are found", () => {
  assert.deepEqual(findKeys("ANTHROPIC_API_KEY=sk-ant-api03-" + "a".repeat(40)), ["Anthropic key"]);
  assert.deepEqual(findKeys("token " + "ghp_" + "b".repeat(36)), ["GitHub token"]);
  assert.deepEqual(findKeys("GOCSPX-" + "c".repeat(28)), ["Google OAuth client secret"]);
  assert.deepEqual(findKeys("-----BEGIN RSA " + "PRIVATE KEY-----"), ["Private key"]);
});

test("placeholders and prose pass", () => {
  assert.deepEqual(findKeys("ANTHROPIC_API_KEY=your-key-here"), []);
  assert.deepEqual(findKeys("The app reads sk-ant keys from private/secrets.env"), []);
});
