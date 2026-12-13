// Feed HTML to plain text. Nothing from a feed is ever rendered as HTML; summaries and titles pass through here first.
import { parse } from "node-html-parser";

const DROP = "script,style,noscript,iframe,video,audio,svg,form,button";
const TAG = /<\/?[a-z][^>]*>/i;
const ENTITY = /&(?:#x?[0-9a-f]+|[a-z]+);/i;
const BLOCK_END = /<\/(?:p|div|h[1-6]|li|ul|ol|tr|blockquote|figure|figcaption|section)>|<br\s*\/?>/gi;

function once(html: string): string {
  const root = parse(html.replace(BLOCK_END, "$& "));
  root.querySelectorAll(DROP).forEach((n) => n.remove());
  return root.text;
}

// Some feeds escape their HTML twice, so another pass runs while tags or entities remain.
export function htmlToText(raw: unknown): string {
  if (typeof raw === "object" && raw !== null) raw = (raw as Record<string, unknown>)["#text"];
  if (typeof raw !== "string") return "";
  let s = raw.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1");
  for (let pass = 0; pass < 3; pass++) {
    s = once(s);
    if (!TAG.test(s) && !ENTITY.test(s)) break;
  }
  return s.replace(/<\/?[a-z][^>]*>/gi, " ").replace(/\s+/g, " ").trim();
}

const SUMMARY_MAX = 320;
const SUMMARY_MIN_SENTENCE = 140;

// WordPress feeds end a summary with "The post X appeared first on Y."
function dropBoilerplate(text: string): string {
  return text.replace(/\s*The post .{0,300}? appeared first on .{0,120}$/i, "").trim();
}

// At most SUMMARY_MAX characters, ending on a sentence when one fits, else on a word with an ellipsis.
export function summarize(raw: unknown): string {
  const text = dropBoilerplate(htmlToText(raw));
  if (text.length <= SUMMARY_MAX) return text;
  const head = text.slice(0, SUMMARY_MAX);
  const sentence = [...head.matchAll(/[.!?]["”’)]?(?=\s)/g)].map((m) => m.index! + m[0].length).filter((i) => i >= SUMMARY_MIN_SENTENCE).pop();
  if (sentence) return head.slice(0, sentence).trim();
  return `${head.slice(0, head.lastIndexOf(" ")).replace(/[\s,;:.-]+$/, "")}…`;
}
