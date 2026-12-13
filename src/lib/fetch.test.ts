import { test, afterEach } from "node:test";
import assert from "node:assert/strict";
import { FETCH } from "../config/fetch.ts";
import { isNeverFetch, isPrivateHost, politeFetch } from "./fetch.ts";

const realFetch = globalThis.fetch;
afterEach(() => { globalThis.fetch = realFetch; });

type Call = { url: string; method?: string; body?: unknown; headers: Headers };
function stub(handler: (url: URL, call: Call) => Response): Call[] {
  const calls: Call[] = [];
  globalThis.fetch = (async (input: URL | string, init?: RequestInit) => {
    const url = new URL(String(input));
    const call = { url: url.href, method: init?.method, body: init?.body, headers: new Headers(init?.headers) };
    calls.push(call);
    return handler(url, call);
  }) as typeof fetch;
  return calls;
}
const redirect = (to: string, status = 302) => new Response(null, { status, headers: { location: to } });

test("LinkedIn and its subdomains are never fetched, including with a trailing dot", async () => {
  for (const url of ["https://linkedin.com/in/x", "https://www.linkedin.com/in/x", "https://media.licdn.com/a.png", "https://lnkd.in/abc", "https://www.linkedin.com./in/x"]) {
    assert.equal(isNeverFetch(url), true, url);
    await assert.rejects(() => politeFetch(url), /Refusing to fetch/);
  }
  assert.equal(isNeverFetch("https://notlinkedin.com/"), false);
  assert.equal(isNeverFetch("https://example.com/linkedin.com"), false);
});

test("an allowed host that redirects to LinkedIn is refused", async () => {
  const calls = stub((url) => (url.hostname === "news.example" ? redirect("https://www.linkedin.com/feed") : new Response("no")));
  await assert.rejects(() => politeFetch("https://news.example/a"), /Refusing to fetch/);
  assert.equal(calls.length, 1);
});

test("a redirect loop stops at the limit", async () => {
  const calls = stub((url) => redirect(url.href));
  await assert.rejects(() => politeFetch("https://loop.example/"), /redirects/);
  assert.equal(calls.length, FETCH.maxRedirects + 1);
});

test("only https is allowed, on the first request and on a redirect", async () => {
  stub(() => new Response("ok"));
  await assert.rejects(() => politeFetch("http://news.example/"), /only https/);
  stub((url) => (url.hostname === "news.example" ? redirect("http://news.example/plain") : new Response("ok")));
  await assert.rejects(() => politeFetch("https://news.example/"), /only https/);
});

test("loopback, link-local and private targets are refused, even through a redirect", async () => {
  for (const h of ["localhost", "127.0.0.1", "127.9.9.9", "10.1.2.3", "172.16.0.1", "172.31.255.1", "192.168.1.1", "169.254.169.254", "[::1]", "localhost."]) {
    assert.equal(isPrivateHost(h.replace(/^\[|\]$/g, "")), true, h);
    await assert.rejects(() => politeFetch(`https://${h}/x`), /Refusing to fetch/, h);
  }
  assert.equal(isPrivateHost("172.32.0.1"), false);
  assert.equal(isPrivateHost("api.open-meteo.com"), false);
  stub((url) => (url.hostname === "news.example" ? redirect("https://169.254.169.254/latest") : new Response("no")));
  await assert.rejects(() => politeFetch("https://news.example/"), /private address/);
});

test("a host change drops the body, the method and the credentials; the same host keeps them", async () => {
  const calls = stub((url) => {
    if (url.pathname === "/start") return redirect("https://b.example/next", 307);
    if (url.pathname === "/same") return redirect("/done", 307);
    return new Response("ok");
  });
  await politeFetch("https://a.example/start", { method: "POST", body: "secret", headers: { authorization: "Bearer x" } });
  assert.equal(calls[0].headers.get("authorization"), "Bearer x");
  assert.equal(calls[1].method, "GET");
  assert.equal(calls[1].body, undefined);
  assert.equal(calls[1].headers.get("authorization"), null);
  assert.ok(calls[1].headers.get("user-agent"));

  const same = stub((url) => (url.pathname === "/same" ? redirect("/done", 307) : new Response("ok")));
  await politeFetch("https://a.example/same", { method: "POST", body: "keep", headers: { authorization: "Bearer x" } });
  assert.equal(same[1].method, "POST");
  assert.equal(same[1].headers.get("authorization"), "Bearer x");
});

test("a cross-host redirect forwards no credential headers, whatever their names", async () => {
  const calls = stub((url) => (url.hostname === "a.example" ? redirect("https://b.example/next") : new Response("ok")));
  await politeFetch("https://a.example/start", {
    headers: { "x-api-key": "k", authorization: "Bearer x", cookie: "c=1", "anthropic-version": "v", "anthropic-beta": "b", accept: "application/json" },
  });
  assert.equal(calls.length, 2);
  for (const h of ["x-api-key", "authorization", "cookie", "anthropic-version", "anthropic-beta"]) assert.equal(calls[1].headers.get(h), null, h);
  assert.equal(calls[1].headers.get("accept"), "application/json");
  assert.equal(calls[0].headers.get("x-api-key"), "k");
});
