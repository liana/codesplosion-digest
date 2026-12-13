import { test } from "node:test";
import assert from "node:assert/strict";
import { privateArchivePath } from "./pack-private-lib.ts";

test("the archive defaults to the home folder and never lands inside the repo", () => {
  assert.equal(privateArchivePath("/work/repo", "/home/me", "2026-12-13"), "/home/me/codesplosion-private-2026-12-13.tar.gz");
  assert.equal(privateArchivePath("/work/repo", "/home/me", "2026-12-13", "/tmp/x.tar.gz"), "/tmp/x.tar.gz");
  assert.throws(() => privateArchivePath("/work/repo", "/home/me", "2026-12-13", "/work/repo/out.tar.gz"), /outside the repo/);
  assert.throws(() => privateArchivePath("/work/repo", "/work/repo", "2026-12-13"), /outside the repo/);
});
