// The read-only core every Gmail read goes through (slices 3b and 4b build their clients on it). It enforces the hard rule that
// the app reads only the labels in GMAIL_LABELS (the client label and its sub-labels, and the three newsletter labels):
// - GET only, Gmail's host only, and a fixed set of paths.
// - A list call names exactly one label, and that label must be allowed. Gmail ANDs labelIds with any `q`, so a search never widens it.
// - A single message or thread is returned only when it carries an allowed label.
import { GMAIL_LABELS, GMAIL_WEB, GOOGLE_API } from "../../config/google.ts";
import { GoogleSignInNeeded } from "../../contracts/tasks-client.ts";
import { politeFetch } from "../fetch.ts";
import { GoogleError } from "./errors.ts";
import type { FetchFn, TokenProvider } from "./token.ts";

const BASE = new URL(GOOGLE_API.gmail); // https://gmail.googleapis.com/gmail/v1/users/me
const ID = "[A-Za-z0-9_-]+";
const LIST_PATHS = [/^\/messages$/, /^\/threads$/];
const ITEM_PATHS = [new RegExp(`^/messages/${ID}$`), new RegExp(`^/threads/${ID}$`)];
const META_PATHS = [/^\/profile$/, /^\/labels$/];

export type Query = Record<string, string | readonly string[]>;
type Label = { id: string; name: string };
type WithLabels = { labelIds?: string[]; messages?: { labelIds?: string[] }[] };

// The label names the app may read, from the full label list: every GMAIL_LABELS value plus every sub-label of the client label.
export function allowedLabelNames(all: readonly string[]): Set<string> {
  const names = new Set<string>(Object.values(GMAIL_LABELS));
  for (const n of all) if (n.startsWith(`${GMAIL_LABELS.client}/`)) names.add(n);
  return new Set(all.filter((n) => names.has(n)));
}

export function kindOf(pathname: string): "list" | "item" | "meta" | null {
  if (!pathname.startsWith(`${BASE.pathname}/`)) return null;
  const path = pathname.slice(BASE.pathname.length);
  if (LIST_PATHS.some((p) => p.test(path))) return "list";
  if (ITEM_PATHS.some((p) => p.test(path))) return "item";
  if (META_PATHS.some((p) => p.test(path))) return "meta";
  return null;
}

export interface GmailCore {
  // GET of an allowed path. A list query must carry exactly one allowed `labelIds`; an item must carry an allowed label.
  get<T>(path: string, query?: Query): Promise<T>;
  // Label IDs for names in GMAIL_LABELS. With `withSublabels`, each name's sub-labels come too (used for the client label).
  labelIds(names: readonly string[], opts?: { withSublabels?: boolean }): Promise<string[]>;
  // A link that opens a message or thread in Gmail, in the mail account.
  webUrl(id: string): Promise<string>;
}

export function createGmailCore(deps: { token: TokenProvider; doFetch?: FetchFn }): GmailCore {
  const { token, doFetch = politeFetch } = deps;

  async function request<T>(path: string, query: Query = {}): Promise<T> {
    const url = new URL(`${BASE.href}${path}`);
    if (url.origin !== BASE.origin || kindOf(url.pathname) === null) throw new GoogleError(`Refusing Gmail call GET ${url.pathname}.`);
    for (const [k, v] of Object.entries(query)) for (const one of typeof v === "string" ? [v] : v) url.searchParams.append(k, one);
    for (let attempt = 0; ; attempt++) {
      let res: Response;
      let accessToken = "";
      try {
        accessToken = await token.get();
        res = await doFetch(url.href, { method: "GET", headers: { authorization: `Bearer ${accessToken}` } });
      } catch (err) {
        if (err instanceof GoogleError || err instanceof GoogleSignInNeeded) throw err;
        throw new GoogleError("Couldn't reach Gmail. Check the connection.");
      }
      if (res.status === 401 && attempt === 0) {
        token.invalidate(accessToken);
        continue;
      }
      if (res.status === 401) throw new GoogleSignInNeeded("mail");
      if (!res.ok) throw new GoogleError(`Gmail answered ${res.status}.`);
      return (await res.json().catch(() => ({}))) as T;
    }
  }

  let labels: Promise<Label[]> | undefined;
  const allowedLabels = () => {
    labels ??= request<{ labels?: Label[] }>("/labels").then(
      (r) => {
        const all = r.labels ?? [];
        const ok = allowedLabelNames(all.map((l) => l.name));
        return all.filter((l) => ok.has(l.name));
      },
      (err) => {
        labels = undefined;
        throw err;
      },
    );
    return labels;
  };

  let email: Promise<string> | undefined;
  const profileEmail = () => {
    email ??= request<{ emailAddress?: string }>("/profile").then(
      (r) => {
        if (!r.emailAddress) throw new GoogleError("Gmail's profile has no address.");
        return r.emailAddress;
      },
      (err) => {
        email = undefined;
        throw err;
      },
    );
    return email;
  };

  return {
    async get<T>(path: string, query: Query = {}): Promise<T> {
      const kind = kindOf(`${BASE.pathname}${path.split("?")[0]}`);
      if (kind === null || path.includes("?")) throw new GoogleError(`Refusing Gmail call GET ${path}.`);
      const allowed = new Set((await allowedLabels()).map((l) => l.id));
      if (kind === "list") {
        const ids = query.labelIds;
        const one = typeof ids === "string" ? ids : ids?.length === 1 ? ids[0] : undefined;
        if (!one || !allowed.has(one)) throw new GoogleError("Refusing a Gmail list outside the app's labels.");
      }
      const body = await request<T & WithLabels>(path, query);
      if (kind === "item") {
        const carried = [...(body.labelIds ?? []), ...(body.messages ?? []).flatMap((m) => m.labelIds ?? [])];
        if (!carried.some((id) => allowed.has(id))) throw new GoogleError("Refusing a Gmail item outside the app's labels.");
      }
      return body;
    },

    async labelIds(names, opts = {}) {
      const known = new Set<string>(Object.values(GMAIL_LABELS));
      for (const n of names) if (!known.has(n)) throw new GoogleError(`"${n}" is not one of the app's Gmail labels.`);
      const all = await allowedLabels();
      const wanted = (l: Label) => names.some((n) => l.name === n || (opts.withSublabels && l.name.startsWith(`${n}/`)));
      return all.filter(wanted).map((l) => l.id);
    },

    async webUrl(id) {
      if (!new RegExp(`^${ID}$`).test(id)) throw new GoogleError("Not a Gmail ID.");
      return `${GMAIL_WEB}?authuser=${encodeURIComponent(await profileEmail())}#all/${id}`;
    },
  };
}
