// Errors from the Google layer. Every message is plain and safe to show: status codes and names only, never a token or a response body.
import { GOOGLE_SIGN_IN_COMMAND } from "../../config/google.ts";
import { GoogleSignInNeeded } from "../../contracts/tasks-client.ts";

export class GoogleError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "GoogleError";
  }
}

export const SIGN_IN_MESSAGE = `Google sign-in needed: run ${GOOGLE_SIGN_IN_COMMAND}`;

// The plain sentence for a failed Google call, or the fallback when the error is not one of ours.
export function googleMessage(err: unknown, fallback: string): string {
  if (err instanceof GoogleSignInNeeded) return SIGN_IN_MESSAGE;
  if (err instanceof GoogleError) return err.message;
  return fallback;
}

// A route's answer to a failed Google call: 401 when sign-in is needed, 502 for any other Google failure. Null for errors that aren't Google's.
export function googleErrorResponse(err: unknown): Response | null {
  if (err instanceof GoogleSignInNeeded) return Response.json({ error: SIGN_IN_MESSAGE }, { status: 401 });
  if (err instanceof GoogleError) return Response.json({ error: err.message }, { status: 502 });
  return null;
}
