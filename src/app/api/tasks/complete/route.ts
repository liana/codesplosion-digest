import { TaskComplete } from "../../../../contracts/requests.ts";
import { parseBody } from "../../../../lib/api.ts";
import { googleErrorResponse } from "../../../../lib/google/errors.ts";
import { getTasksClient } from "../../../../lib/google/index.ts";
import { setTaskDone } from "../../../../services/tasks.ts";

export const dynamic = "force-dynamic";

// Google Tasks writes 1 and 2 of 3: check a task off, or uncheck it.
export async function POST(req: Request) {
  const body = await parseBody(req, TaskComplete);
  if ("error" in body) return body.error;
  try {
    await setTaskDone(getTasksClient(), body.data.taskId, body.data.done);
    return Response.json({ ok: true });
  } catch (err) {
    const answer = googleErrorResponse(err);
    if (answer) return answer;
    throw err;
  }
}
