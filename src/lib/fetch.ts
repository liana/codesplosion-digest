// The only outbound fetch in the app: one timeout, one user agent, and the never-fetch host list.
import { FETCH, NEVER_FETCH_HOSTS } from "../config/fetch.ts";

export function isNeverFetch(url: string): boolean {
  try {
    return NEVER_FETCH_HOSTS.test(new URL(url).hostname);
  } catch {
    return false;
  }
}

export async function politeFetch(url: string, init: RequestInit = {}): Promise<Response> {
  if (isNeverFetch(url)) throw new Error(`Refusing to fetch ${new URL(url).hostname}.`);
  const res = await fetch(url, {
    ...init,
    headers: { "user-agent": FETCH.userAgent, ...init.headers },
    signal: AbortSignal.timeout(FETCH.timeoutMs),
    redirect: "manual",
  });
  // A redirect can lead anywhere, so follow it only after checking the target.
  if (res.status >= 300 && res.status < 400) {
    const to = res.headers.get("location");
    if (!to) return res;
    return politeFetch(new URL(to, url).toString(), init);
  }
  return res;
}
