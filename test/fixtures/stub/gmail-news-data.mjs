// Slice 4b: invented newsletter messages under the newsletter labels. Answers with a Response, or null.
// Dates are relative to the run. The AI issue is older than the AI hero feed item (2 hours) so the hero stays the same.
const hoursAgo = (h) => String(Date.now() - h * 36e5);

const MESSAGES = {
  // Newsletters/AI News
  smokeai1: { label: "Label_ai", from: '"Invented Agent Weekly" <issue@agentweekly.example>', subject: "Smoke inbox issue: grading agents in practice", snippet: "Opening lines of the invented issue on how it&#39;s graded &amp; why.", hours: 6 },
  // Newsletters/Healthcare News: a Health Tech Nerds email, which is read from its feed only
  smokehc1: { label: "Label_hc", from: "Health Tech Nerds <hello@nerds.example>", subject: "Smoke skipped issue from the nerds list", snippet: "This email must never appear.", hours: 3 },
  // Newsletters/Healthcare News/OOP
  smokeoop1: { label: "Label_oop", from: '"Out of Pocket Invented" <issue@oop.example>', subject: "Smoke OOP issue: a bill nobody could read", snippet: "Opening lines of an invented issue about a hospital bill.", hours: 8 },
};

const json = (body) => Response.json(body, { status: 200 });

export async function answer(path, query) {
  if (path === "/messages") {
    const label = query.get("labelIds");
    return json({ messages: Object.entries(MESSAGES).filter(([, m]) => m.label === label).map(([id]) => ({ id, threadId: `thread-${id}` })) });
  }
  const id = /^\/messages\/([A-Za-z0-9_-]+)$/.exec(path)?.[1];
  const m = id && MESSAGES[id];
  if (!m) return null;
  return json({
    id,
    labelIds: [m.label],
    internalDate: hoursAgo(m.hours),
    snippet: m.snippet,
    payload: { headers: [{ name: "Subject", value: m.subject }, { name: "From", value: m.from }, { name: "Date", value: new Date(Number(hoursAgo(m.hours))).toUTCString() }] },
  });
}
