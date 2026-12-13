import { test } from "node:test";
import assert from "node:assert/strict";
import { invalidValue, mergeEnv, parseEnv } from "./secrets-env.ts";

test("parse skips comments and blank lines and keeps '=' inside values", () => {
  const values = parseEnv("# note\n\nA=one\nB=two=three\n");
  assert.deepEqual([...values], [["A", "one"], ["B", "two=three"]]);
});

test("merge replaces a key in place and keeps everything else", () => {
  const text = "# keep me\nA=old\nOTHER=x\n";
  assert.equal(mergeEnv(text, new Map([["A", "new"]])), "# keep me\nA=new\nOTHER=x\n");
});

test("merge appends new keys and writes a fresh file", () => {
  assert.equal(mergeEnv("A=1\n", new Map([["B", "2"]])), "A=1\nB=2\n");
  assert.equal(mergeEnv("", new Map([["A", "1"]])), "A=1\n");
});

test("merge with no updates leaves the file unchanged", () => {
  assert.equal(mergeEnv("A=1\n", new Map()), "A=1\n");
});

test("paste mistakes are rejected", () => {
  assert.equal(invalidValue(""), "empty");
  assert.equal(invalidValue("abc\ndef"), "contains a line break");
  assert.equal(invalidValue(" abc"), "starts or ends with a space");
  assert.equal(invalidValue("abc"), null);
  assert.match(invalidValue("sk-ant-admin01-" + "x".repeat(40), "sk-ant-api") ?? "", /different kind of key/);
  assert.equal(invalidValue("sk-ant-api03-" + "x".repeat(40), "sk-ant-api"), null);
  assert.match(invalidValue("sk-ant-admin01-" + "x".repeat(40), undefined, "sk-ant-admin") ?? "", /other kind of key/);
  assert.equal(invalidValue("sk-ant-usr01-" + "x".repeat(40), undefined, "sk-ant-admin"), null);
  assert.match(invalidValue("sk-ant-") ?? "", /cut short/);
});
