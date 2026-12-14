// The dossier's Gmail reads on the shared core: client threads with the attendees, and a thread's text for the brief.
// Every request goes through the GmailCore, which allows GET only, under the client label and its sub-labels.
import { GMAIL_LABELS } from "../../config/google.ts";
import { DOSSIER } from "../../config/dossier.ts";
import type { GmailThreadsClient, RawThread } from "../../contracts/gmail-client.ts";
import { htmlToText } from "../html-text.ts";
import { GoogleSignInNeeded } from "../../contracts/tasks-client.ts";
import { GoogleError } from "./errors.ts";
import type { GmailCore } from "./gmail.ts";

type Part = { mimeType?: string; filename?: string; body?: { data?: string }; parts?: Part[]; headers?: { name: string; value: string }[] };
type Message = { id?: string; internalDate?: string; snippet?: string; payload?: Part };
type Thread = { id?: string; messages?: Message[] };

// An address goes into a Gmail query, so only plain address characters pass.
const SAFE_ADDRESS = /^[A-Za-z0-9._%+'-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/;

export const threadQuery = (addresses: readonly string[], days: number): string =>
  `{${addresses.map((a) => `from:${a} to:${a} cc:${a}`).join(" ")}} newer_than:${days}d`;

// Gmail's epoch milliseconds, or null when the message has none (never read as 1970).
const dated = (m: Message): number | null => {
  const ms = Number(m.internalDate);
  return m.internalDate && Number.isFinite(ms) && ms > 0 ? ms : null;
};
const millis = (m: Message) => dated(m) ?? 0; // an undated message sorts as the oldest
const header = (m: Message, name: string) => m.payload?.headers?.find((h) => h.name.toLowerCase() === name)?.value ?? "";

function decode(data: string | undefined): string {
  return data ? Buffer.from(data, "base64url").toString("utf8") : "";
}

// The text/plain parts of a message in order; the text/html parts, turned into text, only when there are none.
function bodyText(part: Part | undefined): string {
  const collect = (p: Part | undefined, mime: string): string[] => {
    if (!p || p.filename) return []; // attachments are never read
    if (p.mimeType === mime) return [decode(p.body?.data)];
    return (p.parts ?? []).flatMap((child) => collect(child, mime));
  };
  const plain = collect(part, "text/plain").join("\n").trim();
  if (plain) return plain;
  return collect(part, "text/html").map((html) => htmlToText(html)).join("\n").trim();
}

// Quoted replies repeat older messages, which are already in the thread.
const withoutQuotes = (text: string) => text.split("\n").filter((line) => !line.trimStart().startsWith(">")).join("\n").trim();

export function createGmailThreadsClient(core: GmailCore): GmailThreadsClient {
  async function describe(id: string): Promise<RawThread | null> {
    let thread: Thread;
    try {
      thread = await core.get<Thread>(`/threads/${id}`, { format: "metadata", metadataHeaders: ["Subject"] });
    } catch (err) {
      if (err instanceof GoogleSignInNeeded) throw err;
      if (err instanceof GoogleError) return null; // no message left under an allowed label (or trashed): skip the thread
      throw err;
    }
    const newest = (thread.messages ?? []).filter((m) => dated(m) !== null).sort((a, b) => millis(b) - millis(a))[0];
    if (!newest) return null; // no dated message: the thread is skipped, never dated 1970
    return {
      threadId: id,
      subject: header(newest, "subject").trim() || "(No subject)",
      date: new Date(millis(newest)).toISOString(),
      openingLine: htmlToText(newest.snippet ?? ""), // Gmail escapes entities in a snippet
      url: await core.webUrl(id),
    };
  }

  return {
    async searchThreads({ addresses, newerThanDays, max }) {
      const safe = addresses.filter((a) => SAFE_ADDRESS.test(a));
      if (safe.length === 0 || max < 1) return [];
      const labelIds = await core.labelIds([GMAIL_LABELS.client], { withSublabels: true });
      const ids = new Set<string>();
      for (const labelId of labelIds) {
        const list = await core.get<{ threads?: { id: string }[] }>("/threads", { labelIds: labelId, q: threadQuery(safe, newerThanDays), maxResults: String(max) });
        for (const t of list.threads ?? []) ids.add(t.id);
      }
      // A list carries no dates, so each candidate is read before the merged set is put in order.
      const described = (await Promise.all([...ids].map(describe))).filter((t): t is RawThread => t !== null);
      return described.sort((a, b) => b.date.localeCompare(a.date) || a.threadId.localeCompare(b.threadId)).slice(0, max);
    },

    async readThreadText(threadId) {
      const thread = await core.get<Thread>(`/threads/${threadId}`, { format: "full" });
      const newestFirst = [...(thread.messages ?? [])].sort((a, b) => millis(b) - millis(a) || (a.id ?? "").localeCompare(b.id ?? ""));
      const text = newestFirst.map((m) => withoutQuotes(bodyText(m.payload))).filter(Boolean).join("\n\n");
      const max = DOSSIER.threadTextMaxChars;
      return text.length > max ? { text: text.slice(0, max), truncated: true } : { text, truncated: false };
    },
  };
}
