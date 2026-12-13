import { NewsView } from "../../components/news/NewsView.tsx";
import { db } from "../../lib/db.ts";
import { keySources } from "../../services/feeds/sources.ts";
import { getNewsPage } from "../../services/news.ts";

export const dynamic = "force-dynamic";

export default async function Page() {
  const now = new Date();
  return <NewsView initial={await getNewsPage(db, "HOME_DESIGN", now)} serverNow={now.toISOString()} sources={keySources("HOME_DESIGN")} />;
}
