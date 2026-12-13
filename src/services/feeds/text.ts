// Feed HTML to plain text. Nothing from a feed is ever rendered as HTML; summaries and titles pass through here first.
import { parse } from "node-html-parser";

const DROP = "script,style,noscript,iframe,video,audio,svg,form,button";
// [^<>]* keeps a scan from restarting at every "<" inside one tag, so the match stays linear on input like "<a<a<a...".
const TAG = /<\/?[a-z][^<>]*>/i;
const ENTITY = /&(?:#x?[0-9a-f]+|[a-z]+);/i;
const BLOCK_END = /<\/(?:p|div|h[1-6]|li|ul|ol|tr|blockquote|figure|figcaption|section)>|<br\s*\/?>/gi;

function once(html: string): string {
  const root = parse(html.replace(BLOCK_END, "$& "));
  root.querySelectorAll(DROP).forEach((n) => n.remove());
  return root.text;
}

// Unwraps CDATA sections with indexOf so an unclosed marker repeated many times stays linear.
function unwrapCdata(s: string): string {
  let out = "";
  let at = 0;
  for (;;) {
    const open = s.indexOf("<![CDATA[", at);
    const close = open < 0 ? -1 : s.indexOf("]]>", open + 9);
    if (close < 0) return out + s.slice(at);
    out += s.slice(at, open) + s.slice(open + 9, close);
    at = close + 3;
  }
}

const asString = (raw: unknown): string | null => {
  if (typeof raw === "object" && raw !== null) raw = (raw as Record<string, unknown>)["#text"];
  return typeof raw === "string" ? raw : null;
};

// Characters kept before any text work, so one oversized field cannot stall the parser.
export const TITLE_MAX_CHARS = 1_000;
export const BODY_MAX_CHARS = 20_000;
export const clip = (raw: unknown, max: number): string => asString(raw)?.slice(0, max) ?? "";

// A title or category is text, not markup: tags are stripped once from the raw value and entities decode once, so
// "Using &lt;div&gt; in HTML" keeps its "<div>".
export function plainText(raw: unknown): string {
  const s = asString(raw);
  if (s === null) return "";
  const root = parse(unwrapCdata(s).replace(BLOCK_END, "$& "));
  root.querySelectorAll(DROP).forEach((n) => n.remove());
  return root.text.replace(/\s+/g, " ").trim();
}

// A body is HTML, and some feeds escape it twice, so another pass runs while tags or entities remain.
export function htmlToText(raw: unknown): string {
  const first = asString(raw);
  if (first === null) return "";
  let s = unwrapCdata(first);
  for (let pass = 0; pass < 3; pass++) {
    s = once(s);
    if (!TAG.test(s) && !ENTITY.test(s)) break;
  }
  return s.replace(/<\/?[a-z][^<>]*>/gi, " ").replace(/\s+/g, " ").trim();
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
