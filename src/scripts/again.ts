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
/**
 * Gives up on something that takes too long while the reader is here. It counts
 * in ticks, so time in which the page itself was busy hardly counts.
 */
export function within<T>(seconds: number, work: Promise<T>) {
  let left = seconds * 4;
  return new Promise<T>((done, fail) => {
    const clock = setInterval(() => {
      if (globalThis.document?.hidden || --left > 0) return;
      clearInterval(clock);
      fail(new Error("It took too long"));
    }, 250);
    work.then(done, fail).finally(() => clearInterval(clock));
  });
}
/** The fonts for what is painted on the models. Another one will do. */
export const fontsReady = (...fonts: string[]) =>
  within(
    3,
    Promise.all(fonts.map(async (font) => document.fonts.load(font))),
  ).catch(() => {});
/**
 * Waits until the browser has built the programs asked for so far. Some
 * browsers never say so. Then drawing simply starts, which waits by itself.
 */
export async function programsReady(
  renderer: { info: { programs: unknown } },
  seconds = 5,
) {
  type Program = { isReady(): boolean };
  for (let ticks = seconds * 50; ticks > 0; ticks--) {
    const programs = (renderer.info.programs ?? []) as Program[];
    if (programs.every((program) => program.isReady())) return;
    await new Promise((done) => setTimeout(done, 20));
  }
}
