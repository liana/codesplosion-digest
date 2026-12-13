import path from "node:path";

// The archive path: ~/codesplosion-private-YYYY-MM-DD.tar.gz unless a path is given. A path inside the repo is refused.
export function privateArchivePath(repo: string, home: string, day: string, override?: string): string {
  const out = path.resolve(override ?? path.join(home, `codesplosion-private-${day}.tar.gz`));
  const rel = path.relative(repo, out);
  if (!rel.startsWith("..") && !path.isAbsolute(rel)) throw new Error("The archive must be written outside the repo.");
  return out;
}
