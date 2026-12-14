// Reads a response body as text from a stream, abandoning it once it passes `maxBytes`. An answer that declares or streams
// more than the cap throws, so an outside server can't make the app hold an unbounded body in memory.
export async function readCapped(res: Response, maxBytes: number): Promise<string> {
  const tooBig = () => new Error(`The response is larger than ${maxBytes} bytes.`);
  if (Number(res.headers.get("content-length")) > maxBytes) throw tooBig();
  if (!res.body) return "";
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let bytes = 0;
  let out = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return out + decoder.decode();
    bytes += value.byteLength;
    if (bytes > maxBytes) {
      await reader.cancel().catch(() => undefined);
      throw tooBig();
    }
    out += decoder.decode(value, { stream: true });
  }
}
