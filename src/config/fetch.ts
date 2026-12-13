// Limits for every outbound request, applied by src/lib/fetch.ts, the only way the app fetches.
export const FETCH = {
  timeoutMs: 10_000, // per request
  deadlineMs: 20_000, // whole fetch, including redirects
  maxRedirects: 5,
  userAgent: "CodesplosionDigest/0.1 (personal daily digest; one request per source per refresh)",
} as const;

// Hard rule: the app never requests anything from LinkedIn, however a link or redirect leads there.
export const NEVER_FETCH_HOSTS = /(^|\.)(linkedin\.com|lnkd\.in|licdn\.com)$/i;
