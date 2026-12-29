// Refuses secrets and the user's personal details in git. Default: checks what is staged (run by the pre-commit hook).
// --all: checks every tracked file (run by npm run verify).
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { blockedPath, findKeys, hasPersonalDetail, PERSONAL_DETAILS_FILE, personalDetails } from "./secrets-rules.ts";

const all = process.argv.includes("--all");
const git = (...args: string[]) => execFileSync("git", args, { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });

let details: string[] = [];
try {
  details = personalDetails(readFileSync(PERSONAL_DETAILS_FILE, "utf8"));
} catch {
  // reported below, the same as an empty file
}
if (!details.length) {
  console.error(`Secret check stopped: ${PERSONAL_DETAILS_FILE} is missing, empty or unreadable.`);
  console.error("Create it with your name and email addresses, one per line, so the check can keep them out of git.");
  process.exit(1);
}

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
  if (hasPersonalDetail(file, text, details)) problems.push(`${file}: contains a name or email address listed in ${PERSONAL_DETAILS_FILE}`);
}

if (problems.length) {
  console.error("Secret check failed:\n  " + problems.join("\n  "));
  console.error("Secrets belong in private/secrets.env, and personal details stay in private/. Unstage the file or remove the value.");
  process.exit(1);
}
console.log(`Secret check passed (${files.length} ${all ? "tracked" : "staged"} files).`);
