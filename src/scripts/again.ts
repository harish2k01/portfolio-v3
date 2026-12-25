/** Tries a download up to four times, so a short gap in the connection is not the end. */
export async function again<T>(get: () => Promise<T>): Promise<T> {
  for (const wait of [400, 1200, 3000])
    try {
      return await get();
    } catch {
      await new Promise((done) => setTimeout(done, wait));
    }
  return get();
}
/** A download that also counts an error page as a failure. */
export const fetchAgain = (url: string) =>
  again(async () => {
    // A connection that went quiet must not keep the page waiting for ever.
    const reply = await fetch(url, { signal: AbortSignal.timeout?.(90_000) });
    if (!reply.ok) throw new Error(`${reply.status} ${url}`);
    return reply;
  });
