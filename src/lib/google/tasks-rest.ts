// The TasksClient over the Google Tasks REST API. The app's only Tasks calls: one read (list) and two writes
// (complete, setDue). Every request passes through `call`, which refuses any other verb or path.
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

// The allowlist. A new Tasks call has to be added here on purpose.
const READ_PATHS = [/^\/users\/@me\/lists$/, /^\/lists\/[^/]+\/tasks$/];
const WRITE_PATH = /^\/lists\/[^/]+\/tasks\/[^/]+$/;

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
  const mode = deps.list ?? (process.env[TASK_LISTS.envVar] === "test" ? "test" : "live");

  async function call<T>(method: "GET" | "PATCH", path: string, opts: { query?: Record<string, string>; body?: Record<string, string> } = {}): Promise<T> {
    const allowed = method === "GET" ? READ_PATHS.some((p) => p.test(path)) : WRITE_PATH.test(path);
    if (!allowed) throw new GoogleError(`Refusing Google Tasks call ${method} ${path}.`);
    const url = new URL(`${GOOGLE_API.tasks}${path}`);
    for (const [k, v] of Object.entries(opts.query ?? {})) url.searchParams.set(k, v);
    for (let attempt = 0; ; attempt++) {
      let res: Response;
      try {
        res = await doFetch(url.href, {
          method,
          headers: { authorization: `Bearer ${await token.get()}`, ...(opts.body ? { "content-type": "application/json" } : {}) },
          body: opts.body ? JSON.stringify(opts.body) : undefined,
        });
      } catch (err) {
        if (err instanceof GoogleError || err instanceof GoogleSignInNeeded) throw err;
        throw new GoogleError("Couldn't reach Google Tasks. Check the connection.");
      }
      if (res.status === 401 && attempt === 0) {
        token.invalidate(); // the cached access token went stale; exchange the refresh token once more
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
      if (!pageToken) break;
    }
    return items;
  }

  let listId: Promise<string> | undefined;
  function resolveList(): Promise<string> {
    if (mode === "live") return Promise.resolve(TASK_LISTS.live.id);
    listId ??= (async () => {
      const title = TASK_LISTS.test.title;
      const lists = await call<Page<{ id: string; title: string }>>("GET", "/users/@me/lists", { query: { maxResults: "100" } });
      const found = lists.items?.find((l) => l.title === title);
      if (!found) throw new GoogleError(`The "${title}" task list doesn't exist. Create it in Google Tasks first.`);
      return found.id;
    })().catch((err) => {
      listId = undefined;
      throw err;
    });
    return listId;
  }

  return {
    async list({ dueOnOrBefore, completedOn }) {
      const path = listPath(await resolveList());
      const dayStart = fromDayKey(completedOn);
      dayStart.setHours(0, 0, 0, 0);
      const dayEnd = fromDayKey(addDays(completedOn, 1));
      dayEnd.setHours(0, 0, 0, 0);
      const [open, done] = await Promise.all([
        allPages(path, { showCompleted: "false", showHidden: "false", dueMax: `${dueOnOrBefore}T23:59:59.999Z` }),
        allPages(path, { showCompleted: "true", showHidden: "true", completedMin: dayStart.toISOString(), completedMax: dayEnd.toISOString() }),
      ]);
      const byId = new Map<string, RawTask>();
      for (const t of open) if (t.status !== "completed") byId.set(t.id, toRaw(t));
      for (const t of done) {
        const raw = toRaw(t);
        if (raw.completedOn === completedOn) byId.set(raw.id, raw);
      }
      return [...byId.values()];
    },

    // Write 1 of 2.
    async complete(taskId) {
      await call("PATCH", `${listPath(await resolveList())}/${encodeURIComponent(taskId)}`, { body: { status: "completed" } });
    },

    // Write 2 of 2.
    async setDue(taskId, due) {
      await call("PATCH", `${listPath(await resolveList())}/${encodeURIComponent(taskId)}`, { body: { due: `${due}T00:00:00.000Z` } });
    },
  };
}
