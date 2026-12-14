// Anthropic for the smoke run. Slice 5: Admin usage and cost, invented numbers. Accepts only the invented admin key from invented-secrets.env.
// Today's cost is $6.12 (612 cents) and 1,000 + 200 + 3,000 + 400 = 4,600 hour-bucket tokens split over two pages.
const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

// Slice 3b: the Messages API for the two AI tasks. The brief quotes up to two lines from each source in the request, so every quote is verbatim
// and passes the quote check; the priority cites the first task and the first meeting in its input.
const message = (answer) => json({
  id: "msg_invented", type: "message", role: "assistant", model: "invented", stop_reason: "end_turn", stop_sequence: null,
  content: [{ type: "text", text: JSON.stringify(answer) }], usage: { input_tokens: 900, output_tokens: 120 },
});

function briefAnswer(user) {
  const statements = [];
  for (const [, id, text] of user.matchAll(/<source id="([^"]+)">\n([\s\S]*?)\n<\/source>/g)) {
    const lines = text.split("\n").map((l) => l.trim()).filter((l) => l.length >= 20 && l.split(/\s+/).length >= 4);
    for (const line of lines.slice(0, 2)) if (statements.length < 4) statements.push({ text: line.slice(0, 280), quote: line, sourceId: id });
  }
  return { statements };
}

function priorityAnswer(user) {
  const task = user.match(/^- task (\S+) \| (.*?) \| due /m);
  const meeting = user.match(/^- meeting (\S+) \| (.*?) \| /m);
  const citations = [...(task ? [{ kind: "task", id: task[1] }] : []), ...(meeting ? [{ kind: "meeting", id: meeting[1] }] : [])];
  const text = task && meeting ? `Start with ${task[2]} before ${meeting[2]}.` : `Start with ${(task ?? meeting)[2]}.`;
  return { text, citations };
}

function handle(url, init) {
  const headers = new Headers(init?.headers);
  if ((init?.method ?? "GET") === "POST" && url.pathname === "/v1/messages") {
    if ((headers.get("x-api-key") ?? headers.get("authorization")?.replace(/^Bearer /, "")) !== "invented-api-key") return json({ error: "bad key" }, 401);
    const body = JSON.parse(String(init?.body ?? "{}"));
    const user = String(body.messages?.[0]?.content ?? "");
    return message(String(body.system ?? "").includes("reading aid") ? briefAnswer(user) : priorityAnswer(user));
  }
  if ((init?.method ?? "GET") !== "GET") return json({ error: "GET only" }, 405);
  if (headers.get("x-api-key") !== "invented-admin-key") return json({ error: "bad key" }, 401);
  if (url.pathname === "/v1/organizations/analytics/cost") {
    if (!headers.get("anthropic-beta")) return json({ error: "missing beta header" }, 404);
    return json({ data: [{ starting_at: "2026-01-01T00:00:00Z", ending_at: "2026-01-02T00:00:00Z", group: {}, cost: { currency: "USD", amount: "612.000000", list_amount: "612.000000", requests: 12 } }], has_more: false, next_page: null, data_refreshed_at: "2026-01-01T00:00:00Z" });
  }
  if (url.pathname === "/v1/organizations/usage_report/messages") {
    const second = url.searchParams.get("page") === "page_2";
    const bucket = (uncached, creation, read, output) => ({ starting_at: "2026-01-01T00:00:00Z", ending_at: "2026-01-01T01:00:00Z", results: [{ uncached_input_tokens: uncached, cache_creation: { ephemeral_1h_input_tokens: 0, ephemeral_5m_input_tokens: creation }, cache_read_input_tokens: read, output_tokens: output }] });
    return json(second ? { data: [bucket(0, 0, 3000, 400)], has_more: false, next_page: null } : { data: [bucket(1000, 200, 0, 0)], has_more: true, next_page: "page_2" });
  }
  return json({ error: "not found" }, 404);
}

export const hosts = { "api.anthropic.com": handle };
