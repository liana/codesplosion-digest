// Slice 3b (wave 2 stub). The dossier's Gmail reads on the shared core: threads with the attendees, and a thread's text.
import type { GmailThreadsClient } from "../../contracts/gmail-client.ts";
import { NotBuilt } from "../not-built.ts";
import type { GmailCore } from "./gmail.ts";

export function createGmailThreadsClient(_core: GmailCore): GmailThreadsClient {
  return {
    async searchThreads() {
      throw new NotBuilt("Gmail thread search");
    },
    async readThreadText() {
      throw new NotBuilt("Gmail thread text");
    },
  };
}
