// Slice 3b: live dossiers and the shutdown priority draft, on stubbed Calendar, Gmail, Notion, company sites and Anthropic.
// The stub work calendar holds eight events today and the personal one three; only the four timed meetings with another attendee
// become dossiers, and the one on both calendars shows once.
import assert from "node:assert/strict";
import type { Locator, Page } from "playwright";
import type { SmokeContext } from "./context.ts";

const dossier = (page: Page, id: string) => page.locator(`details[data-dossier="${id}"]`);
const lead = (card: Locator) => card.locator(".lead");

export async function dossiers(ctx: SmokeContext) {
  const { page, context } = await ctx.open(ctx.at(10, 15));

  ctx.step("only timed meetings with another attendee get a dossier");
  const northwind = dossier(page, "evt-northwind");
  await northwind.waitFor();
  await dossier(page, "evt-coffee").waitFor();
  await dossier(page, "evt-larkspur").waitFor();
  await dossier(page, "evt-neighbor").waitFor(); // from the personal calendar
  for (const id of ["evt-focus", "evt-declined", "evt-room", "evt-cancelled", "evt-allday", "evt-marlow", "evt-dentist", "evt-northwind-copy"]) assert.equal(await dossier(page, id).count(), 0, id);
  ctx.ok();

  ctx.step("a meeting shows its attendees, threads that open Gmail, company with stage and Notion link, website, news and a brief");
  const people = await northwind.locator(".person").allTextContents();
  assert.deepEqual(people.map((p) => p.replace(/^[A-Z]{1,2}/, "")), ["Priya Raman", "Tomás Ortega"]); // the owner never appears
  await northwind.getByText("Re: Hosting question").waitFor();
  const hosting = northwind.locator("a", { hasText: "Re: Hosting question" });
  assert.match((await hosting.getAttribute("href")) ?? "", /^https:\/\/mail\.google\.com\/mail\/\?authuser=someone%40example\.com#all\/a1b2c3d4e501$/);
  assert.equal(await northwind.locator("a", { hasText: "Discovery call notes" }).count(), 1);
  await northwind.getByText("I'll need to sign off on where patient data lives before we go further.").first().waitFor(); // opening line, entity decoded
  assert.equal(await northwind.locator(".co").textContent(), "Northwind Health");
  assert.equal(await northwind.locator(".stage").textContent(), "Prospect");
  assert.equal(await northwind.locator("a.notion").getAttribute("href"), "https://www.notion.so/co-northwind");
  await northwind.getByText("Community clinics across New England, with same-week appointments & sliding-scale fees.").waitFor();
  const story = northwind.locator("a", { hasText: "Northwind Health opens third Worcester clinic" });
  assert.equal(await story.getAttribute("href"), "https://news.example/northwind-clinic");
  assert.match((await story.textContent()) ?? "", /Worcester Business Notes/);
  // The brief is written on open: "Writing the brief…" first, then the plain summary built from the notes and the newest email.
  await page.waitForFunction(() => /sign off on where patient data lives[\s\S]*hosting region confirmed/.test(document.querySelector('[data-dossier="evt-northwind"] .lead')?.textContent ?? ""));
  assert.equal(await lead(northwind).locator("p").first().textContent().then((t) => t?.includes("Writing the brief")), false);
  ctx.ok();

  ctx.step("a personal-domain meeting shows no company, and its older thread comes from the 90-day search");
  const coffee = dossier(page, "evt-coffee");
  await coffee.getByText("Coffee next month").waitFor();
  await coffee.getByText("No company matched these attendees.").waitFor();
  assert.equal(await coffee.locator("a.notion").count(), 0);
  assert.equal(await coffee.locator(".stage").count(), 0);
  ctx.ok();

  ctx.step("a contract company shows its og:description and no news section when it has none");
  const larkspur = dossier(page, "evt-larkspur");
  assert.equal(await larkspur.locator(".stage").textContent(), "Contract");
  await larkspur.getByText("Larkspur Labs builds lab-scheduling software for research universities.").waitFor();
  assert.equal(await larkspur.getByText("In the news").count(), 0);
  await larkspur.getByText("Re: Sprint 6 demo").waitFor();
  await page.waitForFunction(() => /export feature on staging/.test(document.querySelector('[data-dossier="evt-larkspur"] .lead')?.textContent ?? ""));
  ctx.ok();

  ctx.step("a reload shows the stored briefs straight away");
  await page.reload();
  await dossier(page, "evt-northwind").waitFor();
  assert.match((await lead(dossier(page, "evt-northwind")).textContent()) ?? "", /sign off on where patient data lives/);
  assert.equal(await page.getByText("Writing the brief…").count(), 0);
  ctx.ok();

  ctx.step("tomorrow's priority is drafted from open tasks and tomorrow's meeting, with titles as citations");
  const res = await page.request.post(`${ctx.base}/api/refresh`, { data: { scope: "SHUTDOWN" } });
  assert.equal(res.status(), 200);
  const section = (await res.json()) as { data: { tomorrow: { draft: { text: string; citations: { kind: string; id: string; label: string }[] } | null } } };
  const draft = section.data.tomorrow.draft;
  assert.ok(draft, "a draft is stored");
  assert.match(draft.text, /Send the invoice reminder before Kickoff with Marlow Robotics/);
  assert.deepEqual(draft.citations.map((c) => [c.kind, c.label]), [["task", "Send the invoice reminder"], ["meeting", "Kickoff with Marlow Robotics"]]);
  ctx.ok();
  await context.close();
}
