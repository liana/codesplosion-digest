// Rules for the Today page itinerary. Times are local "HH:MM".
export const TODAY = {
  shutdownAt: "16:30", // Shutdown opens on its own here; "Shut down now" works any time
  clockTickMs: 60_000, // the now line, the sun and dossier collapse update once a minute
  banner: {
    // Open until the morning check-in is recorded, then collapsed; reopens at shutdown for the evening check-in.
    collapseAfterMorningCheckIn: true,
    reopenAt: "16:30",
  },
} as const;
