// Slices 4a and 4b: the three newsletter pages on fixture feeds and invented newsletter mail. Dates in test/fixtures/stub/feeds.mjs are relative to the run.
import assert from "node:assert/strict";
import fs from "node:fs";
import nodePath from "node:path";
import type { Page } from "playwright";
import type { SmokeContext } from "./context.ts";

async function openLane(ctx: SmokeContext, path: string) {
  const { page, context } = await ctx.open(ctx.at(10, 15));
  await page.goto(`${ctx.base}${path}`);
  return { page, context };
}

// Full-page screenshots of one lane at desktop and mobile width, kept in test-results/ for the browser check.
async function shoot(ctx: SmokeContext, path: string, name: string) {
  fs.mkdirSync(nodePath.join(ctx.root, "test-results"), { recursive: true });
  for (const [size, width, height] of [["desktop", 1280, 900], ["mobile", 390, 844]] as const) {
    const { page, context } = await ctx.open(ctx.at(10, 15), width, height);
    await page.goto(`${ctx.base}${path}`);
    await page.locator(".nv-hero").waitFor();
    await page.screenshot({ path: nodePath.join(ctx.root, "test-results", `news-${name}-${size}.png`), fullPage: true });
    await context.close();
  }
}

const texts = (page: Page, selector: string) => page.locator(selector).allTextContents();

export async function news(ctx: SmokeContext) {
  ctx.step("AI page refreshes on open: hero, card link, filtered Zapier, stale flag");
  const ai = await openLane(ctx, "/ai");
  await ai.page.locator(".nv-hero").waitFor();
  assert.equal(await ai.page.locator(".nv-hero .nv-title").textContent(), "Smoke hero: a notebook on agent evals");
  assert.match((await ai.page.locator(".nv-hero .nv-summary").textContent()) ?? "", /^Invented note on how to grade an agent run & keep the grader honest\.$/);
  const link = ai.page.locator('.nv-card a[href="https://automation.example/ai-inbox"]');
  assert.equal(await link.getAttribute("target"), "_blank");
  assert.equal(await ai.page.locator('a[href="https://automation.example/calendars"]').count(), 0); // not an AI story
  const flag = ai.page.locator(".nv-key .nv-stale", { hasText: "Paul Duvall" });
  assert.match((await flag.locator(".nv-flag").textContent()) ?? "", /Nothing in 30 days/);
  assert.equal(await ai.page.locator(".nv-key li:not(.nv-stale) .nv-flag").count(), 0);
  assert.equal(await ai.page.locator(".nv-card .nv-summary", { hasText: "<" }).count(), 0);
  // An inbox issue sits beside the feed items, with its sender as the source, its opening lines decoded, and a link to Gmail.
  const issue = ai.page.locator(".nv-card", { hasText: "Smoke inbox issue: grading agents in practice" });
  assert.equal(await issue.locator(".nv-source").textContent(), "Invented Agent Weekly");
  assert.equal(await issue.locator(".nv-summary").textContent(), "Opening lines of the invented issue on how it's graded & why.");
  const gmailLink = (await issue.locator("a").getAttribute("href")) ?? "";
  assert.match(gmailLink, /^https:\/\/mail\.google\.com\/mail\/\?authuser=someone%40example\.com#all\/smokeai1$/);
  assert.equal(await issue.locator("a").getAttribute("target"), "_blank");
  assert.equal(await ai.page.locator(".nv-key li", { hasText: "AI newsletters" }).locator(".nv-flag").count(), 0);
  await ai.context.close();
  ctx.ok();

  ctx.step("Healthcare names the failing feed, shows an OOP issue, skips a Health Tech Nerds email, drops the script link, and Refresh posts its scope");
  const health = await openLane(ctx, "/healthcare");
  await health.page.locator(".nv-hero").waitFor();
  await health.page.getByText("TechCrunch Biotech & Health didn't load.").waitFor();
  assert.deepEqual(await texts(health.page, ".nv-title"), ["Invented report on a hospital scheduling tool", "Smoke OOP issue: a bill nobody could read", "Invented weekly reads for health tech"]);
  const oop = health.page.locator(".nv-card", { hasText: "Smoke OOP issue" });
  assert.equal(await oop.locator(".nv-source").textContent(), "Out of Pocket Invented");
  assert.equal(await health.page.getByText("Smoke skipped issue from the nerds list").count(), 0); // Health Tech Nerds is read from its feed only
  assert.equal(await health.page.locator('a[href^="javascript:"]').count(), 0);
  const posted = health.page.waitForRequest((r) => r.url().endsWith("/api/refresh") && r.method() === "POST");
  await health.page.getByRole("button", { name: "Refresh" }).click();
  assert.deepEqual((await posted).postDataJSON(), { scope: "NEWS_HEALTHCARE" });
  await health.page.locator(".nv-hero").waitFor();
  await health.context.close();
  ctx.ok();

  ctx.step("Home & Design shows the podcast episode with its summary and link, and names the 404 feed");
  const home = await openLane(ctx, "/home-design");
  await home.page.locator(".nv-hero").waitFor();
  await home.page.getByText("AEC Business didn't load.").waitFor();
  const episode = home.page.locator(".nv-card", { hasText: "Invented episode: showrooms and rugs" });
  assert.match((await episode.locator(".nv-summary").textContent()) ?? "", /^Host talks with a fictional rug maker/);
  assert.equal(await episode.locator("a").getAttribute("href"), "https://show.example/episodes/showrooms");
  assert.equal(await home.page.locator(".nv-hero .nv-title").textContent(), "Invented brief on studio billing");
  await home.context.close();
  ctx.ok();

  ctx.step("news screenshots");
  await shoot(ctx, "/ai", "ai");
  await shoot(ctx, "/healthcare", "healthcare");
  await shoot(ctx, "/home-design", "home-design");
  ctx.ok();
}
