// One refresh function per scope. The refresh route calls this map; each stream fills in its own function, never this file.
// TODAY refreshes the context banner and returns it: every other Today section reads live when the page loads.
import type { RefreshScope } from "../contracts/shared.ts";
import type { Db } from "../lib/db.ts";
import type { Coords } from "./weather.ts";
import { refreshDossiers } from "./dossiers.ts";
import { refreshNews } from "./news.ts";
import { refreshPulse } from "./pulse.ts";
import { refreshContext } from "./refresh.ts";
import { refreshShutdown } from "./shutdown.ts";
import { refreshTasks } from "./tasks.ts";

type Refresher = (db: Db, now: Date, coords?: Coords) => Promise<unknown>;

export const REFRESHERS: Record<RefreshScope, Refresher> = {
  TODAY: refreshContext,
  CONTEXT: refreshContext,
  DOSSIERS: refreshDossiers,
  TASKS: refreshTasks,
  PULSE: refreshPulse,
  SHUTDOWN: refreshShutdown,
  NEWS_AI: (db, now) => refreshNews(db, "AI", now),
  NEWS_HEALTHCARE: (db, now) => refreshNews(db, "HEALTHCARE", now),
  NEWS_HOME_DESIGN: (db, now) => refreshNews(db, "HOME_DESIGN", now),
};
