// Pure helpers for npm run check:google, tested without touching Google.
import { createHash, randomBytes } from "node:crypto";

export const base64url = (buf: Buffer): string => buf.toString("base64url");

// PKCE (RFC 7636): the verifier stays in this process; Google only ever sees its hash.
export function pkcePair(): { verifier: string; challenge: string } {
  const verifier = base64url(randomBytes(32));
  return { verifier, challenge: base64url(createHash("sha256").update(verifier).digest()) };
}

// Google may grant fewer scopes than asked when a consent box is unticked.
export function missingScopes(granted: string, wanted: readonly string[]): string[] {
  const have = new Set(granted.split(" ").filter(Boolean));
  return wanted.filter((s) => !have.has(s));
}

// "Ann Lee <ann@example.com>" -> { name: "Ann Lee", domain: "example.com" }. Never keeps the local part.
export function senderOf(from: string): { name: string; domain: string } {
  const addr = (from.match(/<([^>]+)>/)?.[1] ?? from).trim();
  const domain = addr.includes("@") ? addr.split("@").pop()!.toLowerCase() : "unknown";
  const name = from.includes("<") ? from.replace(/<[^>]*>/, "").replace(/"/g, "").trim() : "";
  return { name: name || domain, domain };
}

// True for the label itself and any label nested under it ("0.Codesplosion/Acme"). Gmail does not
// count sub-label mail as being in the parent, so each sub-label is read on its own.
export function isUnderLabel(name: string, parent: string): boolean {
  return name === parent || name.startsWith(`${parent}/`);
}

// Counts items by key, most frequent first.
export function tally(keys: string[]): [string, number][] {
  const counts = new Map<string, number>();
  for (const k of keys) counts.set(k, (counts.get(k) ?? 0) + 1);
  return [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
}
