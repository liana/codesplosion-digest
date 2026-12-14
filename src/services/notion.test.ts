import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { registrableDomain, loadDomainOverrides, loadNotionTree, matchCompany, NotionError, readPageText, readSubjectTexts, recentSubjectPages, type Fetcher, type NotionCompany } from "./notion.ts";

const fixture = (name: string) => readFileSync(path.join(import.meta.dirname, "..", "..", "test", "fixtures", "notion", name), "utf8");
const reply = (body: string, status = 200) => new Response(body, { status, headers: { "content-type": "application/json" } });
const SECRETS = path.join(import.meta.dirname, "..", "..", "test", "fixtures", "stub", "invented-secrets.env");
const now = new Date(2026, 11, 10, 9, 0); // Dec 10; 60 days back is Oct 11

type Seen = { method: string; url: string; headers: Headers; body: string | undefined };
// Serves the invented Notion responses and records every request.
function stub(): { fetcher: Fetcher; seen: Seen[] } {
  const seen: Seen[] = [];
  const fetcher: Fetcher = async (url, init) => {
    seen.push({ method: init?.method ?? "GET", url, headers: new Headers(init?.headers), body: init?.body as string | undefined });
    const u = new URL(url);
    if (u.pathname === "/v1/search") return reply(fixture(JSON.parse(String(init?.body)).start_cursor ? "search-2.json" : "search-1.json"));
    const m = u.pathname.match(/^\/v1\/blocks\/([^/]+)\/children$/);
    if (m) {
      const cursor = u.searchParams.get("start_cursor");
      try {
        return reply(fixture(`blocks-${m[1]}${cursor ? `.${cursor}` : ""}.json`));
      } catch {
        return reply(JSON.stringify({ object: "list", results: [], next_cursor: null, has_more: false }));
      }
    }
    return reply("{}", 404);
  };
  return { fetcher, seen };
}

async function withToken<T>(fn: () => Promise<T>): Promise<T> {
  const saved = process.env.DIGEST_SECRETS_FILE;
  process.env.DIGEST_SECRETS_FILE = SECRETS;
  try {
    return await fn();
  } finally {
    if (saved === undefined) delete process.env.DIGEST_SECRETS_FILE;
    else process.env.DIGEST_SECRETS_FILE = saved;
  }
}

test("the tree lists companies under Prospects and Contracts with the stage from the parent's title", () =>
  withToken(async () => {
    const { fetcher } = stub();
    const tree = await loadNotionTree(fetcher);
    assert.equal(tree.root.title, "Codesplosion");
    assert.deepEqual(
      tree.companies.map((c) => [c.name, c.stage]).sort(),
      [["Fernhill Dental", "PROSPECT"], ["Marlow Robotics", "CONTRACT"]],
    );
    assert.equal(tree.companies.find((c) => c.name === "Marlow Robotics")?.notionUrl, "https://www.notion.so/co-marlow");
  }));

test("pages outside Prospects and Contracts, archived pages and pages outside the Codesplosion tree are ignored", () =>
  withToken(async () => {
    const { fetcher } = stub();
    const names = (await loadNotionTree(fetcher)).companies.map((c) => c.name);
    for (const ignored of ["Gone Co", "Not A Company", "Personal budget", "Database row", "Archive"]) assert.ok(!names.includes(ignored), ignored);
  }));

test("requests are read-only: one paginated POST /v1/search and GETs for blocks, with the token and Notion-Version", () =>
  withToken(async () => {
    const { fetcher, seen } = stub();
    const tree = await loadNotionTree(fetcher);
    await readSubjectTexts(tree, "co-fernhill", now, fetcher);
    const posts = seen.filter((s) => s.method === "POST");
    assert.equal(posts.length, 2, "two search pages");
    assert.ok(posts.every((s) => s.url === "https://api.notion.com/v1/search"));
    assert.ok(seen.filter((s) => s.method !== "POST").every((s) => s.method === "GET" && s.url.startsWith("https://api.notion.com/v1/blocks/")));
    for (const s of seen) {
      assert.equal(s.headers.get("authorization"), "Bearer invented-notion-token");
      assert.equal(s.headers.get("notion-version"), "2022-06-28");
    }
  }));

test("subject pages are those under the company edited in the last 60 days, newest first", () =>
  withToken(async () => {
    const tree = await loadNotionTree(stub().fetcher);
    assert.deepEqual(recentSubjectPages(tree, "co-fernhill", now).map((p) => p.title), ["Intake project", "Empty notes", "Mira Okafor"]); // Old pricing talk is from August
    assert.ok(recentSubjectPages(tree, "co-fernhill", new Date(2026, 8, 30)).some((p) => p.title === "Old pricing talk"), "60 days before Sep 30 is Aug 1");
    assert.ok(!recentSubjectPages(tree, "co-fernhill", new Date(2026, 9, 1)).some((p) => p.title === "Old pricing talk"), "60 days before Oct 1 is Aug 2");
  }));

test("a page's blocks become plain text, nested items and later pages included, with images and child pages left out", () =>
  withToken(async () => {
    const { text, truncated } = await readPageText("sub-intake", stub().fetcher);
    assert.equal(truncated, false);
    assert.equal(
      text,
      [
        "Where we are",
        "Mira wants the intake form live by March 3.",
        "Open question: who owns the consent text?",
        "Legal said they would answer by Friday.",
        "Send the revised estimate",
        "Phase | Due",
        "Pilot | Feb 1",
      ].join("\n"),
    );
  }));

test("readSubjectTexts labels each page page:<id> and skips pages with no text", () =>
  withToken(async () => {
    const { fetcher } = stub();
    const tree = await loadNotionTree(fetcher);
    const texts = await readSubjectTexts(tree, "co-fernhill", now, fetcher);
    assert.deepEqual(texts.map((t) => t.sourceId), ["page:sub-intake", "page:sub-mira"]);
    assert.equal(texts[1].text, "Mira prefers phone calls to email.");
  }));

test("failures give a plain message without the token or the response body", () =>
  withToken(async () => {
    const secretBody = "TOKEN-LEAK-body";
    const bad = (status: number): Fetcher => async () => reply(secretBody, status);
    for (const status of [401, 500]) {
      await assert.rejects(loadNotionTree(bad(status)), (e: Error) => e instanceof NotionError && !e.message.includes(secretBody) && !e.message.includes("invented-notion-token"));
    }
    await assert.rejects(loadNotionTree(async () => { throw new Error("socket with token invented-notion-token"); }), (e: Error) => e instanceof NotionError && !e.message.includes("invented"));
    await assert.rejects(loadNotionTree(async () => reply("<html>")), NotionError);
  }));

test("no token means no request", async () => {
  const saved = process.env.DIGEST_SECRETS_FILE;
  process.env.DIGEST_SECRETS_FILE = "/nonexistent/secrets.env";
  try {
    const { fetcher, seen } = stub();
    await assert.rejects(loadNotionTree(fetcher), /isn't connected/);
    assert.equal(seen.length, 0);
  } finally {
    if (saved === undefined) delete process.env.DIGEST_SECRETS_FILE;
    else process.env.DIGEST_SECRETS_FILE = saved;
  }
});

test("a workspace with no Codesplosion page is an error, not an empty list", () =>
  withToken(async () => {
    await assert.rejects(loadNotionTree(async () => reply(JSON.stringify({ results: [], has_more: false, next_cursor: null }))), /no page called Codesplosion/);
  }));

// ── Domain matching ────────────────────────────────────────

const companies: NotionCompany[] = [
  { id: "1", name: "Fernhill Dental", notionUrl: "https://www.notion.so/1", stage: "PROSPECT" },
  { id: "2", name: "Marlow Robotics", notionUrl: "https://www.notion.so/2", stage: "CONTRACT" },
  { id: "3", name: "Acme", notionUrl: "https://www.notion.so/3", stage: "PROSPECT" },
  { id: "4", name: "Acme", notionUrl: "https://www.notion.so/4", stage: "CONTRACT" },
];

test("domain match: the override file wins over a name match", () => {
  assert.equal(matchCompany(companies, ["pat@fernhill.example"], {}), null, "no label equals the company name squashed");
  assert.equal(matchCompany(companies, ["pat@fernhilldental.example"], {})?.id, "1");
  assert.equal(matchCompany(companies, ["pat@marlow.example"], { "marlow.example": "Marlow Robotics" })?.id, "2");
  assert.equal(matchCompany(companies, ["pat@acme.example"], { "acme.example": "Fernhill Dental" })?.id, "1");
});

test("domain match: subdomains of an override match, and an override naming a missing company falls through to the name match", () => {
  assert.equal(matchCompany(companies, ["a@mail.marlow.example"], { "marlow.example": "Marlow Robotics" })?.id, "2");
  assert.equal(matchCompany(companies, ["a@acme.example"], { "acme.example": "No Such Company" })?.id, "4");
});

test("domain match: by name against the registrable label, ignoring case, punctuation and a country suffix", () => {
  assert.equal(matchCompany(companies, ["a@Fernhill-Dental.example"])?.id, "1");
  assert.equal(matchCompany(companies, ["a@mail.marlowrobotics.co.uk"])?.id, "2");
  assert.equal(matchCompany(companies, ["a@nobody.example"]), null);
});

test("domain match: personal domains never match, even when an override or a company name would", () => {
  const gmail: NotionCompany = { id: "9", name: "Gmail", notionUrl: "https://www.notion.so/9", stage: "PROSPECT" };
  assert.equal(matchCompany([...companies, gmail], ["someone@gmail.com"]), null);
  assert.equal(matchCompany(companies, ["someone@gmail.com"], { "gmail.com": "Marlow Robotics" }), null);
  assert.equal(matchCompany(companies, ["x@gmail.com", "y@marlowrobotics.example"])?.id, "2", "a later work address still matches");
});

test("domain match: a Contract wins over a Prospect with the same name", () => {
  assert.equal(matchCompany(companies, ["a@acme.example"])?.stage, "CONTRACT");
});

test("domain match: malformed addresses are skipped", () => {
  assert.equal(matchCompany(companies, ["", "no-at-sign", "a@localhost"]), null);
});

test("the override file: missing is empty, domains are lower-cased, a bad file is a plain error", () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), "overrides-"));
  try {
    assert.deepEqual(loadDomainOverrides(path.join(dir, "none.json")), {});
    writeFileSync(path.join(dir, "ok.json"), JSON.stringify({ "Marlow.Example": "Marlow Robotics" }));
    assert.deepEqual(loadDomainOverrides(path.join(dir, "ok.json")), { "marlow.example": "Marlow Robotics" });
    writeFileSync(path.join(dir, "bad.json"), JSON.stringify(["x"]));
    assert.throws(() => loadDomainOverrides(path.join(dir, "bad.json")), NotionError);
    writeFileSync(path.join(dir, "broken.json"), "{");
    assert.throws(() => loadDomainOverrides(path.join(dir, "broken.json")), NotionError);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

// ── Review fixes (slice 3a) ────────────────────────────────

const page = (id: string, title: string, parent: Record<string, unknown>) => ({
  object: "page", id, url: `https://www.notion.so/${id}`, last_edited_time: "2026-12-01T10:00:00.000Z", archived: false, parent,
  properties: { title: { id: "title", type: "title", title: [{ plain_text: title }] } },
});
const topRoot = page("root0001", "Codesplosion", { type: "workspace", workspace: true });
const paragraph = (id: string, text: string) => ({ object: "block", id, type: "paragraph", has_children: false, paragraph: { rich_text: [{ plain_text: text }] } });
const list = (results: unknown[], next: string | null) => reply(JSON.stringify({ object: "list", results, has_more: next !== null, next_cursor: next }));

test("search stops after 20 pages of results even when Notion keeps sending new cursors", () =>
  withToken(async () => {
    let calls = 0;
    const tree = await loadNotionTree(async () => list([topRoot], `cursor-${++calls}`));
    assert.equal(calls, 20);
    assert.equal(tree.root.id, "root0001");
  }));

test("search stops when a cursor repeats", () =>
  withToken(async () => {
    let calls = 0;
    await loadNotionTree(async () => {
      calls++;
      return list([topRoot], "same-cursor");
    });
    assert.equal(calls, 2);
  }));

test("blocks: a repeated cursor stops the read and marks the page truncated", () =>
  withToken(async () => {
    let calls = 0;
    const result = await readPageText("p", async () => list([paragraph(`b${++calls}`, "Line")], "same-cursor"));
    assert.equal(calls, 2);
    assert.deepEqual(result, { text: "Line\nLine", truncated: true });
  }));

test("blocks: has_more with no results stops the read and marks the page truncated", () =>
  withToken(async () => {
    let calls = 0;
    const result = await readPageText("p", async () => list([], `cursor-${++calls}`));
    assert.equal(calls, 1);
    assert.deepEqual(result, { text: "", truncated: true });
  }));

test("blocks: the 500-block cap still holds, and a cut page is marked truncated", () =>
  withToken(async () => {
    let calls = 0;
    const result = await readPageText("p", async () => {
      calls++;
      return list(Array.from({ length: 100 }, (_, i) => paragraph(`b${calls}-${i}`, `Line ${calls}-${i}`)), `cursor-${calls}`);
    });
    assert.equal(result.text.split("\n").length, 500);
    assert.equal(result.truncated, true);
    assert.equal(calls, 6);
  }));

test("readSubjectTexts passes the truncated flag through", () =>
  withToken(async () => {
    const { fetcher } = stub();
    const texts = await readSubjectTexts(await loadNotionTree(fetcher), "co-fernhill", now, fetcher);
    assert.ok(texts.every((t) => t.truncated === false));
  }));

test("root: a Codesplosion page that isn't at the top of the workspace doesn't count", () =>
  withToken(async () => {
    const nested = page("fake-root", "Codesplosion", { type: "page_id", page_id: "someone-elses-page" });
    await assert.rejects(loadNotionTree(async () => list([nested], null)), (e: Error) => e instanceof NotionError && /no page called Codesplosion/.test(e.message));
  }));

test("root: two top-level Codesplosion pages are a plain error", () =>
  withToken(async () => {
    const second = page("root0002", "Codesplosion", { type: "workspace", workspace: true });
    await assert.rejects(loadNotionTree(async () => list([topRoot, second], null)), (e: Error) => e instanceof NotionError && /more than one/.test(e.message));
  }));

test("domain match: only the registrable label counts, never a subdomain label", () => {
  const mail: NotionCompany = { id: "m", name: "Mail", notionUrl: "https://www.notion.so/m", stage: "CONTRACT" };
  assert.equal(matchCompany([...companies, mail], ["a@mail.acme.example"])?.id, "4", "acme, not Mail");
  assert.equal(matchCompany([mail], ["a@mail.acme.example"]), null);
  assert.equal(matchCompany(companies, ["a@fernhilldental.attacker.example"]), null);
  assert.equal(matchCompany(companies, ["a@fernhilldental.example"])?.id, "1");
  assert.equal(matchCompany(companies, ["a@app.fernhilldental.example"])?.id, "1");
  assert.equal(matchCompany(companies, ["a@fernhilldental.com.au", "b@fernhilldental.co.jp"])?.id, "1");
  assert.equal(matchCompany(companies, ["a@fernhilldental.co.example"]), null, "co is a suffix only under a country code");
});

test("the registrable domain keeps the owner's label and its public suffix", () => {
  assert.equal(registrableDomain("mail.acme-health.co.uk"), "acme-health.co.uk");
  assert.equal(registrableDomain("fernhilldental.attacker.example"), "attacker.example");
  assert.equal(registrableDomain("acme.example"), "acme.example");
  assert.equal(registrableDomain("localhost"), null);
});
