// Helpers for the gateway tests: a scripted AiClient that never touches the network. Lives under test/ so no production module can pick it up.
import type { AiClient, AiRequest, AiResponse } from "../src/lib/ai/gateway.ts";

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
