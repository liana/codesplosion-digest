// Refuses secrets in git. Default: checks what is staged (run by the pre-commit hook).
// --all: checks every tracked file (run by npm run verify).
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { blockedPath, findKeys } from "./secrets-rules.ts";

const all = process.argv.includes("--all");
const git = (...args: string[]) => execFileSync("git", args, { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });

const files = (all ? git("ls-files") : git("diff", "--cached", "--name-only", "--diff-filter=ACMR"))
  .split("\n")
  .filter(Boolean);

const problems: string[] = [];
for (const file of files) {
  if (blockedPath(file)) {
    problems.push(`${file}: this path never goes in git`);
    continue;
  }
  let text: string;
  try {
    text = all ? readFileSync(file, "utf8") : git("show", `:${file}`); // --all reads the working copy, so uncommitted edits are checked too
  } catch {
    continue; // deleted from the working copy, or unreadable
  }
  for (const name of findKeys(text)) problems.push(`${file}: matches the shape of a secret (${name})`);
}

if (problems.length) {
  console.error("Secret check failed:\n  " + problems.join("\n  "));
  console.error("Secrets belong in private/secrets.env. Unstage the file or remove the value.");
  process.exit(1);
}
console.log(`Secret check passed (${files.length} ${all ? "tracked" : "staged"} files).`);
