import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile, readdir, stat } from "node:fs/promises";
import path from "node:path";

const root = path.resolve("dist");
async function walk(dir) {
  const entries = await readdir(dir, { withFileTypes: true });
  return (
    await Promise.all(
      entries.map((entry) =>
        entry.isDirectory()
          ? walk(path.join(dir, entry.name))
          : path.join(dir, entry.name),
      ),
    )
  ).flat();
}
const files = await walk(root);
const pages = await Promise.all(
  files
    .filter((file) => file.endsWith(".html"))
    .map(async (file) => ({ file, html: await readFile(file, "utf8") })),
);
const attrs = (html, name) =>
  [...html.matchAll(new RegExp(`\\s${name}="([^"]*)"`, "g"))].map(
    (match) => match[1],
  );

test("all generated pages have document metadata and one primary heading", async () => {
  assert.equal(
    pages.length,
    12,
    "home, rack, deploy, archive, seven project stories, and 404",
  );
  for (const { file, html } of pages) {
    assert.equal((html.match(/<h1(?:\s|>)/g) || []).length, 1, file);
    assert.match(html, /<html lang="en"/, file);
    assert.match(html, /<title>[^<]+<\/title>/, file);
    assert.match(html, /<meta name="description" content="[^"]+"/, file);
    assert.match(html, /<link rel="canonical" href="https?:\/\//, file);
    // Every page has its own preview, and the picture for it exists.
    const picture = html.match(
      /<meta property="og:image" content="https?:\/\/[^/"]+\/(og(?:\/[\w-]+)?\.png)"/,
    );
    assert.ok(picture, file);
    assert.ok((await stat(path.join(root, picture[1]))).size < 600_000, file);
    for (const name of ["og:title", "og:description", "og:url"])
      assert.match(
        html,
        new RegExp(`property="${name}" content="[^"]+"`),
        file,
      );
    for (const [, data] of html.matchAll(
      /<script type="application\/ld\+json">(.*?)<\/script>/gs,
    ))
      assert.ok(JSON.parse(data)["@graph"].length, file);
    assert.match(
      html,
      /<meta name="twitter:card" content="summary_large_image"/,
      file,
    );
    const ids = attrs(html, "id");
    assert.equal(new Set(ids).size, ids.length, `Duplicate IDs: ${file}`);
  }
});

test("internal routes, anchors and local assets resolve", async () => {
  for (const { file, html } of pages) {
    const route = path
      .relative(root, file)
      .replaceAll(path.sep, "/")
      .replace(/index\.html$/, "");
    const base = new URL(route, "https://portfolio.test/");
    for (const value of [...attrs(html, "href"), ...attrs(html, "src")]) {
      if (!value || /^(https?:|mailto:|data:)/.test(value)) continue;
      const url = new URL(value, base);
      const relative = decodeURIComponent(url.pathname).replace(/^\//, "");
      let target = path.join(root, relative);
      if (url.pathname.endsWith("/")) target = path.join(target, "index.html");
      assert.ok(
        (await stat(target).catch(() => null))?.isFile(),
        `Missing ${value} in ${file}`,
      );
      if (url.hash) {
        const content = await readFile(target, "utf8");
        assert.ok(
          attrs(content, "id").includes(decodeURIComponent(url.hash.slice(1))),
          `Missing anchor ${value} in ${file}`,
        );
      }
    }
  }
});

// Every local script a page can load, including lazy ones.
async function scriptsFor(html, lazy = true) {
  const queue = attrs(html, "src")
    .filter((src) => src.startsWith("/") && src.endsWith(".js"))
    .map((src) => path.join(root, src));
  for (const [, source] of html.matchAll(
    /<script\b[^>]*>([\s\S]*?)<\/script>/g,
  ))
    for (const [, name] of source.matchAll(/["'`]([\w./-]+\.js)["'`]/g))
      queue.push(path.join(root, name));
  const seen = new Map();
  while (queue.length) {
    const file = queue.pop();
    if (seen.has(file)) continue;
    const source = await readFile(file, "utf8");
    seen.set(file, source);
    const links = lazy
      ? /["'`](\.\/[\w.-]+\.js)["'`]/g
      : /(?:from|import)\s*["'`](\.\/[\w.-]+\.js)["'`]/g;
    for (const [, name] of source.matchAll(links))
      queue.push(path.join(path.dirname(file), name));
  }
  return seen;
}

test("the 3D engine is lazy, scripts stay in budget, and nothing internal is published", async () => {
  for (const { file, html } of pages) {
    const first = await scriptsFor(html, false);
    assert.ok(
      ![...first.values()].some((source) => source.includes("WebGLRenderer")),
      `3D engine blocks the page: ${file}`,
    );
    const firstBytes = [...first.values()].reduce(
      (total, source) => total + Buffer.byteLength(source),
      0,
    );
    assert.ok(firstBytes < 60_000, `${file}: ${firstBytes} bytes up front`);
    const local = await scriptsFor(html);
    const inline = [
      ...html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/g),
    ].reduce((total, match) => total + Buffer.byteLength(match[1]), 0);
    const bytes = [...local.values()].reduce(
      (total, source) => total + Buffer.byteLength(source),
      inline,
    );
    assert.ok(bytes < 1_000_000, `${file}: ${bytes} bytes of JavaScript`);
    assert.ok(
      !/svc\.cluster\.local/.test([html, ...local.values()].join(" ")),
      `Internal address published in ${file}`,
    );
    assert.ok(
      !html.includes("<astro-island"),
      "Unexpected client framework hydration",
    );
    const externalScripts = [
      ...html.matchAll(/<script\b[^>]*\bsrc="https?:[^>]*>/g),
    ].map((match) => match[0]);
    assert.equal(
      externalScripts.length,
      1,
      "Only the approved Umami tracker should be external",
    );
    const tracker = externalScripts[0];
    assert.equal(
      attrs(tracker, "src")[0],
      "https://umami.harish2k01.xyz/script.js",
    );
    assert.equal(
      attrs(tracker, "data-website-id")[0],
      "1067d905-ee20-4d25-9d65-87bf6631c797",
    );
    assert.equal(
      attrs(tracker, "data-domains")[0],
      "harish2k01.xyz,www.harish2k01.xyz",
      "Local previews must not send pageviews",
    );
    for (const [name, value] of [
      ["data-performance", "true"],
      ["data-errors", "true"],
      ["data-before-send", "umamiBeforeSend"],
    ])
      assert.equal(attrs(tracker, name)[0], value);
    const filter = html.indexOf("window.umamiBeforeSend =");
    assert.ok(
      filter > 0 && filter < html.indexOf(tracker),
      "The crawler filter must be defined before the tracker loads",
    );
    assert.match(tracker, /\sdefer(?:\s|>|=)/);
    assert.ok(
      html.indexOf(tracker) < html.indexOf("</head>"),
      "Tracker belongs in the shared document head",
    );
  }
});

test("all existing portfolio projects and career milestones remain discoverable", () => {
  const all = pages.map((page) => page.html).join(" ");
  for (const text of [
    "Tic Tac Toe",
    "Smart Switch",
    "Hospital Management System",
    "Portfolio Website - v1",
    "Portfolio Website - v2",
    "NielsenIQ",
    "Workhall",
    "Vuram",
    "Vikaasa",
    "01 Aug 2022",
    "2022",
  ]) {
    assert.ok(all.includes(text), `Missing source content: ${text}`);
  }
});

test("robots and sitemap use the same deployment origin", async () => {
  const robots = await readFile(path.join(root, "robots.txt"), "utf8");
  const sitemap = await readFile(path.join(root, "sitemap.xml"), "utf8");
  const origin = process.env.SITE_URL || "https://harish2k01.xyz";
  assert.ok(robots.includes(new URL("/sitemap.xml", origin).href));
  assert.equal((sitemap.match(/<loc>/g) || []).length, 11);
  assert.ok(!sitemap.includes("/404"));
});

test("the contact form waits for its mail sender, and the address never does", () => {
  const home = pages.find(({ file }) => file === path.join(root, "index.html"));
  assert.match(home.html, /<form[^>]*\sdata-contact[^>]*\shidden/);
  assert.match(home.html, /href="mailto:[^"]+@[^"]+"/);
});

test("redirects stay on the address the visitor used", async () => {
  const config = await readFile(new URL("../nginx.conf", import.meta.url));
  assert.match(String(config), /^\s*absolute_redirect off;$/m);
});
