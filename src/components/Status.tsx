import type { SectionStatus } from "../contracts/views.ts";
import { clockText } from "../lib/dates.ts";

// A section's refresh time, and each failed source in a plain message.
export function Status({ status, label }: { status: SectionStatus; label?: string }) {
  return (
    <>
      <p className="status">
        {label ? `${label} · ` : ""}
        {status.refreshedAt ? `refreshed ${clockText(new Date(status.refreshedAt))}` : "not refreshed yet"}
      </p>
      {status.failures.map((f) => <p className="status problem-line" key={f.source}>{f.message}</p>)}
    </>
  );
}

export const ACCOUNT_TITLE = "Arrives with Google sign-in";
