// The TasksClient over the Google Tasks REST API. The app's only Tasks calls: one read (list) and three writes
// (complete, reopen, setDue). Every request passes through `call`, which refuses any other verb or path.
import { GOOGLE_API, TASK_LISTS } from "../../config/google.ts";
import { GoogleSignInNeeded, type RawTask, type TasksClient } from "../../contracts/tasks-client.ts";
import { addDays, dayKey, fromDayKey } from "../dates.ts";
import { politeFetch } from "../fetch.ts";
import { GoogleError } from "./errors.ts";
import type { FetchFn, TokenProvider } from "./token.ts";

type ApiTask = { id: string; title?: string; status?: string; due?: string; completed?: string };
type Page<T> = { items?: T[]; nextPageToken?: string };

type Deps = {
  token: TokenProvider;
  doFetch?: FetchFn;
  // Which list to use. Defaults to the test list when DIGEST_TASK_LIST=test, else the work account's default list.
  list?: "live" | "test";
};

const PAGE_SIZE = "100";
const MAX_PAGES = 10;

// The list query the REST client understands: the contract's query plus an optional switch to skip the completed-today read.
export type ListQuery = Parameters<TasksClient["list"]>[0] & { skipCompleted?: boolean };

// The allowlist. A new Tasks call has to be added here on purpose. Paths are checked after URL normalization, so "." and ".."
// segments (and their percent-encoded forms) have already collapsed and can't make a write path look like another one.
const API_PREFIX = new URL(GOOGLE_API.tasks).pathname; // /tasks/v1
const READ_PATHS = [/^\/users\/@me\/lists$/, /^\/lists\/[^/]+\/tasks$/];
const WRITE_PATH = /^\/lists\/[^/]+\/tasks\/[^/]+$/;
const DUE_BODY = /^\d{4}-\d{2}-\d{2}T00:00:00\.000Z$/;

// True for the one read and the three writes: GET of a list or its tasks, PATCH of exactly {status:"completed"},
// exactly {status:"needsAction", completed:null}, or exactly {due}.
export function allowedCall(method: string, pathname: string, body: Record<string, unknown> | undefined): boolean {
  if (!pathname.startsWith(`${API_PREFIX}/`)) return false;
  const path = pathname.slice(API_PREFIX.length);
  if (method === "GET") return body === undefined && READ_PATHS.some((p) => p.test(path));
  if (method !== "PATCH" || !WRITE_PATH.test(path) || !body) return false;
  const keys = Object.keys(body);
  if (keys.length === 2) return keys.includes("status") && keys.includes("completed") && body.status === "needsAction" && body.completed === null;
  if (keys.length !== 1) return false;
  if (keys[0] === "status") return body.status === "completed";
  return keys[0] === "due" && typeof body.due === "string" && DUE_BODY.test(body.due);
}

const listPath = (listId: string) => `/lists/${listId.startsWith("@") ? listId : encodeURIComponent(listId)}/tasks`;

// Google stores a due date as midnight UTC; only the date part means anything.
const toRaw = (t: ApiTask): RawTask => ({
  id: t.id,
  title: t.title ?? "",
  due: t.due ? t.due.slice(0, 10) : null,
  completedOn: t.status === "completed" && t.completed ? dayKey(new Date(t.completed)) : null,
});

export function createTasksClient(deps: Deps): TasksClient {
  const { token, doFetch = politeFetch } = deps;
  // Unset means the live list. Anything set must be exactly "test"; a typo never falls back to touching real tasks.
  function listMode(): "live" | "test" {
    if (deps.list) return deps.list;
    const value = process.env[TASK_LISTS.envVar];
    if (value === undefined) return "live";
    if (value === "test") return "test";
    throw new GoogleError(`${TASK_LISTS.envVar} must be "test" or unset.`);
  }

  async function call<T>(method: "GET" | "PATCH", path: string, opts: { query?: Record<string, string>; body?: Record<string, string | null> } = {}): Promise<T> {
    const url = new URL(`${GOOGLE_API.tasks}${path}`);
    if (url.origin !== new URL(GOOGLE_API.tasks).origin || !allowedCall(method, url.pathname, opts.body)) {
      throw new GoogleError(`Refusing Google Tasks call ${method} ${url.pathname}.`);
    }
    for (const [k, v] of Object.entries(opts.query ?? {})) url.searchParams.set(k, v);
    for (let attempt = 0; ; attempt++) {
      let res: Response;
      let accessToken = "";
      try {
        accessToken = await token.get();
        res = await doFetch(url.href, {
          method,
          headers: { authorization: `Bearer ${accessToken}`, ...(opts.body ? { "content-type": "application/json" } : {}) },
          body: opts.body ? JSON.stringify(opts.body) : undefined,
        });
      } catch (err) {
        if (err instanceof GoogleError || err instanceof GoogleSignInNeeded) throw err;
        throw new GoogleError("Couldn't reach Google Tasks. Check the connection.");
      }
      if (res.status === 401 && attempt === 0) {
        token.invalidate(accessToken); // the cached access token went stale; exchange the refresh token once more
        continue;
      }
      if (res.status === 401) throw new GoogleSignInNeeded("work");
      if (!res.ok) throw new GoogleError(`Google Tasks answered ${res.status}.`);
      return (await res.json().catch(() => ({}))) as T;
    }
  }

  async function allPages(path: string, query: Record<string, string>): Promise<ApiTask[]> {
    const items: ApiTask[] = [];
    let pageToken: string | undefined;
    for (let i = 0; i < MAX_PAGES; i++) {
      const page = await call<Page<ApiTask>>("GET", path, { query: { ...query, maxResults: PAGE_SIZE, ...(pageToken ? { pageToken } : {}) } });
      items.push(...(page.items ?? []));
      pageToken = page.nextPageToken;
      if (!pageToken) return items;
    }
    // Still more pages at the cap: a short list would look complete, so fail instead.
    throw new GoogleError("Google Tasks has more tasks than Today can read. Finish or clear some.");
  }

  let listId: Promise<string> | undefined;
  function resolveList(): Promise<string> {
    let mode: "live" | "test";
    try {
      mode = listMode();
    } catch (err) {
      return Promise.reject(err);
    }
    if (mode === "live") return Promise.resolve(TASK_LISTS.live.id);
    listId ??= (async () => {
      const title = TASK_LISTS.test.title;
      const lists = await call<Page<{ id: string; title: string }>>("GET", "/users/@me/lists", { query: { maxResults: "100" } });
      const found = lists.items?.find((l) => l.title.trim() === title); // a stray space typed in Google Tasks still matches
      if (!found) throw new GoogleError(`The "${title}" task list doesn't exist. Create it in Google Tasks first.`);
      return found.id;
    })().catch((err) => {
      listId = undefined;
      throw err;
    });
    return listId;
  }

  return {
    async list({ dueOnOrBefore, completedOn, skipCompleted }: ListQuery) {
      const path = listPath(await resolveList());
      const dayStart = fromDayKey(completedOn);
      dayStart.setHours(0, 0, 0, 0);
      const dayEnd = fromDayKey(addDays(completedOn, 1));
      dayEnd.setHours(0, 0, 0, 0);
      const [open, done] = await Promise.all([
        // No dueMax: Google's dueMax filter drops undated tasks, which Today keeps. The date filter runs below.
        allPages(path, { showCompleted: "false", showHidden: "false" }),
        skipCompleted
          ? Promise.resolve([])
          : allPages(path, { showCompleted: "true", showHidden: "true", completedMin: dayStart.toISOString(), completedMax: dayEnd.toISOString() }),
      ]);
      const byId = new Map<string, RawTask>();
      for (const t of open) {
        if (t.status === "completed") continue;
        const raw = toRaw(t);
        if (raw.due === null || raw.due <= dueOnOrBefore) byId.set(raw.id, raw); // undated, or due on or before the day
      }
      for (const t of done) {
        const raw = toRaw(t);
        if (raw.completedOn === completedOn) byId.set(raw.id, raw);
      }
      return [...byId.values()];
    },

    // Write 1 of 3.
    async complete(taskId) {
      await call("PATCH", `${listPath(await resolveList())}/${encodeURIComponent(taskId)}`, { body: { status: "completed" } });
    },

    // Write 2 of 3: Google clears the completion time only when it is sent as null.
    async reopen(taskId) {
      await call("PATCH", `${listPath(await resolveList())}/${encodeURIComponent(taskId)}`, { body: { status: "needsAction", completed: null } });
    },

    // Write 3 of 3.
    async setDue(taskId, due) {
      await call("PATCH", `${listPath(await resolveList())}/${encodeURIComponent(taskId)}`, { body: { due: `${due}T00:00:00.000Z` } });
    },
  };
}
