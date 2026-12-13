import type { CSSProperties } from "react";
import { NEWS, NEWS_SOURCES } from "../../config/news-sources.ts";
import type { NewsPageView } from "../../lib/view-types.ts";
import { shortDate } from "./format.ts";
import { sourceColor } from "./lanes.ts";

// The lane's feed sources, each in its rule color with its item count. A source with nothing in the last NEWS.staleDays carries a flag.
export function SourceKey({ page }: { page: NewsPageView }) {
  const stale = new Map(page.staleSources.map((s) => [s.sourceId, s]));
  const counts = new Map<string, number>();
  for (const i of page.items) counts.set(i.sourceId, (counts.get(i.sourceId) ?? 0) + 1);
  const sources = NEWS_SOURCES.filter((s) => s.lane === page.lane && s.access === "FEED");
  return (
    <ul className="nv-key" aria-label="Sources">
      {sources.map((s) => {
        const flag = stale.get(s.id);
        return (
          <li key={s.id} className={flag ? "nv-stale" : undefined} style={{ "--src": sourceColor(page.lane, s.id) } as CSSProperties}>
            <i aria-hidden="true" />
            <span className="nv-key-name">{s.name}</span>
            <span className="nv-key-meta">
              {flag
                ? <b className="nv-flag">{flag.lastPublishedAt ? `Nothing in ${NEWS.staleDays} days · last ${shortDate(flag.lastPublishedAt)}` : "Nothing yet"}</b>
                : `${counts.get(s.id) ?? 0} shown`}
            </span>
          </li>
        );
      })}
    </ul>
  );
}
