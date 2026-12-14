// Invented Gmail for the smoke run (the mail account). Answers /profile and /labels here; every other path goes to the 4b data
// module first, then the 3b one. Each answers with a Response, or null when the request isn't its own. Anything left is 405.
import { answer as newsAnswer } from "./gmail-news-data.mjs";
import { answer as threadsAnswer } from "./gmail-threads-data.mjs";

export const LABELS = [
  { id: "Label_client", name: "0.Codesplosion" },
  { id: "Label_client_sub", name: "0.Codesplosion/Clients" },
  { id: "Label_ai", name: "Newsletters/AI News" },
  { id: "Label_hc", name: "Newsletters/Healthcare News" },
  { id: "Label_oop", name: "Newsletters/Healthcare News/OOP" },
  { id: "Label_family", name: "Family" }, // never read
];

const json = (body, status = 200) => Response.json(body, { status });
const authed = (init) => new Headers(init?.headers).get("authorization") === "Bearer invented-mail-access-token"; // the mail account only

async function gmail(url, init) {
  if (!authed(init)) return json({ error: "unauthorized" }, 401);
  if ((init?.method ?? "GET") !== "GET") return json({ error: "the stub answers GET only" }, 405);
  const path = url.pathname.replace("/gmail/v1/users/me", "");
  if (path === "/profile") return json({ emailAddress: "someone@example.com" });
  if (path === "/labels") return json({ labels: LABELS });
  return (await newsAnswer(path, url.searchParams)) ?? (await threadsAnswer(path, url.searchParams)) ?? json({ error: `the stub does not answer GET ${path}` }, 405);
}

export const hosts = { "gmail.googleapis.com": gmail };
