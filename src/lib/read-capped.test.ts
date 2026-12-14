import { test } from "node:test";
import assert from "node:assert/strict";
import { readCapped } from "./read-capped.ts";

const stream = (chunks: string[], onPull?: () => void) => {
  let i = 0;
  return new Response(new ReadableStream({ pull(c) { onPull?.(); if (i < chunks.length) c.enqueue(new TextEncoder().encode(chunks[i++])); else c.close(); } }));
};

test("a body under the cap is read whole", async () => {
  assert.equal(await readCapped(stream(["abc", "def"]), 10), "abcdef");
  assert.equal(await readCapped(new Response(null), 10), "");
});

test("a body streamed past the cap is abandoned, not read to the end", async () => {
  let pulls = 0;
  await assert.rejects(readCapped(stream(Array.from({ length: 1_000 }, () => "xxxxxxxxxx"), () => pulls++), 100), /larger than 100 bytes/);
  assert.ok(pulls < 20, `pulled ${pulls} chunks`);
});

test("a declared length over the cap is refused before reading", async () => {
  const res = new Response("tiny", { headers: { "content-length": "5000" } });
  await assert.rejects(readCapped(res, 100), /larger than/);
});
