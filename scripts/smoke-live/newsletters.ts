// Slice 4b: one message per newsletter label from the real mail account (read only).
// Prints counts and whether fields could be read, never a subject, sender or date.
import { GMAIL_LABELS } from "../../src/config/google.ts";
import { googleMessage } from "../../src/lib/google/errors.ts";
import { createGmailNewsClient } from "../../src/lib/google/gmail-news.ts";
import { createGmailCore } from "../../src/lib/google/gmail.ts";
import { createTokenProvider } from "../../src/lib/google/token.ts";
import type { Report } from "./report.ts";

const LABELS = [GMAIL_LABELS.aiNews, GMAIL_LABELS.healthcareNews, GMAIL_LABELS.healthcareOop];

export async function newslettersLive(report: Report): Promise<void> {
  const client = createGmailNewsClient(createGmailCore({ token: createTokenProvider("mail") }));
  const after = new Date(Date.now() - 365 * 864e5);
  for (const label of LABELS) {
    const name = `newsletter label ${label}`;
    try {
      const got = await client.listLabel({ label, after, max: 1 });
      if (got.length === 0) {
        report(name, "skipped", "0 messages in the last year; nothing to read");
        continue;
      }
      const [m] = got;
      const readable = { subject: m.subject !== "", sender: m.senderEmail !== "", date: !Number.isNaN(Date.parse(m.date)), link: m.url.startsWith("https://") };
      const missing = Object.entries(readable).filter(([, ok]) => !ok).map(([k]) => k);
      report(name, missing.length ? "FAILED" : "passed", `${got.length} message read; subject, sender, date and link readable: ${missing.length ? `no (${missing.join(", ")} missing)` : "yes"}`);
    } catch (err) {
      report(name, "FAILED", googleMessage(err, "Gmail didn't answer."));
    }
  }
}
