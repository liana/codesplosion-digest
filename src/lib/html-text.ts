// Untrusted HTML to plain text. Nothing from a feed, an email or a web page is ever rendered as HTML; it passes through here first.
import { parse } from "node-html-parser";

export const DROP = "script,style,noscript,iframe,video,audio,svg,form,button";
// [^<>]* keeps a scan from restarting at every "<" inside one tag, so the match stays linear on input like "<a<a<a...".
const TAG = /<\/?[a-z][^<>]*>/i;
const ENTITY = /&(?:#x?[0-9a-f]+|[a-z]+);/i;
export const BLOCK_END = /<\/(?:p|div|h[1-6]|li|ul|ol|tr|blockquote|figure|figcaption|section)>|<br\s*\/?>/gi;

function once(html: string): string {
  const root = parse(html.replace(BLOCK_END, "$& "));
  root.querySelectorAll(DROP).forEach((n) => n.remove());
  return root.text;
}

// Unwraps CDATA sections with indexOf so an unclosed marker repeated many times stays linear.
export function unwrapCdata(s: string): string {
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

export const asString = (raw: unknown): string | null => {
  if (typeof raw === "object" && raw !== null) raw = (raw as Record<string, unknown>)["#text"];
  return typeof raw === "string" ? raw : null;
};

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
