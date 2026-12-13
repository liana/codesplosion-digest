// Roll-forward from the browser. Whatever happens, both the task list and the Shutdown card are read again, because a
// failure partway leaves some tasks moved and some not. Rolled-forward time is only ever recorded by the server after a full run.
import type { PostResult } from "./postJson.ts";

export const ROLL_FORWARD_FAILED = "Some tasks didn't move. Try again.";

export async function runRollForward(
  post: () => Promise<PostResult<unknown>>,
  refreshAll: () => Promise<void>,
): Promise<{ ok: boolean; error: string | null }> {
  const res = await post();
  await refreshAll();
  return res.ok ? { ok: true, error: null } : { ok: false, error: ROLL_FORWARD_FAILED };
}
