// The one Tasks client the app uses, built on the work account's token. Created on first use.
import type { TasksClient } from "../../contracts/tasks-client.ts";
import { createTasksClient } from "./tasks-rest.ts";
import { createTokenProvider } from "./token.ts";

let client: TasksClient | undefined;

export function getTasksClient(): TasksClient {
  client ??= createTasksClient({ token: createTokenProvider("work") });
  return client;
}
