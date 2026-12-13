// Feed dates. The shared parseFeedDate reads what the JS engine reads; named zones it rejects fall back here.
import { parseFeedDate } from "../parse.ts";

// Zone names JS does not read. Ambiguous ones (IST, CST in Asia) are left out on purpose.
const ZONES: Record<string, string> = {
  CET: "+0100", CEST: "+0200", BST: "+0100", WET: "+0000", WEST: "+0100", EET: "+0200", EEST: "+0300", MSK: "+0300",
  AKST: "-0900", AKDT: "-0800", HST: "-1000", AST: "-0400", ADT: "-0300", NST: "-0330", NDT: "-0230",
  JST: "+0900", KST: "+0900", HKT: "+0800", SGT: "+0800", AEST: "+1000", AEDT: "+1100", ACST: "+0930", AWST: "+0800", NZST: "+1200", NZDT: "+1300",
};

export function parseItemDate(raw: string): Date | null {
  const direct = parseFeedDate(raw);
  if (direct) return direct;
  const m = /^(.*\S)\s+([A-Za-z]{2,5})$/.exec(raw.trim());
  const offset = m ? ZONES[m[2].toUpperCase()] : undefined;
  return m && offset ? parseFeedDate(`${m[1]} ${offset}`) : null;
}
