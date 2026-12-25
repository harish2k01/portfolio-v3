/** Lets the page breathe, also in a tab where frames are not drawn. */
export const breathe = () =>
  new Promise<void>((done) => {
    const timer = setTimeout(done, 60);
    requestAnimationFrame(() => {
      clearTimeout(timer);
      done();
    });
  });

/** For long work in small steps: lets the page breathe once enough was done. */
export function steps(milliseconds = 6) {
  let since = performance.now();
  return async () => {
    if (performance.now() - since < milliseconds) return;
    await breathe();
    since = performance.now();
  };
}
