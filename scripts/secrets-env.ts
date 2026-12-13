// Reads and writes private/secrets.env (KEY=value lines). Pure, so it is tested without touching the real file.

// Every key the app reads. Setup prompts for these, in this order.
export const SECRET_KEYS = [
  { name: "GOOGLE_CLIENT_ID", label: "Google OAuth client ID" },
  { name: "GOOGLE_CLIENT_SECRET", label: "Google OAuth client secret" },
  { name: "ANTHROPIC_API_KEY", label: "Anthropic API key, writes briefs and priorities (not the Admin key)", notPrefix: "sk-ant-admin" },
  { name: "ANTHROPIC_ADMIN_KEY", label: "Anthropic Admin key, reads usage and cost only (starts sk-ant-admin)", prefix: "sk-ant-admin" },
  { name: "GITHUB_TOKEN", label: "GitHub fine-grained read-only token" },
  { name: "NOTION_TOKEN", label: "Notion \"Codesplosion\" connection token" },
] as const;

// Comments and unknown keys are kept as they are, so a hand edit is never lost.
export function parseEnv(text: string): Map<string, string> {
  const values = new Map<string, string>();
  for (const line of text.split("\n")) {
    const eq = line.indexOf("=");
    if (eq <= 0 || line.trimStart().startsWith("#")) continue;
    values.set(line.slice(0, eq).trim(), line.slice(eq + 1));
  }
  return values;
}

// A value is one line with no surrounding spaces; anything else is a paste mistake.
// `prefix` must start the value and `notPrefix` must not, so the two Anthropic keys can't be saved in each other's place.
export function invalidValue(value: string, prefix?: string, notPrefix?: string): string | null {
  if (value.length === 0) return "empty";
  if (/[\r\n]/.test(value)) return "contains a line break";
  if (value !== value.trim()) return "starts or ends with a space";
  if (value.startsWith("sk-ant-") && value.length < 40) return `is only ${value.length} characters, so the paste was cut short`;
  if (prefix && !value.startsWith(prefix)) return `doesn't start with ${prefix}, so it's a different kind of key`;
  if (notPrefix && value.startsWith(notPrefix)) return `starts with ${notPrefix}, so it's the other kind of key`;
  return null;
}

// Replaces each updated key on its own line and appends new keys at the end.
export function mergeEnv(text: string, updates: Map<string, string>): string {
  const pending = new Map(updates);
  const lines = text.length ? text.replace(/\n$/, "").split("\n") : [];
  const merged = lines.map((line) => {
    const eq = line.indexOf("=");
    if (eq <= 0 || line.trimStart().startsWith("#")) return line;
    const key = line.slice(0, eq).trim();
    if (!pending.has(key)) return line;
    const next = `${key}=${pending.get(key)}`;
    pending.delete(key);
    return next;
  });
  for (const [key, value] of pending) merged.push(`${key}=${value}`);
  return merged.join("\n") + "\n";
}
