import { test } from "node:test";
import assert from "node:assert/strict";
import type { Dossier } from "../contracts/views.ts";
import { briefsWaiting } from "./useDossiers.ts";

const d = (brief: Dossier["brief"]) => ({ brief }) as Dossier;

test("a meeting whose refresh recorded ready, empty, failed or budget is not asked for again; only pending triggers a refresh", () => {
  const recorded: Dossier["brief"][] = [
    { state: "ready", statements: [{ text: "x" }] },
    { state: "empty", message: "No notes or email to brief from yet." },
    { state: "failed", message: "Couldn't write the brief." },
    { state: "budget", message: "Weekly AI budget reached. Briefs return Monday." },
  ];
  assert.equal(briefsWaiting(recorded.map(d)), false);
  assert.equal(briefsWaiting(([...recorded, { state: "pending" }] as Dossier["brief"][]).map(d)), true);
  assert.equal(briefsWaiting([]), false);
});
