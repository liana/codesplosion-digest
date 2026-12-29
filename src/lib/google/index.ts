// The Google clients the app uses, each created on first use. Tasks uses the work account's token, Calendar reads both
// accounts, and both Gmail clients share one read-only core on the mail account's token (src/lib/google/gmail.ts).
import type { CalendarClient } from "../../contracts/calendar-client.ts";
import type { GmailNewsClient, GmailThreadsClient } from "../../contracts/gmail-client.ts";
import type { TasksClient } from "../../contracts/tasks-client.ts";
import { bothCalendars } from "./both-calendars.ts";
import { createCalendarClient } from "./calendar-rest.ts";
import { createGmailCore, type GmailCore } from "./gmail.ts";
import { createGmailNewsClient } from "./gmail-news.ts";
import { createGmailThreadsClient } from "./gmail-threads.ts";
import { createTasksClient } from "./tasks-rest.ts";
import { createTokenProvider, type TokenProvider } from "./token.ts";

let workToken: TokenProvider | undefined;
let mailToken: TokenProvider | undefined;
let tasks: TasksClient | undefined;
let calendar: CalendarClient | undefined;
let gmail: GmailCore | undefined;
let threads: GmailThreadsClient | undefined;
let news: GmailNewsClient | undefined;

const work = () => (workToken ??= createTokenProvider("work"));
const mail = () => (mailToken ??= createTokenProvider("mail"));
const gmailCore = () => (gmail ??= createGmailCore({ token: mail() }));

export function getTasksClient(): TasksClient {
  tasks ??= createTasksClient({ token: work() });
  return tasks;
}

export function getCalendarClient(): CalendarClient {
  calendar ??= bothCalendars(createCalendarClient({ account: "work", token: work() }), createCalendarClient({ account: "mail", token: mail() }));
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
