// "Chosen last night" is true only when the priority was accepted on a local day before the day it is for.
import { dayKey } from "./dates.ts";

export function chosenBeforeDay(acceptedAt: string | null, forDate: string): boolean {
  return acceptedAt !== null && dayKey(new Date(acceptedAt)) < forDate;
}
