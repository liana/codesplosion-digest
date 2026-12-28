// Invented Google for the smoke run: the token endpoint and the Tasks API, in memory. Answers only the calls the app is allowed
// to make (list, and PATCH of status or due) and refuses everything else with 405, so a stray call fails the smoke run.
const day = (offset) => {
  const d = new Date();
  d.setDate(d.getDate() + offset);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
const midnightUtc = (key) => `${key}T00:00:00.000Z`;

// One task per case: open today, open today (checked off in the smoke), overdue, a write that Google refuses, done today, no date (shown after the dated ones, never moved), later.
const tasks = [
  { id: "s-send", title: "Send the invoice reminder", status: "needsAction", due: midnightUtc(day(0)) },
  { id: "s-draft", title: "Draft the sprint demo outline", status: "needsAction", due: midnightUtc(day(0)) },
  { id: "s-price", title: "Update the pilot pricing sheet", status: "needsAction", due: midnightUtc(day(-1)) },
  { id: "s-fail", title: "Book the offsite venue", status: "needsAction", due: midnightUtc(day(0)) },
  { id: "s-done", title: "Reply about the data export", status: "completed", due: midnightUtc(day(0)), completed: new Date().toISOString() },
  { id: "s-undated", title: "Someday shelf project", status: "needsAction" },
  { id: "s-later", title: "Plan the spring workshop", status: "needsAction", due: midnightUtc(day(10)) },
];

const json = (body, status = 200) => Response.json(body, { status });
const authed = (init) => new Headers(init?.headers).get("authorization") === "Bearer invented-access-token";

async function token(_url, init) {
  const body = new URLSearchParams(String(init?.body ?? ""));
  // The two accounts in invented-secrets.env get different access tokens, so a client wired to the wrong account fails the smoke run.
  const access = { "invented-work-refresh-token": "invented-access-token", "invented-mail-refresh-token": "invented-mail-access-token" };
  const issued = body.get("grant_type") === "refresh_token" ? access[body.get("refresh_token")] : undefined;
  if (!issued) return json({ error: "invalid_grant" }, 400);
  return json({ access_token: issued, expires_in: 3600, scope: "invented" });
}

async function tasksApi(url, init) {
  if (!authed(init)) return json({ error: "unauthorized" }, 401);
  const method = init?.method ?? "GET";
  const path = url.pathname.replace("/tasks/v1", "");
  const q = url.searchParams;
  if (method === "GET" && path === "/users/@me/lists") {
    return json({ items: [{ id: "L-later", title: "February 2031" }, { id: "L-ideas", title: "Ideas" }, { id: "L-month", title: "January 2031" }] });
  }
  if (method === "GET" && path === "/lists/L-later/tasks") return json({ items: [] });
  if (method === "GET" && path === "/lists/L-month/tasks") {
    const showCompleted = q.get("showCompleted") === "true";
    const dueMax = q.get("dueMax");
    const min = q.get("completedMin");
    const max = q.get("completedMax");
    const items = tasks.filter((t) => {
      // Like Google: a dueMax filter drops undated tasks; without it they are returned.
      if (!showCompleted) return t.status !== "completed" && (dueMax ? t.due && t.due <= dueMax : true);
      return t.status === "completed" && t.completed && (!min || t.completed >= min) && (!max || t.completed < max);
    });
    return json({ items });
  }
  const one = path.match(/^\/lists\/L-month\/tasks\/([^/]+)$/);
  if (method === "PATCH" && one) {
    const task = tasks.find((t) => t.id === one[1]);
    if (!task) return json({ error: "not found" }, 404);
    const body = JSON.parse(String(init?.body ?? "{}"));
    if (task.id === "s-fail" && body.status) return json({ error: "backend error" }, 500); // completing this one fails; moving its date works
    const keys = Object.keys(body).sort().join(",");
    if (!["status", "due", "completed,status"].includes(keys)) return json({ error: "unexpected write" }, 400);
    if (body.status === "completed") Object.assign(task, { status: "completed", completed: new Date().toISOString() });
    else if (body.status === "needsAction" && body.completed === null) { task.status = "needsAction"; delete task.completed; }
    else if (body.due) task.due = body.due;
    return json(task);
  }
  return json({ error: `the stub does not answer ${method} ${path}` }, 405);
}

export const hosts = { "oauth2.googleapis.com": token, "tasks.googleapis.com": tasksApi };
