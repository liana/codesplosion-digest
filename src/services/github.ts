// GitHub commits, through the fine-grained read-only token. Pulse and Shutdown both read them.
// Endpoint: GET /user/repos (sorted by last push) to find repos pushed to since the day began, then
// GET /user for the token owner's login, then GET /repos/{owner}/{repo}/commits?author=<login>&since&until for each. Both work on private repos with a fine-grained
// token that has Metadata and Contents read; the search and events endpoints don't list private commits reliably.
// Commits on a repo's default branch only.
import { z } from "zod";
import { GITHUB } from "../config/pulse.ts";
import { fromDayKey, addDays } from "../lib/dates.ts";
import { politeFetch } from "../lib/fetch.ts";
import { getSecret } from "../lib/secrets.ts";
import type { Commit } from "../lib/view-types.ts";

type Fetcher = typeof politeFetch;

const Login = z.object({ login: z.string().min(1) });
const Repos = z.array(z.object({ full_name: z.string(), pushed_at: z.string().nullable() }));
const Commits = z.array(
  z.object({
    sha: z.string(),
    html_url: z.string(),
    commit: z.object({ message: z.string(), author: z.object({ date: z.string() }).nullable(), committer: z.object({ date: z.string() }).nullable() }),
  }),
);

const startOf = (key: string) => {
  const d = fromDayKey(key);
  d.setHours(0, 0, 0, 0);
  return d;
};
const iso = (d: Date) => d.toISOString().replace(/\.\d{3}Z$/, "Z");

const REPO_CONCURRENCY = 5;

// Runs fn over items with at most `limit` in flight; results keep the input order and never reject.
async function mapLimit<T, R>(items: T[], limit: number, fn: (item: T) => Promise<R>): Promise<PromiseSettledResult<R>[]> {
  const out: PromiseSettledResult<R>[] = new Array(items.length);
  let next = 0;
  const worker = async () => {
    while (next < items.length) {
      const i = next++;
      out[i] = await Promise.allSettled([fn(items[i])]).then(([r]) => r);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return out;
}

// Only a real github.com https link is passed through; anything else is rebuilt from the repo and sha.
function commitUrl(htmlUrl: string, fullName: string, sha: string): string {
  try {
    const u = new URL(htmlUrl);
    if (u.protocol === "https:" && u.hostname === "github.com") return u.href;
  } catch {
    // fall through to the built link
  }
  return `https://github.com/${fullName.split("/").map(encodeURIComponent).join("/")}/commit/${sha}`;
}

async function get(url: string, token: string, fetcher: Fetcher): Promise<unknown> {
  const res = await fetcher(url, {
    method: "GET",
    headers: { authorization: `Bearer ${token}`, accept: "application/vnd.github+json", "x-github-api-version": GITHUB.apiVersion },
  });
  if (!res.ok) throw new Error(`GitHub answered ${res.status}.`);
  return res.json();
}

// The user's commits on the local day `date` ("YYYY-MM-DD"), newest first, first line of the message only.
export async function getCommits(date: string, fetcher: Fetcher = politeFetch): Promise<Commit[]> {
  const token = getSecret(GITHUB.secretKey);
  if (!token) throw new Error("No GitHub token is saved.");
  const since = startOf(date);
  const until = startOf(addDays(date, 1));

  const repoQuery = new URLSearchParams({ sort: "pushed", direction: "desc", per_page: "100", affiliation: "owner,collaborator,organization_member" });
  const repos = Repos.parse(await get(`${GITHUB.api}/user/repos?${repoQuery}`, token, fetcher)).filter(
    (r) => r.pushed_at !== null && new Date(r.pushed_at) >= since,
  );

  if (repos.length === 0) return [];
  // The author filter is the token owner's own login, asked of GitHub, so no username lives in config.
  const { login } = Login.parse(await get(`${GITHUB.api}/user`, token, fetcher));

  const settled = await mapLimit(repos, REPO_CONCURRENCY, async (repo) => {
    const repoPath = repo.full_name.split("/").map(encodeURIComponent).join("/");
    const q = new URLSearchParams({ author: login, since: iso(since), until: iso(until), per_page: "100" });
    const rows = Commits.parse(await get(`${GITHUB.api}/repos/${repoPath}/commits?${q}`, token, fetcher));
    return rows.flatMap((c): (Commit & { full: string })[] => {
      const at = c.commit.author?.date ?? c.commit.committer?.date;
      const when = at ? new Date(at) : null;
      if (!when || when < since || when >= until) return [];
      return [{ full: c.sha, repo: repo.full_name.split("/").pop() ?? repo.full_name, sha: c.sha.slice(0, 7), message: c.commit.message.split("\n")[0].trim(), url: commitUrl(c.html_url, repo.full_name, c.sha), at: when.toISOString() }];
    });
  });
  const ok = settled.filter((r): r is PromiseFulfilledResult<(Commit & { full: string })[]> => r.status === "fulfilled");
  if (repos.length > 0 && ok.length === 0) throw new Error("GitHub commits didn't load for any repo.");
  const bySha = new Map<string, Commit>(); // the same commit can come back through a fork or a renamed repo
  for (const { full, ...c } of ok.flatMap((r) => r.value)) if (!bySha.has(full)) bySha.set(full, c);
  return [...bySha.values()].sort((a, b) => b.at.localeCompare(a.at));
}
