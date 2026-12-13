// The consultant's workday. Business days skip weekends only (no holiday calendar).
export const WORK_HOURS = {
  start: "08:30",
  end: "16:30",
  days: [1, 2, 3, 4, 5], // Monday to Friday, as Date.getDay() numbers
} as const;
