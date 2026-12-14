// The seams between the services and Gmail (the personal "mail" account, gmail.readonly). Both clients sit on the shared,
// read-only core in src/lib/google/gmail.ts, which allows only GET of a fixed set of paths under GMAIL_LABELS.
// Slice 3b implements GmailThreadsClient; slice 4b implements GmailNewsClient. Tests replace them with stubs.
// Every method throws GoogleSignInNeeded("mail") (src/contracts/tasks-client.ts) when the mail token is missing or revoked.

export type RawThread = {
  threadId: string;
  subject: string;
  date: string; // ISO instant of the thread's newest message
  openingLine: string; // the newest message's opening line, plain text
  url: string; // opens the thread in Gmail, in the personal account
};

export type ThreadText = { text: string; truncated: boolean }; // plain text of the thread's messages, cut at DOSSIER.threadTextMaxChars

export interface GmailThreadsClient {
  // Threads under 0.Codesplosion or any of its sub-labels that include any of `addresses`, from the last `newerThanDays` days,
  // newest first, at most `max`.
  searchThreads(query: { addresses: string[]; newerThanDays: number; max: number }): Promise<RawThread[]>;
  // The brief's email input. Only for a thread searchThreads returned.
  readThreadText(threadId: string): Promise<ThreadText>;
}

export type RawMessage = {
  id: string;
  subject: string;
  senderName: string | null; // the From display name
  senderEmail: string;
  date: string; // ISO instant Gmail received it
  snippet: string; // Gmail's snippet: the opening lines, plain text
  url: string; // opens the message in Gmail, in the personal account
};

export interface GmailNewsClient {
  // Messages under exactly `label` (one of GMAIL_LABELS' newsletter labels), received after `after`, newest first, at most `max`.
  listLabel(query: { label: string; after: Date; max: number }): Promise<RawMessage[]>;
}
