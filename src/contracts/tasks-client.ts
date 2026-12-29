// The seam between the Tasks and Shutdown services and Google Tasks. The slice 2 builder implements it over REST
// in src/lib/google/; tests replace it with a stub. These are the only Google Tasks calls the app makes:
// one read and exactly three writes (build plan, Data sources).
import type { DateKey } from "./shared.ts";

export type RawTask = {
  id: string;
  title: string;
  due: DateKey | null; // Google stores a due date only; null for a task with no date
  completedOn: DateKey | null; // the local day it was completed, or null while open
};

export interface TasksClient {
  // Unfinished tasks that are undated or due on or before `dueOnOrBefore`, plus tasks completed on `completedOn`.
  list(query: { dueOnOrBefore: DateKey; completedOn: DateKey }): Promise<RawTask[]>;
  // Write 1 of 3: mark one task complete.
  complete(taskId: string): Promise<void>;
  // Write 2 of 3: mark one completed task not done again (unchecking it).
  reopen(taskId: string): Promise<void>;
  // Write 3 of 3: move one task's due date. Only roll-forward calls it.
  setDue(taskId: string, due: DateKey): Promise<void>;
}

// Thrown by a Google client when its account's token is missing, revoked or lacks access. Services turn it into the section
// failure "Google sign-in needed: run npm run check:google -- --sign-in".
export class GoogleSignInNeeded extends Error {
  readonly account: "work" | "mail";
  constructor(account: "work" | "mail") {
    super(`Google ${account} account sign-in needed`);
    this.account = account;
    this.name = "GoogleSignInNeeded";
  }
}
