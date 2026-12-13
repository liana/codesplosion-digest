"use client";
// The shared newsletter format: a masthead with the source key, one hero, a magazine grid, then compact cards.
// Each lane sets data-lane so its stylesheet gives the same markup its own look.
import type { NewsPageView } from "../../lib/view-types.ts";
import { useClock } from "../../hooks/useClock.ts";
import { useNewsPage } from "../../hooks/useNewsPage.ts";
import { Header } from "../Header.tsx";
import { Status } from "../Status.tsx";
import type { KeySource } from "../../services/feeds/sources.ts";
import { LANE_PAGES } from "./lanes.ts";
import { NewsCard } from "./NewsCard.tsx";
import { SourceKey } from "./SourceKey.tsx";

const GRID_COUNT = 6;

export function NewsView({ initial, serverNow, sources }: { initial: NewsPageView; serverNow: string; sources: KeySource[] }) {
  const { page, refreshing, refresh } = useNewsPage(initial);
  const now = useClock(serverNow);
  const lane = LANE_PAGES[page.lane];
  const [hero, ...rest] = page.items;
  const grid = rest.slice(0, GRID_COUNT);
  const compact = rest.slice(GRID_COUNT);
  return (
    <>
      <Header current={lane.path} refreshedAt={page.status.refreshedAt} refreshing={refreshing} onRefresh={refresh} />
      <main className="nv" data-lane={page.lane}>
        <section className="nv-masthead">
          <p className="label">{lane.kicker}</p>
          <h1>{lane.title}</h1>
          <p className="nv-blurb">{lane.blurb}</p>
          <SourceKey page={page} sources={sources} />
          <Status status={page.status} />
        </section>
        {!hero ? (
          <p className="nv-empty">{refreshing ? "Loading the feeds." : "Nothing stored yet. Refresh to read the feeds."}</p>
        ) : (
          <>
            <NewsCard item={hero} lane={page.lane} now={now} size="hero" />
            {grid.length > 0 && <div className="nv-grid">{grid.map((i) => <NewsCard key={i.id} item={i} lane={page.lane} now={now} size="card" />)}</div>}
            {compact.length > 0 && <div className="nv-compact">{compact.map((i) => <NewsCard key={i.id} item={i} lane={page.lane} now={now} size="compact" />)}</div>}
          </>
        )}
      </main>
    </>
  );
}
