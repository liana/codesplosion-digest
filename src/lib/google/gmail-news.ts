// Slice 4b (wave 2 stub). The newsletter pages' Gmail read on the shared core: messages under one newsletter label.
import type { GmailNewsClient } from "../../contracts/gmail-client.ts";
import { NotBuilt } from "../not-built.ts";
import type { GmailCore } from "./gmail.ts";

export function createGmailNewsClient(_core: GmailCore): GmailNewsClient {
  return {
    async listLabel() {
      throw new NotBuilt("Gmail newsletter read");
    },
  };
}
