// The AI output schemas are the first gate after a model responds: malformed output must be rejected.
import { test } from "node:test";
import assert from "node:assert/strict";
import { BriefOutput, PriorityOutput } from "./ai.ts";
import { MoodUpsert, PriorityAccept, RefreshRequest } from "./requests.ts";
import { BriefView } from "./views.ts";

const statement = (n: number) => ({
  text: `Statement ${n}`,
  quote: "We agreed to send the revised scope by Friday.",
  sourceId: "email:18c2f0a9b",
});

test("a brief takes 2 to 4 statements", () => {
  assert.ok(BriefOutput.safeParse({ statements: [statement(1), statement(2)] }).success);
  assert.ok(BriefOutput.safeParse({ statements: [1, 2, 3, 4].map(statement) }).success);
  assert.equal(BriefOutput.safeParse({ statements: [statement(1)] }).success, false);
  assert.equal(BriefOutput.safeParse({ statements: [1, 2, 3, 4, 5].map(statement) }).success, false);
});

test("a brief statement needs a quote and a known source prefix", () => {
  const blankQuote = { ...statement(1), quote: "   " };
  assert.equal(BriefOutput.safeParse({ statements: [blankQuote, statement(2)] }).success, false);

  const unknownSource = { ...statement(1), sourceId: "web:example" };
  assert.equal(BriefOutput.safeParse({ statements: [unknownSource, statement(2)] }).success, false);

  const page = { ...statement(1), sourceId: "page:2b1c9e4f-0a7d-4c3e-9f1a-6d2e8b7c5a10" };
  assert.ok(BriefOutput.safeParse({ statements: [page, statement(2)] }).success);
});

test("a priority must cite at least one task or meeting", () => {
  const valid = { text: "Send the revised scope to Northwind", citations: [{ kind: "task", id: "abc123" }] };
  assert.ok(PriorityOutput.safeParse(valid).success);
  assert.equal(PriorityOutput.safeParse({ ...valid, citations: [] }).success, false);
  assert.equal(PriorityOutput.safeParse({ ...valid, citations: [{ kind: "email", id: "x" }] }).success, false);
});

test("mood values stay on the 1 to 6 scale, and null clears a check-in", () => {
  assert.ok(MoodUpsert.safeParse({ date: "2026-12-13", slot: "morning", value: 6 }).success);
  assert.ok(MoodUpsert.safeParse({ date: "2026-12-13", slot: "evening", value: null }).success);
  assert.equal(MoodUpsert.safeParse({ date: "2026-12-13", slot: "morning", value: 0 }).success, false);
  assert.equal(MoodUpsert.safeParse({ date: "2026-12-13", slot: "morning", value: 7 }).success, false);
  assert.equal(MoodUpsert.safeParse({ date: "2026-12-13", slot: "morning", value: 3.5 }).success, false);
  assert.equal(MoodUpsert.safeParse({ date: "12/13/2026", slot: "morning", value: 3 }).success, false);
});

test("an accepted priority is never empty", () => {
  assert.equal(PriorityAccept.safeParse({ forDate: "2026-12-14", text: "  " }).success, false);
});

test("a failed brief shows only the fixed messages", () => {
  assert.ok(BriefView.safeParse({ state: "failed", message: "Couldn't write the brief." }).success);
  assert.equal(BriefView.safeParse({ state: "failed", message: "Something went wrong" }).success, false);
  assert.ok(
    BriefView.safeParse({ state: "budget", message: "Weekly AI budget reached. Briefs return Monday." }).success,
  );
});

test("a ready brief shows text only, 1 to 4 statements", () => {
  assert.ok(BriefView.safeParse({ state: "ready", statements: [{ text: "They want a pilot first." }] }).success);
  assert.equal(BriefView.safeParse({ state: "ready", statements: [] }).success, false);
});

test("refresh coordinates are both present and on the globe, or absent for the fallback city", () => {
  assert.ok(RefreshRequest.safeParse({ scope: "CONTEXT" }).success);
  assert.ok(RefreshRequest.safeParse({ scope: "CONTEXT", coords: { lat: 42.36, lon: -71.06 } }).success);
  assert.equal(RefreshRequest.safeParse({ scope: "CONTEXT", coords: { lat: 42.36 } }).success, false);
  assert.equal(RefreshRequest.safeParse({ scope: "CONTEXT", coords: { lat: "", lon: "" } }).success, false);
  assert.equal(RefreshRequest.safeParse({ scope: "CONTEXT", coords: { lat: 91, lon: 0 } }).success, false);
  assert.equal(RefreshRequest.safeParse({ scope: "CONTEXT", coords: { lat: 0, lon: 181 } }).success, false);
});

test("DateKey accepts real days only, and TaskId refuses path segments", async () => {
  const { DateKey } = await import("./shared.ts");
  const { TaskComplete } = await import("./requests.ts");
  for (const ok of ["2026-12-11", "2028-02-29"]) assert.ok(DateKey.safeParse(ok).success, ok);
  for (const bad of ["2026-13-45", "2026-02-30", "2027-02-29", "2026-1-01"]) assert.equal(DateKey.safeParse(bad).success, false, bad);
  assert.ok(TaskComplete.safeParse({ taskId: "MTIzNDU2Nzg5_a-b" }).success);
  for (const bad of ["", ".", "..", "a/b", "a?b", "a%2F", "x".repeat(257)]) assert.equal(TaskComplete.safeParse({ taskId: bad }).success, false, bad);
});
