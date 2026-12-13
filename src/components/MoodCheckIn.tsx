import { MOOD_SCALE } from "../config/mood.ts";
import type { MoodDay } from "../contracts/views.ts";

type Props = { day: MoodDay; onPick: (slot: "morning" | "evening", value: number | null) => void };

// Picking the selected emoji again clears the slot.
export function MoodCheckIn({ day, onPick }: Props) {
  return (
    <div className="slots">
      {(["morning", "evening"] as const).map((slot) => (
        <div className="slot" key={slot} data-slot={slot}>
          <p className="label">{slot === "morning" ? "Morning" : "Evening"}</p>
          <div className="emojis" role="group" aria-label={`${slot} mood`}>
            {MOOD_SCALE.map((s) => (
              <button
                key={s.value}
                type="button"
                className="emoji"
                aria-label={s.label}
                aria-pressed={day[slot] === s.value}
                title={s.label}
                onClick={() => onPick(slot, day[slot] === s.value ? null : s.value)}
              >
                {s.emoji}
              </button>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}
