// GitHub commits, through the fine-grained read-only token. Pulse and Shutdown both read them.
// Endpoint: GET /user/repos (sorted by last push) to find repos pushed to since the day began, then
// GET /repos/{owner}/{repo}/commits?author=<user>&since&until for each. Both work on private repos with a fine-grained
// token that has Metadata and Contents read; the search and events endpoints don't list private commits reliably.
// Commits on a repo's default branch only.
import { z } from "zod";
import { GITHUB } from "../config/pulse.ts";
import { fromDayKey, addDays } from "../lib/dates.ts";
import { politeFetch } from "../lib/fetch.ts";
import { getSecret } from "../lib/secrets.ts";
import type { Commit } from "../lib/view-types.ts";

type Fetcher = typeof politeFetch;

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

  const perRepo = await Promise.all(
    repos.map(async (repo) => {
      const q = new URLSearchParams({ author: GITHUB.user, since: iso(since), until: iso(until), per_page: "100" });
      const rows = Commits.parse(await get(`${GITHUB.api}/repos/${repo.full_name}/commits?${q}`, token, fetcher));
      return rows.flatMap((c): Commit[] => {
        const at = c.commit.author?.date ?? c.commit.committer?.date;
        const when = at ? new Date(at) : null;
        if (!when || when < since || when >= until) return [];
        return [{ repo: repo.full_name.split("/").pop() ?? repo.full_name, sha: c.sha.slice(0, 7), message: c.commit.message.split("\n")[0].trim(), url: c.html_url, at: when.toISOString() }];
      });
    }),
  );
  return perRepo.flat().sort((a, b) => b.at.localeCompare(a.at));
}
