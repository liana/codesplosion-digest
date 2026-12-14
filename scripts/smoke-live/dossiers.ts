// Slice 3b: the real work-account Calendar, one Gmail thread search, and the Notion response shapes. No AI call.
// Prints counts and shapes only, never a title, address, subject or note text.
import { dayKey } from "../../src/lib/dates.ts";
import { googleMessage } from "../../src/lib/google/errors.ts";
import { getCalendarClient, getGmailThreadsClient } from "../../src/lib/google/index.ts";
import { loadNotionTree, readPageText, recentSubjectPages } from "../../src/services/notion.ts";
import { DOSSIER } from "../../src/config/dossier.ts";
import { otherAttendees } from "../../src/services/dossiers.ts";
import type { Report } from "./report.ts";

export async function dossiersLive(report: Report): Promise<void> {
  const now = new Date();
  const from = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const to = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);

  let qualifying: string[][] = [];
  try {
    const events = await getCalendarClient().listEvents({ from, to });
    qualifying = events.flatMap((e) => {
      const others = otherAttendees(e);
      return others ? [others.map((a) => a.email)] : [];
    });
    report("Calendar events today", "passed", `${events.length} events (${events.filter((e) => e.allDay).length} all-day, ${events.filter((e) => e.attendees.length > 0).length} with attendees), ${qualifying.length} qualify for a dossier`);
  } catch (err) {
    report("Calendar events today", "FAILED", googleMessage(err, "Google Calendar didn't answer."));
  }

  if (qualifying.length === 0) {
    report("Gmail thread search", "skipped", `no qualifying meeting on ${dayKey(now)}. Add a meeting with another attendee to today's calendar.`);
  } else {
    try {
      const client = getGmailThreadsClient();
      const found = await client.searchThreads({ addresses: qualifying[0], newerThanDays: 365, max: DOSSIER.threads });
      let detail = `${found.length} threads in the last 365 days for the first qualifying meeting`;
      if (found.length > 0) {
        const { text, truncated } = await client.readThreadText(found[0].threadId);
        detail += `; the newest has ${text.length} characters of text${truncated ? " (cut)" : ""}, a link ${found[0].url.startsWith("https://mail.google.com/") ? "to Gmail" : "of an unexpected shape"}`;
      }
      report("Gmail thread search", "passed", detail);
    } catch (err) {
      report("Gmail thread search", "FAILED", googleMessage(err, "Gmail didn't answer."));
    }
  }

  try {
    const tree = await loadNotionTree();
    const stages = { PROSPECT: 0, CONTRACT: 0 };
    for (const c of tree.companies) stages[c.stage]++;
    report("Notion search", "passed", `${tree.companies.length} companies (${stages.PROSPECT} prospects, ${stages.CONTRACT} contracts)`);
    const withPages = tree.companies.map((c) => ({ c, pages: recentSubjectPages(tree, c.id, now) })).find((x) => x.pages.length > 0);
    if (!withPages) {
      report("Notion blocks", "skipped", "no company has a subject page edited in the last 60 days");
    } else {
      const { text, truncated } = await readPageText(withPages.pages[0].id);
      report("Notion blocks", text ? "passed" : "FAILED", `one subject page read as ${text.split("\n").length} lines, ${text.length} characters${truncated ? " (cut)" : ""}; rich_text and table_row blocks parsed through the app's reader`);
    }
  } catch (err) {
    report("Notion search", "FAILED", err instanceof Error ? err.name : "unexpected error");
  }
}
