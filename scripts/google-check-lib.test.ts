import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { isUnderLabel, missingScopes, pkcePair, senderOf, tally } from "./google-check-lib.ts";

test("PKCE challenge is the base64url SHA-256 of the verifier", () => {
  const { verifier, challenge } = pkcePair();
  assert.equal(challenge, createHash("sha256").update(verifier).digest("base64url"));
  assert.match(verifier, /^[A-Za-z0-9_-]{43}$/);
});

test("an unticked consent box shows up as a missing scope", () => {
  const wanted = ["a/calendar.readonly", "a/tasks"];
  assert.deepEqual(missingScopes("a/calendar.readonly a/tasks", wanted), []);
  assert.deepEqual(missingScopes("a/calendar.readonly", wanted), ["a/tasks"]);
  assert.deepEqual(missingScopes("", wanted), wanted);
});

test("sender keeps the display name and domain, never the mailbox", () => {
  assert.deepEqual(senderOf('"Ann Lee" <Ann@Example.com>'), { name: "Ann Lee", domain: "example.com" });
  assert.deepEqual(senderOf("news@brightpath.test"), { name: "brightpath.test", domain: "brightpath.test" });
  assert.deepEqual(senderOf("<hi@acme.test>"), { name: "acme.test", domain: "acme.test" });
});

test("tally sorts by count, then name", () => {
  assert.deepEqual(tally(["b", "a", "b", "c", "a", "b"]), [["b", 3], ["a", 2], ["c", 1]]);
});

test("a client sub-label counts as client mail; a look-alike label does not", () => {
  assert.equal(isUnderLabel("0.Codesplosion", "0.Codesplosion"), true);
  assert.equal(isUnderLabel("0.Codesplosion/Brightpath", "0.Codesplosion"), true);
  assert.equal(isUnderLabel("0.Codesplosion Archive", "0.Codesplosion"), false);
  assert.equal(isUnderLabel("Newsletters/AI News", "0.Codesplosion"), false);
});
