import { NextResponse } from "next/server";
import { TaskComplete } from "../../../../contracts/requests.ts";
import { parseBody } from "../../../../lib/api.ts";
import { googleErrorResponse } from "../../../../lib/google/errors.ts";
import { getTasksClient } from "../../../../lib/google/index.ts";
import { completeTask } from "../../../../services/tasks.ts";

export const dynamic = "force-dynamic";

// Google Tasks write 1 of 2.
export async function POST(req: Request) {
  const body = await parseBody(req, TaskComplete);
  if ("error" in body) return body.error;
  try {
    await completeTask(getTasksClient(), body.data.taskId);
    return NextResponse.json({ ok: true });
  } catch (err) {
    const answer = googleErrorResponse(err);
    if (answer) return answer;
    throw err;
  }
}
