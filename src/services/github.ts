// Slice 5 (wave 1 stub). GitHub commits, through the fine-grained read-only token. Pulse and Shutdown both read them.
import type { Commit } from "../lib/view-types.ts";
import { todaySections } from "../../test/fixtures/today.ts";

// The user's commits on the local day `date` ("YYYY-MM-DD"), newest first.
export async function getCommits(date: string): Promise<Commit[]> {
  return todaySections(date, new Date().toISOString()).pulse.data?.commits ?? [];
}

