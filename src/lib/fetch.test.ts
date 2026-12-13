import { test } from "node:test";
import assert from "node:assert/strict";
import { isNeverFetch, politeFetch } from "./fetch.ts";

test("LinkedIn and its subdomains are never fetched", async () => {
  for (const url of ["https://linkedin.com/in/x", "https://www.linkedin.com/in/x", "https://media.licdn.com/a.png", "https://lnkd.in/abc"]) {
    assert.equal(isNeverFetch(url), true, url);
    await assert.rejects(() => politeFetch(url), /Refusing to fetch/);
  }
  assert.equal(isNeverFetch("https://notlinkedin.com/"), false);
  assert.equal(isNeverFetch("https://example.com/linkedin.com"), false);
});
