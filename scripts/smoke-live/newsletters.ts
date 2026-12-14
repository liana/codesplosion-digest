// Slice 4b (wave 2 stub): one message per newsletter label from the real mail account. The 4b lane fills it in.
// Prints counts and whether fields could be read, never a subject or sender.
import type { Report } from "./report.ts";

export async function newslettersLive(_report: Report): Promise<void> {}
