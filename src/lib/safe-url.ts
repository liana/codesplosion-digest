// Feed links are untrusted. Only http and https links are stored or rendered; javascript:, data: and the rest are dropped.
export function safeLink(raw: string | null | undefined): string | null {
  if (!raw) return null;
  try {
    const url = new URL(raw.trim());
    return url.protocol === "https:" || url.protocol === "http:" ? url.href : null;
  } catch {
    return null;
  }
}
