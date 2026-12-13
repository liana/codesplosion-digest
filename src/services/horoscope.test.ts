import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { firstSentences, virgoFromAstrostyle } from "./horoscope.ts";
import { parseFeed, stripHtml } from "./parse.ts";

const feed = () => parseFeed(readFileSync(new URL("../../test/fixtures/astrostyle-sample.xml", import.meta.url), "utf8"));

test("the Virgo reading comes from the newest dated daily post", () => {
  const r = virgoFromAstrostyle(feed(), new Date("2026-11-08T12:00:00Z"));
  assert.ok(r);
  assert.match(r.text, /^Invented sample reading for testing, Virgo\./);
  assert.ok(!r.text.includes("Aries"));
  assert.equal(firstSentences(r.text, 2), "Invented sample reading for testing, Virgo. A plan you set aside comes back into focus.");
  assert.equal(firstSentences(r.text), "Invented sample reading for testing, Virgo. A plan you set aside comes back into focus. Say yes to the small invitation.");
});

test("no dated post in the last 50 hours means no horoscope", () => {
  assert.equal(virgoFromAstrostyle(feed(), new Date("2026-11-12T12:00:00Z")), null);
});

test("html entities decode, including double-escaped ones", () => {
  assert.equal(stripHtml("Hims &amp;amp; Hers"), "Hims & Hers");
  assert.equal(stripHtml("<p>It&#8217;s fine</p>"), "It’s fine");
});

test("character references decode, hex with x or X, and a bad code point keeps its original text", () => {
  assert.equal(stripHtml("&#x41;&#X42;&#67;"), "ABC");
  assert.equal(stripHtml("a &#99999999; b"), "a &#99999999; b");
  assert.equal(stripHtml("a &#xFFFFFFFF; b"), "a &#xFFFFFFFF; b");
  assert.equal(stripHtml("&bogus; stays"), "&bogus; stays");
});
