// Slice 2 owns this file: checking off a task, roll-forward, the shipped note, early shutdown and the priority, against the stubbed Google Tasks.
import assert from "node:assert/strict";
import type { Page } from "playwright";
import { nextBusinessDay, weekdayName } from "../../src/lib/dates.ts";
import type { SmokeContext } from "./context.ts";

const box = (page: Page, id: string) => page.locator(`[data-task="${id}"] input`);
const count = (page: Page) => page.locator("aside .card-head .label").filter({ hasText: /\d+ of \d+ done/ });

export async function tasks(ctx: SmokeContext) {
  const next = weekdayName(nextBusinessDay(ctx.todayKey));

  // Stub Google holds: 4 open due today or earlier (one overdue, one whose write fails), 1 done today, plus a task with no date and one due later.
  let { page, context } = await ctx.open(ctx.at(10, 15));
  ctx.step("today's tasks come from Google Tasks: due today or earlier or undated, plus done today");
  await page.locator('[data-task="s-send"]').waitFor(); // the page may also name it in tomorrow's draft, when the server clock is past 4:30
  for (const title of ["Draft the sprint demo outline", "Update the pilot pricing sheet", "Book the offsite venue", "Reply about the data export"]) {
    await page.getByText(title).waitFor();
  }
  await page.getByText("Someday shelf project").waitFor();
  const order = await page.locator("[data-task] label span").allTextContents();
  assert.ok(order.indexOf("Update the pilot pricing sheet") < order.indexOf("Send the invoice reminder"), "overdue leads the dated tasks");
  assert.ok(order.indexOf("Book the offsite venue") < order.indexOf("Someday shelf project"), "undated tasks follow the dated ones");
  assert.ok(order.indexOf("Someday shelf project") < order.indexOf("Reply about the data export"), "done tasks come last");
  assert.equal(await page.getByText("Plan the spring workshop").count(), 0);
  await page.getByText(/overdue, due/).waitFor();
  assert.match((await count(page).textContent()) ?? "", /1 of 6 done/);
  ctx.ok();

  ctx.step("a failed write rolls the checkbox back and names the failure");
  await box(page, "s-fail").click();
  await page.getByRole("alert").filter({ hasText: /"Book the offsite venue" wasn't marked done/ }).waitFor();
  assert.equal(await box(page, "s-fail").isChecked(), false);
  assert.match((await count(page).textContent()) ?? "", /1 of 6 done/);
  ctx.ok();

  ctx.step("checking off a task completes it in Google and it stays done after a reload");
  await box(page, "s-draft").click();
  await page.waitForFunction(() => /2 of 6 done/.test(document.body.textContent ?? ""));
  await page.reload();
  await page.getByText("Send the invoice reminder").waitFor();
  assert.equal(await box(page, "s-draft").isChecked(), true);
  assert.match((await count(page).textContent()) ?? "", /2 of 6 done/);
  ctx.ok();

  ctx.step("unchecking a task marks it not done in Google, and checking it again marks it done");
  await box(page, "s-draft").click();
  await page.waitForFunction(() => /1 of 6 done/.test(document.body.textContent ?? ""));
  await page.reload();
  await page.getByText("Send the invoice reminder").waitFor();
  assert.equal(await box(page, "s-draft").isChecked(), false);
  await box(page, "s-draft").click();
  await page.waitForFunction(() => /2 of 6 done/.test(document.body.textContent ?? ""));
  ctx.ok();

  ctx.step("the priority card edits and saves, and keeps it after a reload");
  await page.getByText("No priority chosen yet.").waitFor();
  await page.getByRole("button", { name: "Type one" }).click();
  await page.getByLabel("Top priority").fill("Send the discovery summary");
  await page.getByRole("button", { name: "Save priority" }).click();
  await page.locator(".prio", { hasText: "Send the discovery summary" }).waitFor();
  await page.reload();
  await page.locator(".prio", { hasText: "Send the discovery summary" }).waitFor();
  ctx.ok();
  await context.close();

  ({ page, context } = await ctx.open(ctx.at(16, 31)));
  ctx.step("shutdown lists what shipped and keeps the shipped note");
  await page.getByText("What shipped today").waitFor();
  const shipped = page.locator(".shipped");
  await shipped.getByText("Draft the sprint demo outline").waitFor();
  await shipped.getByText("Reply about the data export").waitFor();
  await page.getByRole("button", { name: "Add a line" }).click();
  await page.getByLabel("What shipped").fill("Wrapped the demo outline");
  await page.getByRole("button", { name: "Cancel" }).click();
  await page.getByText("No line about what shipped yet.").waitFor(); // Cancel saves nothing
  await page.getByRole("button", { name: "Add a line" }).click();
  await page.getByLabel("What shipped").fill("Wrapped the demo outline");
  await page.getByRole("button", { name: "Save note" }).click();
  await shipped.locator(".note", { hasText: "Wrapped the demo outline" }).waitFor();
  await page.reload();
  await page.getByText("What shipped today").waitFor();
  await page.locator(".shipped .note", { hasText: "Wrapped the demo outline" }).waitFor();
  ctx.ok();

  ctx.step(`roll-forward moves the 3 dated tasks to ${next} and leaves the undated one`);
  await page.getByRole("button", { name: `Move 3 dated tasks to ${next}` }).click();
  await page.getByText(/Dated tasks moved to/).waitFor();
  await page.waitForFunction(() => /2 of 3 done/.test(document.body.textContent ?? ""));
  await page.getByText("Someday shelf project").waitFor(); // the undated task stays, unmoved
  assert.equal(await page.locator('[data-task="s-send"]').count(), 0); // the draft below also names this task
  await page.reload();
  await page.getByText("What shipped today").waitFor();
  await page.getByText(/Dated tasks moved to/).waitFor();
  assert.equal(await page.locator('[data-task="s-send"]').count(), 0); // the draft below also names this task
  ctx.ok();

  // Shutting down is recorded before tomorrow's priority is looked at: the draft is made only at shutdown, and the stub
  // server's own clock is not 4:30, so the recorded shutdown is what opens it.
  const early = await ctx.open(ctx.at(10, 15));
  ctx.step("Shut down now opens Shutdown early, and shutting down records the time");
  assert.equal(await early.page.getByText("What shipped today").count(), 0);
  await early.page.getByRole("button", { name: "Shut down now" }).click();
  await early.page.getByText("What shipped today").waitFor();
  await early.page.getByRole("button", { name: "Shut down for today" }).click();
  await early.page.getByText(/^Shut down at \d+:\d\d\.$/).waitFor();
  await early.page.reload();
  await early.page.getByText(/Shut down at \d+:\d\d · /).waitFor();
  ctx.ok();
  await early.context.close();

  ctx.step("tomorrow's priority is saved only when accepted");
  const draftText = "Start with Send the invoice reminder before Kickoff with Marlow Robotics.";
  await page.reload(); // Shutdown opens with no priority, so it asks for the draft, which the recorded shutdown now allows
  await page.getByText("What shipped today").waitFor();
  await page.getByText(/Drafted from: task “Send the invoice reminder” · meeting “Kickoff with Marlow Robotics”/).waitFor();
  const tomorrow = page.locator(".tomorrow");
  await tomorrow.locator(".prio", { hasText: draftText }).waitFor();
  await tomorrow.getByRole("button", { name: "Edit" }).click();
  assert.equal(await page.getByLabel("Tomorrow's priority").inputValue(), draftText); // editing starts from the draft
  await page.getByLabel("Tomorrow's priority").fill("Ship the revised proposal");
  await page.reload();
  await page.getByText("What shipped today").waitFor();
  // Typed but never saved, so the card shows the AI draft again, not the typed line.
  await page.getByText(/Drafted from:/).waitFor();
  await tomorrow.locator(".prio", { hasText: draftText }).waitFor();
  await tomorrow.getByRole("button", { name: "Edit" }).click();
  await page.getByLabel("Tomorrow's priority").fill("Ship the revised proposal");
  await page.getByRole("button", { name: "Save priority" }).click();
  await page.getByText(`saved for ${next}`).waitFor();
  await tomorrow.locator(".prio", { hasText: "Ship the revised proposal" }).waitFor();
  await page.reload();
  await page.getByText(`saved for ${next}`).waitFor();
  await tomorrow.locator(".prio", { hasText: "Ship the revised proposal" }).waitFor();
  ctx.ok();
  await context.close();
}
