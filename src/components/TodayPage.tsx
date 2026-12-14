"use client";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import type { TodayView } from "../contracts/views.ts";
import { useBanner } from "../hooks/useBanner.ts";
import { useClock } from "../hooks/useClock.ts";
import { useDossiers } from "../hooks/useDossiers.ts";
import { usePriority } from "../hooks/usePriority.ts";
import { useShutdown } from "../hooks/useShutdown.ts";
import { useTasks } from "../hooks/useTasks.ts";
import { dayChanged, dayKey, minutesNow, minutesOf } from "../lib/dates.ts";
import { TODAY } from "../config/today.ts";
import { bannerReopens } from "../lib/workday.ts";
import { ContextBanner } from "./ContextBanner.tsx";
import { Header } from "./Header.tsx";
import { Rail } from "./Rail.tsx";
import { SideColumn } from "./SideColumn.tsx";

export function TodayPage({ view, serverNow }: { view: TodayView; serverNow: string }) {
  const now = useClock(serverNow);
  const { banner, refreshing, settled, refresh, setMood, moodError } = useBanner(view.banner);
  const tasks = useTasks(view.tasks);
  const shutdown = useShutdown(view.shutdown);
  const dossiers = useDossiers(view.dossiers);
  const priority = usePriority(view.priority);
  const router = useRouter();
  const reloadedFor = useRef<string | null>(null);
  // Past midnight the loaded data is yesterday's. Reload it on the server; the page remounts on the new date.
  useEffect(() => {
    if (dayChanged(view.date, now) && reloadedFor.current !== dayKey(now)) {
      reloadedFor.current = dayKey(now);
      router.refresh();
    }
  }, [view.date, now, router]);
  const [manual, setManual] = useState<Record<string, boolean>>({});
  const [forcedShutdown, setForcedShutdown] = useState(false);
  const [expanded, setExpanded] = useState(view.banner.defaultExpanded);

  // Only the user collapses the banner (decided Dec 13): a check-in never closes it. Crossing the reopen time opens it once
  // for the evening check-in; the user's own toggle holds otherwise.
  const pastReopen = minutesNow(now) >= minutesOf(TODAY.banner.reopenAt);
  const [wasPastReopen, setWasPastReopen] = useState(pastReopen);
  if (wasPastReopen !== pastReopen) {
    setWasPastReopen(pastReopen);
    if (bannerReopens(wasPastReopen, pastReopen, banner.today.evening)) setExpanded(true);
  }

  const refreshAll = async () => {
    setManual({}); // a refresh resets dossiers to open-until-the-meeting-ends
    await Promise.all([refresh(), tasks.refresh(), shutdown.refresh(), dossiers.refresh()]);
  };

  // Checking or unchecking a task also changes what shipped and the unfinished count; roll-forward refreshes both sections itself, even when it fails partway.
  const toggleTask = async (id: string, title: string, done: boolean) => {
    if (await tasks.toggle(id, title, done)) await shutdown.refresh();
  };
  const rollForward = async () => {
    await shutdown.rollForward(tasks.refresh);
  };

  return (
    <>
      <Header current="/" refreshedAt={banner.status.refreshedAt} refreshing={refreshing} onRefresh={refreshAll} />
      <main>
        <ContextBanner banner={banner} now={now} expanded={expanded} moodError={moodError} weatherSettled={settled} onToggle={() => setExpanded((e) => !e)} onMood={setMood} />
        {dossiers.section.status.failures.map((f) => <p className="status problem-line" key={f.source}>{f.message}</p>)}
        <div className="layout">
          <Rail
            dossiers={dossiers.section.data}
            shutdown={shutdown}
            now={now}
            manual={manual}
            forcedShutdown={forcedShutdown}
            onToggle={(id, open) =>
              setManual((m) => {
                const { [id]: _drop, ...rest } = m;
                return open === null ? rest : { ...rest, [id]: open };
              })
            }
            onShutNow={() => setForcedShutdown(true)}
            onRollForward={rollForward}
          />
          <SideColumn date={view.date} priority={priority} tasks={tasks} onToggleTask={toggleTask} pulse={view.pulse} />
        </div>
      </main>
    </>
  );
}
