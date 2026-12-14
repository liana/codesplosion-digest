// Slice 1: the context banner, check-ins, editing a past day and the heatmap.
import assert from "node:assert/strict";
import type { Page } from "playwright";
import type { SmokeContext } from "./context.ts";

const cell = (page: Page, date: string) => page.locator(`.cell[data-date="${date}"]`);
const halves = (page: Page, date: string) => cell(page, date).locator("i").evaluateAll((els) => els.map((e) => (e as HTMLElement).style.backgroundColor));

export async function banner(ctx: SmokeContext) {
  // 1. Banner, check-ins, edit and clear a past day, heatmap
  const { page, context } = await ctx.open(ctx.at(8, 0));
  ctx.step("banner opens with weather, quote and horoscope");
  await page.locator("#banner").waitFor();
  await page.getByText("34°").waitFor();
  await page.getByText("Snow", { exact: true }).waitFor();
  await page.getByText("set city").waitFor();
  await page.getByText("Invented smoke quote about steady work.").waitFor();
  await page.getByText("Invented smoke-test reading, Virgo.").waitFor();
  ctx.ok();

  ctx.step("a check-in never collapses the banner; only Collapse does");
  await page.locator('[data-slot="morning"]').getByRole("button", { name: "Good" }).click();
  await page.locator('[data-slot="morning"]').getByRole("button", { name: "Good", pressed: true }).waitFor();
  assert.equal(await page.locator("#strip").count(), 0);
  await page.getByRole("button", { name: /Collapse/ }).click();
  await page.locator("#strip").waitFor();
  assert.match((await page.locator("#strip").textContent()) ?? "", /Morning\s*😊/);
  ctx.ok();

  ctx.step("expand, evening check-in, and the heatmap updates");
  await page.getByRole("button", { name: /Expand/ }).click();
  await page.locator("#banner").waitFor();
  await page.locator('[data-slot="evening"]').getByRole("button", { name: "Okay" }).click();
  await page.locator('[data-slot="evening"]').getByRole("button", { name: "Okay", pressed: true }).waitFor();
  assert.equal(await page.locator("#strip").count(), 0);
  assert.deepEqual(await halves(page, ctx.todayKey), ["rgb(141, 181, 150)", "rgb(220, 229, 214)"]);
  ctx.ok();

  ctx.step("edit a past day, then clear it");
  await cell(page, ctx.yesterdayKey).click();
  await page.getByText(/^Editing /).waitFor();
  await page.locator('[data-slot="morning"]').getByRole("button", { name: "Rough" }).click();
  await page.waitForFunction((d) => (document.querySelector(`.cell[data-date="${d}"] i`) as HTMLElement)?.style.backgroundColor === "rgb(240, 217, 181)", ctx.yesterdayKey);
  await page.locator('[data-slot="morning"]').getByRole("button", { name: "Rough" }).click(); // same emoji again clears
  await page.waitForFunction((d) => (document.querySelector(`.cell[data-date="${d}"] i`) as HTMLElement)?.style.backgroundColor === "transparent", ctx.yesterdayKey);
  await page.getByRole("button", { name: "Back to today" }).click();
  assert.equal(await page.getByText(/^Editing /).count(), 0);
  ctx.ok();

  ctx.step("check-ins survive a reload");
  await page.reload();
  await page.locator("#strip").waitFor(); // both check-ins recorded, so the banner starts collapsed
  await page.getByRole("button", { name: /Expand/ }).click();
  await cell(page, ctx.todayKey).waitFor();
  assert.deepEqual(await halves(page, ctx.todayKey), ["rgb(141, 181, 150)", "rgb(220, 229, 214)"]);
  ctx.ok();
  await context.close();
}
