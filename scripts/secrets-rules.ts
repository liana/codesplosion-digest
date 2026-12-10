// Rules for what may never be committed. Pure, so it can be tested without git.

// Paths that hold secrets or personal data. Anything under private/ is always refused.
const BLOCKED_PATHS: RegExp[] = [
  /^private\//,
  /(^|\/)\.env($|\.(?!example$))/, // .env and .env.* except .env.example
  /\.db(-journal|-wal|-shm)?$/,
];

// Key shapes for the services this app connects to, plus private key blocks.
export const KEY_PATTERNS: { name: string; pattern: RegExp }[] = [
  { name: "Anthropic key", pattern: /sk-ant-[A-Za-z0-9_-]{20,}/ },
  { name: "GitHub token", pattern: /\b(ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{30,}\b|\bgithub_pat_[A-Za-z0-9_]{40,}\b/ },
  { name: "Google OAuth client secret", pattern: /GOCSPX-[A-Za-z0-9_-]{20,}/ },
  { name: "Google refresh token", pattern: /\b1\/\/0[A-Za-z0-9_-]{30,}/ },
  { name: "Google API key", pattern: /\bAIza[0-9A-Za-z_-]{35}\b/ },
  { name: "Private key", pattern: /-----BEGIN [A-Z ]*PRIVATE KEY-----/ },
];

export function blockedPath(path: string): boolean {
  return BLOCKED_PATHS.some((rule) => rule.test(path));
}

export function findKeys(text: string): string[] {
  return KEY_PATTERNS.filter((k) => k.pattern.test(text)).map((k) => k.name);
}
