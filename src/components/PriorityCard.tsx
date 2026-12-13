// Slice 2 owns this card: the priority chosen last night, editable.
import type { PriorityView } from "../lib/view-types.ts";
import type { SectionStatus } from "../contracts/views.ts";
import { ACCOUNT_TITLE } from "./Status.tsx";

export function PriorityCard({ priority }: { priority: { data: PriorityView; status: SectionStatus } }) {
  return (
    <div className="card">
      <p className="label">Top priority · chosen last night</p>
      <p className="prio">{priority.data.text ?? "No priority chosen yet."}</p>
      <button type="button" className="linkish" disabled title={ACCOUNT_TITLE}>Edit</button>
    </div>
  );
}
