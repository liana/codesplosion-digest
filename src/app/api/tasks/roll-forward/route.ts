import { RollForward } from "../../../../contracts/requests.ts";
import { parseBody } from "../../../../lib/api.ts";
import { db } from "../../../../lib/db.ts";
import { googleErrorResponse } from "../../../../lib/google/errors.ts";
import { getTasksClient } from "../../../../lib/google/index.ts";
import { futureDateResponse } from "../../../../lib/request-date.ts";
import { rollForward } from "../../../../services/tasks.ts";

export const dynamic = "force-dynamic";

// Google Tasks write 2 of 2.
export async function POST(req: Request) {
  const body = await parseBody(req, RollForward);
  if ("error" in body) return body.error;
  try {
    return Response.json(await rollForward(db, getTasksClient(), body.data.date, new Date()));
  } catch (err) {
    const answer = futureDateResponse(err) ?? googleErrorResponse(err);
    if (answer) return answer;
    throw err;
  }
}
