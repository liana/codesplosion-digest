// Reads and saves private/secrets.env. Saving merges updates into the file, writes atomically and keeps it owner-only.
import { chmodSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { mergeEnv } from "./secrets-env.ts";

const DIR = "private";
export const SECRETS_FILE = `${DIR}/secrets.env`;

export function readSecretsText(): string {
  return existsSync(SECRETS_FILE) ? readFileSync(SECRETS_FILE, "utf8") : "";
}

export function saveSecrets(updates: Map<string, string>): void {
  mkdirSync(DIR, { recursive: true, mode: 0o700 });
  const tmp = `${SECRETS_FILE}.tmp`;
  writeFileSync(tmp, mergeEnv(readSecretsText(), updates), { mode: 0o600 });
  renameSync(tmp, SECRETS_FILE);
  chmodSync(SECRETS_FILE, 0o600); // owner read and write only, even if the file existed with looser permissions
}
