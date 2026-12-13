// Slice 5: GitHub, invented repo and commits. Accepts only the invented token from invented-secrets.env.
// Commit times fall at 09:00 and 09:30 local on the day asked for (the `since` the app sends).
const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

function handle(url, init) {
  const headers = new Headers(init?.headers);
  if ((init?.method ?? "GET") !== "GET") return json({ message: "GET only" }, 405);
  if (headers.get("authorization") !== "Bearer invented-github-token") return json({ message: "Bad credentials" }, 401);
  if (url.pathname === "/user") return json({ login: "example-user" });
  if (url.pathname === "/user/repos") {
    return json([{ full_name: "example-user/larkspur-portal", pushed_at: new Date().toISOString() }]);
  }
  if (url.pathname === "/repos/example-user/larkspur-portal/commits") {
    if (url.searchParams.get("author") !== "example-user") return json([]);
    const since = new Date(url.searchParams.get("since"));
    // `since` is the local midnight, so adding hours lands at local 09:00 and 09:30.
    const at = (h, m) => new Date(since.getTime() + (h * 60 + m) * 60_000).toISOString();
    const commit = (sha, message, date) => ({ sha, html_url: `https://git.example/larkspur-portal/${sha.slice(0, 7)}`, commit: { message, author: { date }, committer: { date } } });
    return json([
      commit("1111111aaaaaaa", "Add pilot scope page\n\nLonger body that is never shown", at(9, 0)),
      commit("2222222bbbbbbb", "Split export into its own job", at(9, 30)),
    ]);
  }
  return json({ message: "Not Found" }, 404);
}

export const hosts = { "api.github.com": handle };
