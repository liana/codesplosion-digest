import { TodayPage } from "../components/TodayPage.tsx";
import { db } from "../lib/db.ts";
import { getTodayView } from "../services/today.ts";

export const dynamic = "force-dynamic";

export default async function Page() {
  const now = new Date();
  const view = await getTodayView(db, now);
  return <TodayPage key={view.date} view={view} serverNow={now.toISOString()} />;
}
