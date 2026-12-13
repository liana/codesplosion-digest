// Refresh-token exchange and an in-memory access-token cache. The refresh tokens come from private/secrets.env,
// saved by `npm run check:google`; the app serves no sign-in route. Moved here from scripts/check-google.ts.
import { GOOGLE_ACCOUNTS, GOOGLE_API, GOOGLE_CLIENT_KEYS, type GoogleAccount } from "../../config/google.ts";
import { GoogleSignInNeeded } from "../../contracts/tasks-client.ts";
import { politeFetch } from "../fetch.ts";
import { getSecret } from "../secrets.ts";
import { GoogleError } from "./errors.ts";

export type FetchFn = (url: string, init?: RequestInit) => Promise<Response>;

export type TokenResult = { accessToken: string; expiresInSec: number; scope: string };

// The token endpoint refused. `code` is Google's short error name, such as invalid_grant for a revoked token.
export class TokenEndpointError extends Error {
  readonly status: number;
  readonly code: string;
  constructor(status: number, code: string, description: string) {
    super(`token endpoint ${status}: ${code} ${description}`.trim());
    this.name = "TokenEndpointError";
    this.status = status;
    this.code = code;
  }
}

// One call to the token endpoint with any grant (a refresh, or a sign-in code exchange).
export async function tokenRequest(
  params: Record<string, string>,
  client: { clientId: string; clientSecret: string },
  doFetch: FetchFn = politeFetch,
): Promise<Record<string, string>> {
  const res = await doFetch(GOOGLE_API.token, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: client.clientId, client_secret: client.clientSecret, ...params }),
  });
  const body = (await res.json().catch(() => ({}))) as Record<string, string>;
  if (!res.ok) throw new TokenEndpointError(res.status, body.error ?? "unknown", body.error_description ?? "");
  return body;
}

export async function refreshAccessToken(
  creds: { clientId: string; clientSecret: string; refreshToken: string },
  doFetch: FetchFn = politeFetch,
): Promise<TokenResult> {
  const body = await tokenRequest({ refresh_token: creds.refreshToken, grant_type: "refresh_token" }, creds, doFetch);
  return { accessToken: body.access_token, expiresInSec: Number(body.expires_in) || 3000, scope: body.scope ?? "" };
}

export interface TokenProvider {
  get(): Promise<string>;
  invalidate(staleToken: string): void; // drop the cached access token, after Google answered 401 to it; a newer token stays
}

type ProviderDeps = { doFetch?: FetchFn; secret?: (key: string) => string | undefined; now?: () => number };

const EARLY_MS = 60_000; // refresh a minute before the token expires

// Hands out a cached access token and exchanges the refresh token again only when it is near expiry, was rejected, or a new
// refresh token was saved. A missing or revoked refresh token throws GoogleSignInNeeded.
export function createTokenProvider(account: GoogleAccount, deps: ProviderDeps = {}): TokenProvider {
  const { doFetch = politeFetch, secret = getSecret, now = Date.now } = deps;
  let cached: { token: string; expiresAt: number; refreshToken: string } | null = null;
  let inflight: Promise<string> | null = null;

  async function exchange(refreshToken: string): Promise<string> {
    const clientId = secret(GOOGLE_CLIENT_KEYS.id);
    const clientSecret = secret(GOOGLE_CLIENT_KEYS.secret);
    if (!clientId || !clientSecret) throw new GoogleError("Google client ID and secret are missing. Run npm run setup:secrets.");
    try {
      const result = await refreshAccessToken({ clientId, clientSecret, refreshToken }, doFetch);
      cached = { token: result.accessToken, expiresAt: now() + result.expiresInSec * 1000 - EARLY_MS, refreshToken };
      return result.accessToken;
    } catch (err) {
      if (err instanceof TokenEndpointError) {
        if (err.code === "invalid_grant") throw new GoogleSignInNeeded(account);
        throw new GoogleError(`Google refused the sign-in check (${err.status} ${err.code}).`);
      }
      throw new GoogleError("Couldn't reach Google to sign in. Check the connection.");
    }
  }

  return {
    async get() {
      const refreshToken = secret(GOOGLE_ACCOUNTS[account].secretKey);
      if (!refreshToken) throw new GoogleSignInNeeded(account);
      if (cached && cached.refreshToken === refreshToken && cached.expiresAt > now()) return cached.token;
      inflight ??= exchange(refreshToken).finally(() => { inflight = null; });
      return inflight;
    },
    invalidate(staleToken) {
      // A caller whose request was rejected may arrive after another caller already exchanged for a fresh token. Keep that one.
      if (cached?.token === staleToken) cached = null;
    },
  };
}
