import { test } from "node:test";
import assert from "node:assert/strict";
import { z } from "zod";
import { guard, parseBody } from "./api.ts";

const Body = z.object({ n: z.number() });
const post = (headers: Record<string, string>, body: unknown = { n: 1 }) =>
  new Request("http://127.0.0.1:3000/api/x", { method: "POST", headers: { host: "127.0.0.1:3000", "content-type": "application/json", ...headers }, body: JSON.stringify(body) });
const statusOf = async (r: Request) => {
  const out = await parseBody(r, Body);
  return "error" in out ? out.error.status : 200;
};

test("a local JSON post passes, with or without a charset", async () => {
  assert.equal(await statusOf(post({})), 200);
  assert.equal(await statusOf(post({ origin: "http://127.0.0.1:3000" })), 200);
  assert.equal(await statusOf(post({ "content-type": "application/json; charset=utf-8" })), 200);
  assert.equal(await statusOf(post({ host: "localhost:3000", origin: "http://localhost:3000" })), 200);
});

test("403 for a cross-origin page, a rebinding Host, and a null or malformed Origin", async () => {
  assert.equal(await statusOf(post({ origin: "https://evil.example" })), 403);
  assert.equal(await statusOf(post({ host: "evil.example:3000" })), 403);
  assert.equal(await statusOf(post({ host: "127.0.0.1" })), 403); // no port
  assert.equal(await statusOf(post({ origin: "null" })), 403);
  assert.equal(await statusOf(post({ origin: "not a url" })), 403);
});

test("the guard covers GET routes too", () => {
  const get = (headers: Record<string, string>) => new Request("http://127.0.0.1:3000/api/x", { headers: { host: "127.0.0.1:3000", ...headers } });
  assert.equal(guard(get({})), null);
  assert.equal(guard(get({ host: "rebind.example:3000" }))?.status, 403);
  assert.equal(guard(get({ origin: "null" }))?.status, 403);
});

test("415 unless the content type is exactly application/json", async () => {
  assert.equal(await statusOf(post({ "content-type": "text/plain" })), 415);
  assert.equal(await statusOf(post({ "content-type": "application/jsonp" })), 415);
  assert.equal(await statusOf(post({ "content-type": "text/plain; application/json" })), 415);
});

test("400 for a body that fails its contract or is not JSON", async () => {
  assert.equal(await statusOf(post({}, { n: "x" })), 400);
  const r = new Request("http://127.0.0.1:3000/api/x", { method: "POST", headers: { host: "127.0.0.1:3000", "content-type": "application/json" }, body: "{oops" });
  assert.equal(await statusOf(r), 400);
});
