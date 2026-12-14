// Rules for the Today page itinerary. Times are local "HH:MM".
export const TODAY = {
  shutdownAt: "16:30", // Shutdown opens on its own here; "Shut down now" works any time
  clockTickMs: 60_000, // the now line, the sun and dossier collapse update once a minute
  banner: {
    // On page load: open until the morning check-in is recorded, and again from reopenAt until the evening check-in.
    // While the page is open only the user collapses it; crossing reopenAt opens it (decided Dec 13).
    collapseAfterMorningCheckIn: true,
    reopenAt: "16:30",
  },
} as const;
