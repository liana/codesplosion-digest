import { test } from "node:test";
import assert from "node:assert/strict";
import { blockedPath, findKeys, hasPersonalDetail, personalDetails } from "./secrets-rules.ts";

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

test("listed names and emails are found in any case, in text or in the file's path", () => {
  const details = personalDetails("Pat Rivera\n\n  pat@acme.example \r\n");
  assert.deepEqual(details, ["pat rivera", "pat@acme.example"]);
  assert.equal(hasPersonalDetail("docs/plan.md", "Ask PAT RIVERA first", details), true);
  assert.equal(hasPersonalDetail("docs/plan.md", "mail Pat@Acme.example", details), true);
  assert.equal(hasPersonalDetail("docs/pat rivera.md", "", details), true);
  assert.equal(hasPersonalDetail("docs/plan.md", "Ask the user first", details), false);
});

test("only the two AI prompts may hold a listed name", () => {
  assert.equal(hasPersonalDetail("src/lib/ai/prompts/brief.ts", "for Pat", ["pat"]), false);
  assert.equal(hasPersonalDetail("src/lib/ai/prompts/priority.ts", "for Pat", ["pat"]), false);
  assert.equal(hasPersonalDetail("src/lib/ai/gateway.ts", "for Pat", ["pat"]), true);
});
