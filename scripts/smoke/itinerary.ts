// Slice 2 owns this file (3b adds to it in wave 2): dossiers collapsing as meetings end, and Shutdown opening at 4:30.
import assert from "node:assert/strict";
import type { SmokeContext } from "./context.ts";

export async function itinerary(ctx: SmokeContext) {
  // 2. A dossier collapses when its meeting ends; shutdown opens at 16:30
  const { page, context } = await ctx.open(ctx.at(10, 15));
  ctx.step("dossiers are open before their meetings end");
  const northwind = page.locator('details[data-dossier="evt-northwind"]');
  await northwind.waitFor();
  assert.equal(await northwind.evaluate((e) => (e as HTMLDetailsElement).open), true);
  assert.equal(await page.locator('details[data-dossier="evt-larkspur"]').evaluate((e) => (e as HTMLDetailsElement).open), true);
  ctx.ok();

  ctx.step("a dossier collapses when its meeting ends");
  await page.clock.runFor(76 * 60_000); // 11:31
  await page.waitForFunction(() => !(document.querySelector('details[data-dossier="evt-northwind"]') as HTMLDetailsElement).open);
  assert.equal(await page.locator('details[data-dossier="evt-larkspur"]').evaluate((e) => (e as HTMLDetailsElement).open), true);
  ctx.ok();

  ctx.step("shutdown opens at 4:30");
  assert.equal(await page.getByText("What shipped today").count(), 0);
  await page.clock.runFor((16 * 60 + 31 - (11 * 60 + 31)) * 60_000);
  await page.getByText("What shipped today").waitFor();
  ctx.ok();
  await context.close();
}
