// The only outbound fetch in the app. It allows https only, never LinkedIn, never loopback or private networks,
// follows at most FETCH.maxRedirects hops by hand (checking every hop), and gives the whole call one deadline.
import { FETCH, NEVER_FETCH_HOSTS } from "../config/fetch.ts";

// Lower-case, no brackets around IPv6, no trailing dot ("linkedin.com." is still linkedin.com).
function normalizeHost(hostname: string): string {
  return hostname.toLowerCase().replace(/^\[|\]$/g, "").replace(/\.+$/, "");
}

export function isNeverFetch(url: string): boolean {
  try {
    return NEVER_FETCH_HOSTS.test(normalizeHost(new URL(url).hostname));
  } catch {
    return false;
  }
}

// Loopback, link-local and private-range targets: 127/8, ::1, 10/8, 172.16/12, 192.168/16, 169.254/16, localhost.
export function isPrivateHost(hostname: string): boolean {
  const h = normalizeHost(hostname);
  if (h === "localhost" || h.endsWith(".localhost") || h === "0.0.0.0") return true;
  const v4 = h.match(/^(?:::ffff:)?(\d+)\.(\d+)\.(\d+)\.(\d+)$/);
  if (v4) {
    const [a, b] = [Number(v4[1]), Number(v4[2])];
    return a === 127 || a === 10 || a === 0 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 169 && b === 254);
  }
  if (h.includes(":")) return h === "::1" || h === "::" || /^f[cd]/.test(h) || /^fe[89ab]/.test(h) || h.startsWith("::ffff:"); // loopback, ULA, link-local, mapped
  return false;
}

function assertFetchable(url: URL): void {
  if (url.protocol !== "https:") throw new Error(`Refusing to fetch ${url.protocol} URLs; only https is allowed.`);
  if (isNeverFetch(url.href)) throw new Error(`Refusing to fetch ${normalizeHost(url.hostname)}.`);
  if (isPrivateHost(url.hostname)) throw new Error(`Refusing to fetch the local or private address ${normalizeHost(url.hostname)}.`);
}

// On a cross-host hop only these headers survive; everything else (authorization, cookie, x-api-key, anthropic-*) is dropped.
const KEEP_ACROSS_HOSTS = new Set(["accept", "accept-language", "user-agent", "if-none-match", "if-modified-since"]);

const REDIRECTS = new Set([301, 302, 303, 307, 308]);

export async function politeFetch(url: string, init: RequestInit = {}): Promise<Response> {
  const deadline = AbortSignal.timeout(FETCH.deadlineMs);
  let target = new URL(url);
  let method = init.method ?? "GET";
  let body = init.body;
  const headers = new Headers(init.headers);
  if (!headers.has("user-agent")) headers.set("user-agent", FETCH.userAgent);

  for (let hop = 0; ; hop++) {
    assertFetchable(target);
    const res = await fetch(target, {
      ...init,
      method,
      body,
      headers,
      signal: AbortSignal.any([deadline, AbortSignal.timeout(FETCH.timeoutMs)]),
      redirect: "manual",
    });
    const location = res.headers.get("location");
    if (!REDIRECTS.has(res.status) || !location) return res;
    if (hop >= FETCH.maxRedirects) throw new Error(`Stopped after ${FETCH.maxRedirects} redirects.`);
    const next = new URL(location, target);
    if (next.host !== target.host) {
      // A different host gets a plain GET and none of the caller's credentials.
      method = "GET";
      body = undefined;
      for (const name of [...headers.keys()]) if (!KEEP_ACROSS_HOSTS.has(name)) headers.delete(name);
    } else if (res.status === 303) {
      method = "GET";
      body = undefined;
    }
    target = next;
  }
}
