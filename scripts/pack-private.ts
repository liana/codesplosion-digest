// Bundles everything git doesn't carry into one archive outside the repo and prints its path. Never writes inside the repo.
// The archive holds:
//   private/                   secrets, personal data and the handoff
//   claude-home/...            the two machine-wide Claude Code scripts, to copy into ~/.claude by hand
// Unpacking it in the new clone's root restores private/ in place. The database is left out: the new machine starts fresh
// with migrate deploy and import:mood (the user's choice, Dec 13, before real use began).
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { dayKey } from "../src/lib/dates.ts";
import { privateArchivePath } from "./pack-private-lib.ts";

const repo = process.cwd();
const home = os.homedir();
if (!fs.existsSync(path.join(repo, "private"))) {
  console.error("There is no private/ folder here.");
  process.exit(1);
}
const CLAUDE_FILES = ["hooks/context-guard.sh", "statusline-context.sh"]; // under ~/.claude
const out = privateArchivePath(repo, home, dayKey(new Date()), process.argv[2]);
const partial = `${out}.partial`;

process.umask(0o077); // the archive and its staging folder hold secrets: no access for anyone else, from the first byte
const stage = fs.mkdtempSync(path.join(os.tmpdir(), "codesplosion-pack-"));
let ok = false;
try {
  fs.cpSync(path.join(repo, "private"), path.join(stage, "private"), { recursive: true });

  const parts = ["private"];
  for (const rel of CLAUDE_FILES) {
    const from = path.join(home, ".claude", rel);
    if (!fs.existsSync(from)) {
      console.warn(`Skipped ~/.claude/${rel}: it isn't on this machine.`);
      continue;
    }
    const to = path.join(stage, "claude-home", rel);
    fs.mkdirSync(path.dirname(to), { recursive: true });
    fs.copyFileSync(from, to);
    fs.chmodSync(to, 0o700);
  }
  if (fs.existsSync(path.join(stage, "claude-home"))) parts.push("claude-home");

  // tar writes a .partial file that replaces the archive only on success, so a failed run never truncates or deletes an earlier good one.
  fs.mkdirSync(path.dirname(out), { recursive: true });
  const r = spawnSync("tar", ["-czf", partial, "-C", stage, ...parts], { stdio: "inherit" });
  if (r.status === 0) {
    fs.renameSync(partial, out);
    ok = true;
  }
} finally {
  fs.rmSync(stage, { recursive: true, force: true });
  fs.rmSync(partial, { force: true }); // never leave a partial archive behind
}
if (!ok) process.exit(1);
console.log(out);
