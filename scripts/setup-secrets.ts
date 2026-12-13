// npm run setup:secrets — prompts for each key with hidden input and saves it to private/secrets.env.
// Press Enter to keep a key's current value. Values are never printed, logged or passed as arguments.
import { SECRET_KEYS, invalidValue, parseEnv } from "./secrets-env.ts";
import { SECRETS_FILE, readSecretsText, saveSecrets } from "./secrets-file.ts";

if (!process.stdin.isTTY) {
  console.error("Run this in a terminal. Piped input is refused so keys never pass through shell history or files.");
  process.exit(1);
}

// Reads one line without echoing it. Ctrl-C quits without saving anything.
function askHidden(prompt: string): Promise<string> {
  return new Promise((resolve) => {
    process.stdout.write(prompt);
    const stdin = process.stdin;
    let value = "";
    stdin.setRawMode(true);
    stdin.resume();
    stdin.setEncoding("utf8");
    const onData = (chunk: string) => {
      for (const ch of chunk) {
        if (ch === "\u0003") {
          stdin.setRawMode(false);
          process.stdout.write("\nCancelled. Nothing was saved.\n");
          process.exit(130);
        } else if (ch === "\r" || ch === "\n") {
          stdin.setRawMode(false);
          stdin.pause();
          stdin.off("data", onData);
          process.stdout.write("\n");
          resolve(value);
          return;
        } else if (ch === "\u007f" || ch === "\b") {
          value = value.slice(0, -1);
        } else if (ch >= " ") {
          value += ch;
        }
      }
    };
    stdin.on("data", onData);
  });
}

const existing = parseEnv(readSecretsText());
const updates = new Map<string, string>();

console.log(`Saving to ${SECRETS_FILE}. Input is hidden. Press Enter to keep the current value.\n`);
for (const key of SECRET_KEYS) {
  const { name, label } = key;
  const prefix = "prefix" in key ? key.prefix : undefined;
  const notPrefix = "notPrefix" in key ? key.notPrefix : undefined;
  const state = existing.has(name) ? "set" : "not set";
  for (;;) {
    const value = await askHidden(`${label} [${name}, ${state}]: `);
    if (value === "") break;
    const problem = invalidValue(value, prefix, notPrefix);
    if (!problem) {
      updates.set(name, value);
      break;
    }
    console.log(`  That value ${problem}. Paste it again, or press Enter to skip.`);
  }
}

if (updates.size === 0) {
  console.log("\nNo changes.");
  process.exit(0);
}

saveSecrets(updates);
console.log(`\nSaved ${updates.size} key(s): ${[...updates.keys()].join(", ")}.`);
