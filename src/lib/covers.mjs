/** An article's cover file, named after the article's own address. */
export const coverFile = (/** @type {string} */ url) =>
  `${new URL(url).pathname.replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, "")}.webp`;
