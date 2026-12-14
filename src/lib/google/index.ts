// The Google clients the app uses, each created on first use. Tasks and Calendar use the work account's token; both Gmail
// clients share one read-only core on the mail account's token (src/lib/google/gmail.ts).
import type { CalendarClient } from "../../contracts/calendar-client.ts";
import type { GmailNewsClient, GmailThreadsClient } from "../../contracts/gmail-client.ts";
import type { TasksClient } from "../../contracts/tasks-client.ts";
import { createCalendarClient } from "./calendar-rest.ts";
import { createGmailCore, type GmailCore } from "./gmail.ts";
import { createGmailNewsClient } from "./gmail-news.ts";
import { createGmailThreadsClient } from "./gmail-threads.ts";
import { createTasksClient } from "./tasks-rest.ts";
import { createTokenProvider, type TokenProvider } from "./token.ts";

let workToken: TokenProvider | undefined;
let tasks: TasksClient | undefined;
let calendar: CalendarClient | undefined;
let gmail: GmailCore | undefined;
let threads: GmailThreadsClient | undefined;
let news: GmailNewsClient | undefined;

const work = () => (workToken ??= createTokenProvider("work"));
const gmailCore = () => (gmail ??= createGmailCore({ token: createTokenProvider("mail") }));

export function getTasksClient(): TasksClient {
  tasks ??= createTasksClient({ token: work() });
  return tasks;
}

export function getCalendarClient(): CalendarClient {
  calendar ??= createCalendarClient({ token: work() });
  return calendar;
}

export function getGmailThreadsClient(): GmailThreadsClient {
  threads ??= createGmailThreadsClient(gmailCore());
  return threads;
}

export function getGmailNewsClient(): GmailNewsClient {
  news ??= createGmailNewsClient(gmailCore());
  return news;
}
