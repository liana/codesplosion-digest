// Bundles private/ into one archive outside the repo and prints its path. Never writes inside the repo.
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { dayKey } from "../src/lib/dates.ts";
import { privateArchivePath } from "./pack-private-lib.ts";

const repo = process.cwd();
if (!fs.existsSync(path.join(repo, "private"))) {
  console.error("There is no private/ folder here.");
  process.exit(1);
}
const out = privateArchivePath(repo, os.homedir(), dayKey(new Date()), process.argv[2]);
process.umask(0o077); // the archive holds secrets: no access for anyone else, from the first byte
fs.mkdirSync(path.dirname(out), { recursive: true });
const r = spawnSync("tar", ["-czf", out, "-C", repo, "private"], { stdio: "inherit" });
if (r.status !== 0) {
  fs.rmSync(out, { force: true }); // never leave a partial archive behind
  process.exit(r.status ?? 1);
}
console.log(out);
