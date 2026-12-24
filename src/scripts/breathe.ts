/** Lets the page breathe, also in a tab where frames are not drawn. */
export const breathe = () =>
  new Promise<void>((done) => {
    const timer = setTimeout(done, 60);
    requestAnimationFrame(() => {
      clearTimeout(timer);
      done();
    });
  });
