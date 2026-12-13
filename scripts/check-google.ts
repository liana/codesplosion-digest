// npm run check:google — the Google access check (build plan step 2). Two sign-ins on one OAuth client:
// the work account grants Calendar and Tasks, the personal account grants Gmail read.
// Read-only. Prints counts, list names, label names and sender domains; never tokens, subjects or message text.
// Each refresh token is saved to private/secrets.env, so a rerun skips the sign-in. Pass --sign-in to redo both.
import { createServer } from "node:http";
import { randomBytes } from "node:crypto";
import { execFile } from "node:child_process";
import { parseEnv } from "./secrets-env.ts";
import { readSecretsText, saveSecrets } from "./secrets-file.ts";
import { base64url, isUnderLabel, missingScopes, pkcePair, senderOf, tally } from "./google-check-lib.ts";

// Loopback only, and only until Google redirects back. Must match the redirect URI on the OAuth client.
const HOST = "127.0.0.1";
const PORT = 3000;
const CALLBACK_PATH = "/api/auth/google/callback";
const REDIRECT_URI = `http://${HOST}:${PORT}${CALLBACK_PATH}`;
const SIGN_IN_TIMEOUT_MS = 5 * 60_000;

// The only labels the app reads (build plan, Accounts and secrets).
// Gmail does not count mail in a sub-label as being in its parent, so OOP is listed on its own.
const GMAIL_LABELS = ["0.Codesplosion", "Newsletters/AI News", "Newsletters/Healthcare News", "Newsletters/Healthcare News/OOP"];
const CLIENT_LABEL = "0.Codesplosion"; // client mail, plus every sub-label under it: sender domains only, no names
const SCAN_DAYS = 30;
const SAMPLE_PER_LABEL = 50;
const TEST_TASK_LIST = "Codesplosion Digest test";

const SCOPE = "https://www.googleapis.com/auth/";
const ACCOUNTS = [
  {
    key: "GOOGLE_REFRESH_TOKEN_WORK",
    label: "work account (info@codesplosion.com): Calendar and Tasks",
    scopes: [`${SCOPE}calendar.readonly`, `${SCOPE}tasks`],
    loginHint: "info@codesplosion.com",
  },
  {
    key: "GOOGLE_REFRESH_TOKEN_MAIL",
    label: "personal Gmail account: Gmail read",
    scopes: [`${SCOPE}gmail.readonly`],
    loginHint: undefined,
  },
] as const;
type Account = (typeof ACCOUNTS)[number];

const secrets = parseEnv(readSecretsText());
const CLIENT_ID = secrets.get("GOOGLE_CLIENT_ID");
const CLIENT_SECRET = secrets.get("GOOGLE_CLIENT_SECRET");
if (!CLIENT_ID || !CLIENT_SECRET) {
  console.error("GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET must be set. Run npm run setup:secrets.");
  process.exit(1);
}
const forceSignIn = process.argv.includes("--sign-in");

// --- OAuth -------------------------------------------------------------------------------------

async function tokenRequest(params: Record<string, string>): Promise<Record<string, string>> {
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: CLIENT_ID!, client_secret: CLIENT_SECRET!, ...params }),
  });
  const body = (await res.json()) as Record<string, string>;
  if (!res.ok) throw new Error(`token endpoint ${res.status}: ${body.error ?? "unknown"} ${body.error_description ?? ""}`.trim());
  return body;
}

// Waits for the one callback that carries our state, then closes the listener.
function waitForCode(state: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const server = createServer((req, res) => {
      const url = new URL(req.url ?? "/", REDIRECT_URI);
      if (url.pathname !== CALLBACK_PATH) {
        res.writeHead(404).end();
        return;
      }
      if (url.searchParams.get("state") !== state) {
        res.writeHead(400).end("This sign-in link has expired. Return to the terminal.");
        return;
      }
      const error = url.searchParams.get("error");
      const code = url.searchParams.get("code");
      res.writeHead(200, { "content-type": "text/plain; charset=utf-8" });
      res.end(error ? `Sign-in failed: ${error}. Return to the terminal.` : "Signed in. Close this tab and return to the terminal.");
      done(error ? new Error(`Google returned ${error}`) : code ? null : new Error("No code in the callback"), code);
    });
    const timer = setTimeout(() => done(new Error("Sign-in timed out after 5 minutes")), SIGN_IN_TIMEOUT_MS);
    function done(err: Error | null, code?: string | null) {
      clearTimeout(timer);
      server.close();
      server.closeAllConnections();
      if (err) reject(err);
      else resolve(code!);
    }
    server.on("error", (err: NodeJS.ErrnoException) =>
      reject(err.code === "EADDRINUSE" ? new Error(`Port ${PORT} is in use. Stop whatever is listening on it and rerun.`) : err),
    );
    server.listen(PORT, HOST);
  });
}

async function signIn(account: Account): Promise<string> {
  const { verifier, challenge } = pkcePair();
  const state = base64url(randomBytes(16));
  const url = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  url.search = new URLSearchParams({
    client_id: CLIENT_ID!,
    redirect_uri: REDIRECT_URI,
    response_type: "code",
    scope: account.scopes.join(" "),
    access_type: "offline", // returns a refresh token
    prompt: "consent select_account",
    code_challenge: challenge,
    code_challenge_method: "S256",
    state,
    ...(account.loginHint ? { login_hint: account.loginHint } : {}),
  }).toString();

  const codePromise = waitForCode(state);
  console.log(`\nSign in with your ${account.label}.`);
  console.log("A browser tab is opening. On \"Google hasn't verified this app\", click Advanced, then Go to Codesplosion Digest. Tick every box.");
  console.log(`If no tab opens, paste this into the browser:\n${url}\n`);
  execFile("open", [url.toString()], () => {});
  const code = await codePromise;

  const tokens = await tokenRequest({ code, code_verifier: verifier, redirect_uri: REDIRECT_URI, grant_type: "authorization_code" });
  const missing = missingScopes(tokens.scope ?? "", account.scopes);
  if (missing.length) throw new Error(`Not granted: ${missing.join(", ")}. Rerun with --sign-in and tick every box.`);
  if (!tokens.refresh_token) throw new Error("Google returned no refresh token. Rerun with --sign-in.");
  saveSecrets(new Map([[account.key, tokens.refresh_token]]));
  console.log(`Saved ${account.key} to private/secrets.env.`);
  return tokens.access_token;
}

// Reuses the saved refresh token; signs in again if there is none or Google revoked it.
async function accessTokenFor(account: Account): Promise<string> {
  const saved = secrets.get(account.key);
  if (saved && !forceSignIn) {
    try {
      const tokens = await tokenRequest({ refresh_token: saved, grant_type: "refresh_token" });
      const missing = missingScopes(tokens.scope ?? "", account.scopes);
      if (!missing.length) return tokens.access_token;
      console.log(`Saved token lacks ${missing.join(", ")}; signing in again.`);
    } catch (err) {
      console.log(`Saved token no longer works (${(err as Error).message}); signing in again.`);
    }
  }
  return signIn(account);
}

async function get<T>(token: string, url: string, query: Record<string, string> = {}): Promise<T> {
  const u = new URL(url);
  for (const [k, v] of Object.entries(query)) u.searchParams.set(k, v);
  const res = await fetch(u, { headers: { authorization: `Bearer ${token}` } });
  const body = (await res.json()) as T & { error?: { message?: string } };
  if (!res.ok) throw new Error(`${u.pathname} returned ${res.status}: ${body.error?.message ?? "unknown error"}`);
  return body;
}

// --- Checks ------------------------------------------------------------------------------------

async function checkWork(token: string) {
  const cal = "https://www.googleapis.com/calendar/v3";
  const { items: calendars = [] } = await get<{ items?: { id: string; primary?: boolean }[] }>(token, `${cal}/users/me/calendarList`);
  const primary = calendars.find((c) => c.primary);
  console.log(`Calendar: signed in as ${primary?.id ?? "unknown"}; ${calendars.length} calendar(s).`);

  const start = new Date();
  start.setHours(0, 0, 0, 0);
  const end = new Date(start);
  end.setDate(end.getDate() + 1);
  const { items: events = [] } = await get<{ items?: { attendees?: unknown[] }[] }>(token, `${cal}/calendars/primary/events`, {
    timeMin: start.toISOString(),
    timeMax: end.toISOString(),
    singleEvents: "true",
    maxResults: "100",
  });
  console.log(`  Today: ${events.length} event(s), ${events.filter((e) => e.attendees?.length).length} with attendees.`);

  const tasks = "https://tasks.googleapis.com/tasks/v1";
  const { items: lists = [] } = await get<{ items?: { id: string; title: string }[] }>(token, `${tasks}/users/@me/lists`);
  console.log(`Tasks: ${lists.length} list(s).`);
  for (const list of lists) {
    const { items = [] } = await get<{ items?: unknown[] }>(token, `${tasks}/lists/${encodeURIComponent(list.id)}/tasks`, {
      showCompleted: "false",
      maxResults: "100",
    });
    console.log(`  ${list.title}: ${items.length} open`);
  }
  if (!lists.some((l) => l.title === TEST_TASK_LIST)) {
    console.log(`  No "${TEST_TASK_LIST}" list yet. Create it in Google Tasks before the slice 2 live smoke test.`);
  }
}

async function checkMail(token: string) {
  const gmail = "https://gmail.googleapis.com/gmail/v1/users/me";
  const profile = await get<{ emailAddress: string }>(token, `${gmail}/profile`);
  console.log(`Gmail: signed in as ${profile.emailAddress}.`);

  const { labels = [] } = await get<{ labels?: { id: string; name: string; type: string }[] }>(token, `${gmail}/labels`);
  const notFound: string[] = [];
  const clientSubLabels = labels.map((l) => l.name).filter((n) => n !== CLIENT_LABEL && isUnderLabel(n, CLIENT_LABEL)).sort();
  for (const name of [...GMAIL_LABELS, ...clientSubLabels]) {
    const label = labels.find((l) => l.name === name);
    if (!label) {
      const near = labels.filter((l) => l.type === "user" && /news|codesplosion/i.test(l.name)).map((l) => l.name);
      console.log(`  Label "${name}" not found. Close matches: ${near.join(", ") || "none"}.`);
      notFound.push(name);
      continue;
    }
    const { messages = [], resultSizeEstimate = 0 } = await get<{ messages?: { id: string }[]; resultSizeEstimate?: number }>(
      token,
      `${gmail}/messages`,
      { labelIds: label.id, q: `newer_than:${SCAN_DAYS}d`, maxResults: String(SAMPLE_PER_LABEL) },
    );
    // Only the From header is requested, so no subject or body reaches this process.
    const senders: { name: string; domain: string }[] = [];
    for (let i = 0; i < messages.length; i += 10) {
      const batch = await Promise.all(
        messages.slice(i, i + 10).map((m) =>
          get<{ payload?: { headers?: { name: string; value: string }[] } }>(token, `${gmail}/messages/${m.id}`, {
            format: "metadata",
            metadataHeaders: "From",
          }),
        ),
      );
      for (const msg of batch) senders.push(senderOf(msg.payload?.headers?.find((h) => h.name === "From")?.value ?? ""));
    }
    const keys = isUnderLabel(name, CLIENT_LABEL) ? senders.map((s) => s.domain) : senders.map((s) => `${s.name} (${s.domain})`);
    console.log(`  ${name}: about ${resultSizeEstimate} message(s) in the last ${SCAN_DAYS} days; senders in the latest ${messages.length}:`);
    for (const [key, n] of tally(keys)) console.log(`    ${n}  ${key}`);
  }
  if (notFound.length) throw new Error(`label(s) not found: ${notFound.join(", ")}`);
}

// --- Run ---------------------------------------------------------------------------------------

let failed = false;
for (const [account, check] of [
  [ACCOUNTS[0], checkWork],
  [ACCOUNTS[1], checkMail],
] as const) {
  try {
    await check(await accessTokenFor(account));
  } catch (err) {
    failed = true;
    console.error(`\n${account.label} failed: ${(err as Error).message}`);
  }
}
console.log(failed ? "\nGoogle check finished with failures." : "\nGoogle check passed.");
process.exit(failed ? 1 : 0);
