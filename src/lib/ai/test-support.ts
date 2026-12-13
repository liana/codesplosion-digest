// Helpers for the gateway tests and the offline eval: a scripted AiClient that never touches the network.
import type { AiClient, AiRequest, AiResponse } from "./gateway.ts";

export type Scripted = Partial<AiResponse> | Error;

export function scriptedClient(...replies: Scripted[]): AiClient & { requests: AiRequest[] } {
  const requests: AiRequest[] = [];
  return {
    requests,
    async send(request) {
      requests.push(request);
      const reply = replies[Math.min(requests.length - 1, replies.length - 1)];
      if (reply instanceof Error) throw reply;
      return { stopReason: "end_turn", text: null, inputTokens: 1_000, outputTokens: 200, ...reply };
    },
  };
}

export const json = (value: unknown) => JSON.stringify(value);
