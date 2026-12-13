import { test } from "node:test";
import assert from "node:assert/strict";
import { GoogleSignInNeeded } from "../../contracts/tasks-client.ts";
import { GoogleError, googleErrorResponse } from "./errors.ts";
import { createTokenProvider, type FetchFn } from "./token.ts";

const secrets = (over: Record<string, string | undefined> = {}) => {
  const map: Record<string, string | undefined> = {
    GOOGLE_CLIENT_ID: "invented-id",
    GOOGLE_CLIENT_SECRET: "invented-secret",
    GOOGLE_REFRESH_TOKEN_WORK: "invented-refresh-1",
    ...over,
  };
  return { map, secret: (k: string) => map[k] };
};

const tokenFetch = (calls: URLSearchParams[], reply: () => Response): FetchFn => async (_url, init) => {
  calls.push(init?.body as URLSearchParams);
  return reply();
};
const ok = (n: number) => () => Response.json({ access_token: `access-${n}`, expires_in: 3600, scope: "x" });

test("the access token is cached until it nears expiry, then exchanged again", async () => {
  const calls: URLSearchParams[] = [];
  let clock = 0;
  let n = 0;
  const provider = createTokenProvider("work", { doFetch: tokenFetch(calls, () => ok(++n)()), secret: secrets().secret, now: () => clock });
  assert.equal(await provider.get(), "access-1");
  assert.equal(await provider.get(), "access-1");
  assert.equal(calls.length, 1);
  assert.equal(calls[0].get("grant_type"), "refresh_token");
  clock = 3_600_000; // past expiry minus the early margin
  assert.equal(await provider.get(), "access-2");
});

test("invalidate drops the cache, and a newly saved refresh token is used at once", async () => {
  const calls: URLSearchParams[] = [];
  let n = 0;
  const s = secrets();
  const provider = createTokenProvider("work", { doFetch: tokenFetch(calls, () => ok(++n)()), secret: s.secret, now: () => 0 });
  const first = await provider.get();
  provider.invalidate(first);
  await provider.get();
  assert.equal(calls.length, 2);
  s.map.GOOGLE_REFRESH_TOKEN_WORK = "invented-refresh-2";
  await provider.get();
  assert.equal(calls.length, 3);
  assert.equal(calls[2].get("refresh_token"), "invented-refresh-2");
});

test("a missing refresh token needs sign-in without calling Google", async () => {
  const calls: URLSearchParams[] = [];
  const provider = createTokenProvider("work", { doFetch: tokenFetch(calls, ok(1)), secret: secrets({ GOOGLE_REFRESH_TOKEN_WORK: undefined }).secret });
  await assert.rejects(provider.get(), GoogleSignInNeeded);
  assert.equal(calls.length, 0);
});

test("a revoked refresh token (invalid_grant) needs sign-in; any other refusal is a plain Google error", async () => {
  const revoked = createTokenProvider("work", { doFetch: async () => Response.json({ error: "invalid_grant" }, { status: 400 }), secret: secrets().secret });
  await assert.rejects(revoked.get(), GoogleSignInNeeded);
  const down = createTokenProvider("work", { doFetch: async () => Response.json({ error: "backend_error" }, { status: 503 }), secret: secrets().secret });
  await assert.rejects(down.get(), (e: Error) => e instanceof GoogleError && /503/.test(e.message) && !/invented/.test(e.message));
  const offline = createTokenProvider("work", { doFetch: async () => { throw new Error("socket hang up"); }, secret: secrets().secret });
  await assert.rejects(offline.get(), GoogleError);
});

test("routes answer sign-in needed with 401 and other Google errors with 502", async () => {
  const signIn = googleErrorResponse(new GoogleSignInNeeded("work"));
  assert.equal(signIn?.status, 401);
  assert.match(((await signIn?.json()) as { error: string }).error, /npm run check:google -- --sign-in/);
  assert.equal(googleErrorResponse(new GoogleError("x"))?.status, 502);
  assert.equal(googleErrorResponse(new Error("other")), null);
});

test("two concurrent get() calls share one exchange", async () => {
  const calls: URLSearchParams[] = [];
  let n = 0;
  const provider = createTokenProvider("work", { doFetch: tokenFetch(calls, () => ok(++n)()), secret: secrets().secret, now: () => 0 });
  const [a, b] = await Promise.all([provider.get(), provider.get()]);
  assert.equal(a, "access-1");
  assert.equal(b, "access-1");
  assert.equal(calls.length, 1);
});

test("invalidate(staleToken) clears only a cache that still holds that token", async () => {
  const calls: URLSearchParams[] = [];
  let n = 0;
  const provider = createTokenProvider("work", { doFetch: tokenFetch(calls, () => ok(++n)()), secret: secrets().secret, now: () => 0 });
  const stale = await provider.get(); // access-1
  provider.invalidate(stale);
  const fresh = await provider.get(); // access-2
  assert.equal(fresh, "access-2");
  provider.invalidate(stale); // a late 401 for the old token must not throw away the new one
  assert.equal(await provider.get(), "access-2");
  assert.equal(calls.length, 2);
});
