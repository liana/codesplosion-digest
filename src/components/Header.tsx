import Link from "next/link";
import { clockText } from "../lib/dates.ts";

const PAGES = [
  { href: "/", label: "Today" },
  { href: "/ai", label: "AI" },
  { href: "/healthcare", label: "Healthcare" },
  { href: "/home-design", label: "Home & Design" },
];

type Props = { current: string; refreshedAt?: string | null; refreshing?: boolean; onRefresh?: () => void };

export function Header({ current, refreshedAt, refreshing, onRefresh }: Props) {
  return (
    <header className="bar">
      <span className="brand">Codesplosion Digest</span>
      <nav aria-label="Pages">
        <ul>
          {PAGES.map((p) => (
            <li key={p.href}>
              <Link href={p.href} aria-current={p.href === current ? "page" : undefined}>{p.label}</Link>
            </li>
          ))}
        </ul>
      </nav>
      {onRefresh && (
        <span className="refresh">
          {refreshedAt ? `Refreshed ${clockText(new Date(refreshedAt))}` : "Not refreshed yet"}
          <button className="btn" onClick={onRefresh} disabled={refreshing}>{refreshing ? "Refreshing" : "Refresh"}</button>
        </span>
      )}
    </header>
  );
}
