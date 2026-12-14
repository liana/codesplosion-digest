// Slice 4b. The newsletter pages' Gmail read on the shared core: messages under exactly one newsletter label.
// Metadata only (subject, sender, date, snippet); no message body is ever requested.
import type { GmailNewsClient, RawMessage } from "../../contracts/gmail-client.ts";
import { GoogleSignInNeeded } from "../../contracts/tasks-client.ts";
import { GoogleError } from "./errors.ts";
import type { GmailCore } from "./gmail.ts";

type Header = { name?: string; value?: string };
type MessageMeta = { id?: string; internalDate?: string; snippet?: string; payload?: { headers?: Header[] } };

const BATCH = 5; // message reads in flight at once, well inside Gmail's per-user rate
const SUBJECT_MAX = 300;

const NAMED: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };

// Gmail snippets arrive HTML-escaped. One pass, so "&amp;lt;" becomes "&lt;" and no further.
export function decodeEntities(s: string): string {
  return s.replace(/&(?:#(\d+)|#x([0-9a-f]+)|([a-z]+));/gi, (whole, dec, hex, name) => {
    if (name) return NAMED[name.toLowerCase()] ?? whole;
    const code = dec ? Number(dec) : parseInt(hex, 16);
    return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : whole;
  });
}

// "Name <a@b.example>", "\"Name\" <a@b.example>" or a bare address.
export function parseFrom(from: string): { name: string | null; email: string } {
  const angled = /^(.*?)<([^<>]+)>\s*$/.exec(from.trim());
  if (!angled) return { name: null, email: from.trim() };
  const name = angled[1].trim().replace(/^"(.*)"$/, "$1").trim();
  return { name: name || null, email: angled[2].trim() };
}

const header = (m: MessageMeta, name: string) => m.payload?.headers?.find((h) => h.name?.toLowerCase() === name.toLowerCase())?.value ?? "";

function receivedAt(m: MessageMeta): Date | null {
  const ms = Number(m.internalDate);
  const d = m.internalDate && Number.isFinite(ms) ? new Date(ms) : new Date(header(m, "Date"));
  return Number.isNaN(d.getTime()) ? null : d;
}

export function createGmailNewsClient(core: GmailCore): GmailNewsClient {
  return {
    async listLabel({ label, after, max }) {
      // Exactly the named label: Gmail does not count OOP mail as Healthcare News, and OOP is its own source.
      const [labelId] = await core.labelIds([label]);
      if (!labelId) throw new GoogleError(`The Gmail label "${label}" wasn't found.`);
      const list = await core.get<{ messages?: { id: string }[] }>("/messages", {
        labelIds: labelId,
        q: `after:${Math.floor(after.getTime() / 1000)}`,
        maxResults: String(max),
      });
      // One message that can't be read (deleted since the list, trashed, a passing error) is skipped; a sign-in problem stops the read.
      const readOne = async (id: string): Promise<RawMessage | null> => {
        try {
          const m = await core.get<MessageMeta>(`/messages/${id}`, { format: "metadata", metadataHeaders: ["Subject", "From", "Date"] });
          const date = receivedAt(m);
          const from = header(m, "From");
          if (!date || !from) return null;
          const sender = parseFrom(from);
          return {
            id,
            subject: header(m, "Subject").trim().slice(0, SUBJECT_MAX),
            senderName: sender.name,
            senderEmail: sender.email,
            date: date.toISOString(),
            snippet: decodeEntities(m.snippet ?? "").replace(/\s+/g, " ").trim(),
            url: await core.webUrl(id),
          };
        } catch (err) {
          if (err instanceof GoogleSignInNeeded) throw err;
          return null;
        }
      };
      const ids = (list.messages ?? []).map((m) => m.id);
      const read: (RawMessage | null)[] = [];
      for (let i = 0; i < ids.length; i += BATCH) read.push(...(await Promise.all(ids.slice(i, i + BATCH).map(readOne))));
      return read
        .filter((m): m is RawMessage => m !== null)
        .sort((a, b) => b.date.localeCompare(a.date))
        .slice(0, max);
    },
  };
}
