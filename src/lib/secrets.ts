// The app's only reader of private/secrets.env. Read on every call, so a re-sign-in takes effect without a restart.
// DIGEST_SECRETS_FILE points tests and the smoke run at an invented file, so they never read real secrets.
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { parseEnv } from "../../scripts/secrets-env.ts";

export const secretsFile = () => process.env.DIGEST_SECRETS_FILE ?? path.join(process.cwd(), "private", "secrets.env");

export function getSecret(key: string): string | undefined {
  const file = secretsFile();
  if (!existsSync(/* turbopackIgnore: true */ file)) return undefined;
  const value = parseEnv(readFileSync(/* turbopackIgnore: true */ file, "utf8")).get(key);
  return value ? value : undefined;
}
