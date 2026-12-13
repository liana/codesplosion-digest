// Read limits for a meeting's dossier and its brief input.
export const DOSSIER = {
  threads: 5, // the last 5 email threads per meeting, also the brief's email input
  threadWindowsDays: [30, 90, 365], // widen only when the narrower window finds nothing (decided Dec 11)
} as const;
