// The CalendarClient over the Google Calendar REST API. The app's only Calendar call is one read: the account's primary calendar's events.
// Every request passes through `call`, which refuses any other verb or path.
import { GOOGLE_API, type GoogleAccount } from "../../config/google.ts";
import type { CalendarClient, RawAttendee, RawEvent } from "../../contracts/calendar-client.ts";
import { GoogleSignInNeeded } from "../../contracts/tasks-client.ts";
import { fromDayKey } from "../dates.ts";
import { politeFetch } from "../fetch.ts";
import { GoogleError } from "./errors.ts";
import type { FetchFn, TokenProvider } from "./token.ts";

type ApiAttendee = { email?: string; displayName?: string; self?: boolean; resource?: boolean; responseStatus?: string };
type ApiEvent = {
  id?: string;
  iCalUID?: string;
  status?: string;
  summary?: string;
  start?: { dateTime?: string; date?: string };
  end?: { dateTime?: string; date?: string };
  attendees?: ApiAttendee[];
};
type Page = { items?: ApiEvent[]; nextPageToken?: string };

const API_PREFIX = new URL(GOOGLE_API.calendar).pathname; // /calendar/v3
const EVENTS_PATH = "/calendars/primary/events";
const PAGE_SIZE = "250";
const MAX_PAGES = 4;

// True only for GET of the primary calendar's event list. The path is checked after URL normalization, so "." and ".."
// segments (and their percent-encoded forms) have already collapsed.
export function allowedCall(method: string, pathname: string): boolean {
  return method === "GET" && pathname === `${API_PREFIX}${EVENTS_PATH}`;
}

const RESPONSES = ["accepted", "declined", "tentative", "needsAction"] as const;
const responseOf = (s: string | undefined): RawAttendee["response"] => RESPONSES.find((r) => r === s) ?? "needsAction";

// Rooms and equipment are calendar resources, never people the meeting is with.
function toAttendees(list: ApiAttendee[] | undefined): RawAttendee[] {
  return (list ?? [])
    .filter((a) => a.email && !a.resource)
    .map((a) => ({ email: a.email as string, name: a.displayName?.trim() || null, self: a.self === true, response: responseOf(a.responseStatus) }));
}

// An all-day event gives a date; its instants are local midnight of the first day and of the day the event ends on (exclusive).
function localMidnight(date: string): string {
  const d = fromDayKey(date);
  d.setHours(0, 0, 0, 0);
  return d.toISOString();
}

function toRaw(e: ApiEvent): RawEvent | null {
  if (e.status === "cancelled" || !e.id || !e.start || !e.end) return null;
  const allDay = e.start.date !== undefined && e.start.dateTime === undefined;
  const startsAt = allDay ? localMidnight(e.start.date as string) : e.start.dateTime;
  const endsAt = allDay ? localMidnight(e.end.date ?? (e.start.date as string)) : e.end.dateTime;
  if (!startsAt || !endsAt) return null;
  return { id: e.id, uid: e.iCalUID ?? e.id, title: e.summary?.trim() || "(No title)", startsAt, endsAt, allDay, attendees: toAttendees(e.attendees) };
}

export function createCalendarClient(deps: { account: GoogleAccount; token: TokenProvider; doFetch?: FetchFn }): CalendarClient {
  const { account, token, doFetch = politeFetch } = deps;

  async function call(query: Record<string, string>): Promise<Page> {
    const url = new URL(`${GOOGLE_API.calendar}${EVENTS_PATH}`);
    if (url.origin !== new URL(GOOGLE_API.calendar).origin || !allowedCall("GET", url.pathname)) {
      throw new GoogleError(`Refusing Google Calendar call GET ${url.pathname}.`);
    }
    for (const [k, v] of Object.entries(query)) url.searchParams.set(k, v);
    for (let attempt = 0; ; attempt++) {
      let res: Response;
      let accessToken = "";
      try {
        accessToken = await token.get();
        res = await doFetch(url.href, { method: "GET", headers: { authorization: `Bearer ${accessToken}` } });
      } catch (err) {
        if (err instanceof GoogleError || err instanceof GoogleSignInNeeded) throw err;
        throw new GoogleError("Couldn't reach Google Calendar. Check the connection.");
      }
      if (res.status === 401 && attempt === 0) {
        token.invalidate(accessToken); // the cached access token went stale; exchange the refresh token once more
        continue;
      }
      if (res.status === 401) throw new GoogleSignInNeeded(account);
      // The saved sign-in predates Calendar access. Other 403s, such as rate limits, stay plain errors.
      if (res.status === 403 && /insufficient_scope/.test(res.headers.get("www-authenticate") ?? "")) throw new GoogleSignInNeeded(account);
      if (!res.ok) throw new GoogleError(`Google Calendar answered ${res.status}.`);
      try {
        return (await res.json()) as Page;
      } catch {
        throw new GoogleError("Google Calendar's reply couldn't be read. Refresh to try again.");
      }
    }
  }

  return {
    async listEvents({ from, to }) {
      const events: RawEvent[] = [];
      let pageToken: string | undefined;
      for (let i = 0; i < MAX_PAGES; i++) {
        const page = await call({
          timeMin: from.toISOString(),
          timeMax: to.toISOString(),
          singleEvents: "true",
          orderBy: "startTime",
          maxResults: PAGE_SIZE,
          ...(pageToken ? { pageToken } : {}),
        });
        for (const item of page.items ?? []) {
          const raw = toRaw(item);
          if (raw) events.push(raw);
        }
        pageToken = page.nextPageToken;
        if (!pageToken) return events;
      }
      // Still more pages at the cap: a short list would look complete, so fail instead.
      throw new GoogleError("Google Calendar has more events than Today can read.");
    },
  };
}
