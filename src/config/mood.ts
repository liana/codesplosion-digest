// The six-point mood scale. Values are stored 1 to 6; null means no check-in.
export const MOOD_SCALE = [
  { value: 1, emoji: "😱", label: "Scream", color: "#C9785F" },
  { value: 2, emoji: "😭", label: "Awful", color: "#E2A98C" },
  { value: 3, emoji: "😟", label: "Rough", color: "#F0D9B5" },
  { value: 4, emoji: "😐", label: "Okay", color: "#DCE5D6" },
  { value: 5, emoji: "😊", label: "Good", color: "#8DB596" },
  { value: 6, emoji: "🤩", label: "Amazing", color: "#3C6E47" },
] as const;

// One-time import from the previous app, which used an even 0 to 10 scale: new = old / 2 + 1.
// Only morning and evening are imported; the old dailyScore is dropped (the score is computed at read time).
export const MOOD_IMPORT = {
  file: "private/mood-export.json",
  divisor: 2,
  offset: 1,
} as const;

// The heatmap's span.
export const MOOD_HISTORY_WEEKS = { desktop: 26, mobile: 13 } as const;
