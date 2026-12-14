import type { CSSProperties } from "react";
import type { NewsItem } from "../../contracts/views.ts";
import { safeLink } from "../../lib/safe-url.ts";
import { ageLabel } from "./format.ts";
import { sourceColor } from "./lanes.ts";
import type { NewsLane } from "../../lib/view-types.ts";

type Props = { item: NewsItem; lane: NewsLane; now: Date; size: "hero" | "card" | "compact" };

// One item. The title is the link to the original; the whole card is the click target. Text only: no feed or email HTML is rendered. An inbox issue names its sender as the source.
export function NewsCard({ item, lane, now, size }: Props) {
  const href = safeLink(item.url);
  const Tag = size === "hero" ? "h2" : "h3";
  return (
    <article className={`nv-card nv-${size}`} style={{ "--src": sourceColor(lane, item.sourceId) } as CSSProperties}>
      <p className="nv-dateline"><span className="nv-source">{item.access === "INBOX" && item.sender ? item.sender : item.sourceName}</span><time dateTime={item.publishedAt}>{ageLabel(item.publishedAt, now)}</time></p>
      <Tag className="nv-title">
        {href ? <a href={href} target="_blank" rel="noopener noreferrer">{item.title}</a> : item.title}
      </Tag>
      {item.summary && <p className="nv-summary">{item.summary}</p>}
    </article>
  );
}
