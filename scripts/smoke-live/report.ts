// What every live smoke module receives from the runner in scripts/smoke-live.ts.
export type LiveStatus = "passed" | "skipped" | "FAILED";
export type Report = (name: string, status: LiveStatus, detail: string) => void;
