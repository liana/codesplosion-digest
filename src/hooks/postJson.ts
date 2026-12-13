"use client";
// One POST to an app route. Answers the parsed body, or a plain message when the app refused or didn't answer.
export type PostResult<T> = { ok: true; data: T } | { ok: false; message: string };

export async function postJson<T = unknown>(url: string, body: unknown): Promise<PostResult<T>> {
  try {
    const res = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    const data = (await res.json().catch(() => ({}))) as T & { error?: string };
    if (!res.ok) return { ok: false, message: typeof data.error === "string" ? data.error : `The app answered ${res.status}.` };
    return { ok: true, data };
  } catch {
    return { ok: false, message: "The app didn't answer. Try again." };
  }
}
