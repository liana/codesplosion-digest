import { test } from "node:test";
import assert from "node:assert/strict";
import { tasksFailure } from "./shutdown-view.ts";

test("tasksFailure finds the Google Tasks failure and ignores other sources", () => {
  const tasks = { source: "Google Tasks", message: "Google sign-in needed" };
  assert.equal(tasksFailure([{ source: "GitHub", message: "x" }, tasks]), tasks);
  assert.equal(tasksFailure([{ source: "GitHub", message: "x" }]), null);
  assert.equal(tasksFailure([]), null);
});
