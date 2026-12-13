import { test } from "node:test";
import assert from "node:assert/strict";
import { safeLink } from "./safe-url.ts";

test("only http and https links pass", () => {
  assert.equal(safeLink("https://site.example/a?b=1"), "https://site.example/a?b=1");
  assert.equal(safeLink("http://site.example/a"), "http://site.example/a");
  for (const bad of ["javascript:alert(1)", "JaVaScRiPt:alert(1)", "data:text/html,x", "mailto:a@site.example", "//site.example/a", "not a url", "", null, undefined]) {
    assert.equal(safeLink(bad), null, String(bad));
  }
});
