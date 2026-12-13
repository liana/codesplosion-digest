import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { privateArchivePath } from "./pack-private-lib.ts";

const base = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), "pack-test-")));
const repo = path.join(base, "repo");
const home = path.join(base, "home");
fs.mkdirSync(path.join(repo, "sub"), { recursive: true });
fs.mkdirSync(home);
fs.symlinkSync(repo, path.join(base, "link-to-repo"));
fs.mkdirSync(path.join(base, "..hidden"));

test("the archive defaults to the home folder", () => {
  assert.equal(privateArchivePath(repo, home, "2026-12-13"), path.join(home, "codesplosion-private-2026-12-13.tar.gz"));
  assert.equal(privateArchivePath(repo, home, "2026-12-13", path.join(base, "x.tar.gz")), path.join(base, "x.tar.gz"));
});

test("a path inside the repo is refused, including through a symlink or a folder that does not exist yet", () => {
  assert.throws(() => privateArchivePath(repo, home, "d", path.join(repo, "out.tar.gz")), /outside the repo/);
  assert.throws(() => privateArchivePath(repo, home, "d", path.join(repo, "sub", "new", "out.tar.gz")), /outside the repo/);
  assert.throws(() => privateArchivePath(repo, home, "d", path.join(base, "link-to-repo", "out.tar.gz")), /outside the repo/);
  assert.throws(() => privateArchivePath(repo, home, "d", path.join(repo, "sub", "..", "out.tar.gz")), /outside the repo/);
  assert.throws(() => privateArchivePath(repo, repo, "d"), /outside the repo/);
});

test("a sibling folder whose name starts with two dots is not mistaken for the repo's parent", () => {
  assert.equal(privateArchivePath(repo, home, "d", path.join(base, "..hidden", "out.tar.gz")), path.join(base, "..hidden", "out.tar.gz"));
});
