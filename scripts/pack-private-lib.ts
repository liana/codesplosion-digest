import fs from "node:fs";
import path from "node:path";

// The deepest existing ancestor resolved through symlinks, with the not-yet-created rest joined back on.
export function realPathOf(target: string): string {
  const rest: string[] = [];
  let dir = path.resolve(target);
  while (!fs.existsSync(dir)) {
    rest.unshift(path.basename(dir));
    dir = path.dirname(dir);
  }
  return path.join(fs.realpathSync(dir), ...rest);
}

// The archive path: ~/codesplosion-private-YYYY-MM-DD.tar.gz unless a path is given.
// A path inside the repo is refused, whether it gets there by "..", a symlinked folder or the repo's own symlinked path.
export function privateArchivePath(repo: string, home: string, day: string, override?: string): string {
  const out = path.resolve(override ?? path.join(home, `codesplosion-private-${day}.tar.gz`));
  const rel = path.relative(realPathOf(repo), realPathOf(path.dirname(out)));
  const inside = rel === "" || (rel !== ".." && !rel.startsWith(".." + path.sep) && !path.isAbsolute(rel));
  if (inside) throw new Error("The archive must be written outside the repo.");
  return out;
}
