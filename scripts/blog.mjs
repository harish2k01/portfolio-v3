import { XMLParser } from "fast-xml-parser";
import { SyntaxValidator } from "fast-xml-validator";
import { createHash } from "node:crypto";
import {
  readFile,
  writeFile,
  appendFile,
  mkdir,
  readdir,
  rm,
  stat,
} from "node:fs/promises";
import path from "node:path";
import { coverFile } from "../src/lib/covers.mjs";
import { pathToFileURL } from "node:url";

export const FEED = "https://harish2k01.in/rss/";
export const INTERNAL_FEED = "http://ghost.ghost.svc.cluster.local:2368/rss/";
export const SNAPSHOT = "src/data/blog.json";
const LIMIT = 2 * 1024 * 1024;
const COVER_LIMIT = 12 * 1024 * 1024;

/** Only pictures Tech Bytes serves itself; anything else means no picture. */
function coverOf(value) {
  if (typeof value !== "string" || !URL.canParse(value)) return undefined;
  const url = new URL(value);
  url.search = url.hash = "";
  return url.origin === "https://harish2k01.in" &&
    !url.username &&
    !url.password &&
    url.pathname.startsWith("/content/images/")
    ? url.href
    : undefined;
}

export function normalizeArticles(items) {
  const seen = new Set();
  const articles = items
    .map((item) => {
      if (typeof item.title !== "string" || typeof item.url !== "string")
        throw new Error("Invalid article title or URL");
      const title = item.title
        .replace(/<[^>]*>/g, "")
        .replace(/\s+/g, " ")
        .trim();
      const url = new URL(item.url);
      if (
        url.origin !== "https://harish2k01.in" ||
        url.username ||
        url.password
      )
        throw new Error("Article URL must belong to Tech Bytes over HTTPS");
      url.hash = "";
      // Tracking query strings do not affect what the portfolio displays.
      url.search = "";
      const date = new Date(item.published ?? item.date);
      if (!title || title.length > 300 || !Number.isFinite(date.getTime()))
        throw new Error("Invalid article title or date");
      const cover = coverOf(item.cover);
      return {
        title,
        url: url.href,
        date: date.toISOString().slice(0, 10),
        published: date.toISOString(),
        ...(cover && { cover }),
      };
    })
    .sort(
      (a, b) =>
        b.published.localeCompare(a.published) || a.url.localeCompare(b.url),
    );
  const selected = articles
    .filter(({ url }) => {
      if (seen.has(url)) return false;
      seen.add(url);
      return true;
    })
    .slice(0, 3);
  if (selected.length !== 3)
    throw new Error("Expected at least three valid articles");
  return { schema: 1, articles: selected };
}

export function parseFeed(xml) {
  if (Buffer.byteLength(xml) > LIMIT || /<!\s*(DOCTYPE|ENTITY)/i.test(xml))
    throw new Error("Feed is oversized or contains unsupported declarations");
  if (SyntaxValidator.validate(xml) !== true)
    throw new Error("Malformed RSS XML");
  const parsed = new XMLParser({
    ignoreAttributes: false,
    attributeNamePrefix: "@",
    parseTagValue: false,
    trimValues: true,
  }).parse(xml);
  const items = parsed.rss?.channel?.item;
  if (!Array.isArray(items)) throw new Error("RSS feed has no article list");
  return normalizeArticles(
    items.map((item) => ({
      title: item.title,
      url: item.link,
      date: item.pubDate,
      cover: [item["media:content"]].flat()[0]?.["@url"],
    })),
  );
}

export function contentHash(snapshot) {
  const visible = normalizeArticles(snapshot.articles).articles.map(
    ({ title, url, date, cover }) => ({ title, url, date, cover }),
  );
  return createHash("sha256")
    .update(JSON.stringify({ schema: 1, articles: visible }))
    .digest("hex");
}

export async function fetchFeed(fetcher = fetch, feedUrl = FEED) {
  const endpoint = new URL(feedUrl);
  if (
    !["http:", "https:"].includes(endpoint.protocol) ||
    endpoint.username ||
    endpoint.password
  )
    throw new Error("RSS endpoint must be an HTTP(S) URL without credentials");
  const response = await request(
    fetcher,
    endpoint,
    "application/rss+xml, application/xml, text/xml",
  );
  if (!response.ok)
    throw new Error(
      `RSS request failed: ${response.status}${response.status === 403 ? ". This runner cannot access the feed. Use the trusted in-cluster RSS job; do not publish a stale fallback." : ""}`,
    );
  return parseFeed((await read(response, LIMIT)).toString("utf8"));
}

const request = (fetcher, endpoint, accept) =>
  fetcher(endpoint.href, {
    signal: AbortSignal.timeout(15_000),
    headers: {
      Accept: accept,
      "User-Agent": "HarishPortfolio/1.0",
      // Ghost enforces its HTTPS canonical URL. This trusted direct-origin
      // request supplies the same headers as the in-cluster TLS proxy.
      ...(endpoint.origin === new URL(INTERNAL_FEED).origin
        ? { Host: "harish2k01.in", "X-Forwarded-Proto": "https" }
        : {}),
    },
    redirect: "error",
  });
async function read(response, limit) {
  let size = 0;
  const chunks = [];
  for await (const chunk of response.body) {
    size += chunk.length;
    if (size > limit) throw new Error("Response exceeds size limit");
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

/**
 * Keeps one small copy of each article's cover beside the snapshot. An article
 * whose cover cannot be fetched is saved without one, so the next run retries.
 */
export async function refreshCovers(
  snapshot,
  { before, folder, fetcher = fetch, feedUrl = FEED },
) {
  await mkdir(folder, { recursive: true });
  const keep = new Set();
  await Promise.all(
    snapshot.articles.map(async (article) => {
      if (!article.cover) return;
      const name = coverFile(article.url);
      const file = path.join(folder, name);
      const known = before?.articles?.find((old) => old.url === article.url);
      const saved = await stat(file).catch(() => null);
      if (!saved || known?.cover !== article.cover) {
        try {
          const source = new URL(article.cover);
          const response = await request(
            fetcher,
            new URL(source.pathname, new URL(feedUrl).origin),
            "image/*",
          );
          if (!response.ok) throw new Error(`status ${response.status}`);
          const { default: sharp } = await import("sharp");
          const picture = await sharp(await read(response, COVER_LIMIT))
            .resize({ width: 960, height: 540, fit: "cover" })
            .webp({ quality: 80 })
            .toBuffer();
          await writeFile(file, picture);
        } catch (error) {
          console.warn(`No cover for "${article.title}": ${error.message}`);
          delete article.cover;
          return;
        }
      }
      keep.add(name);
    }),
  );
  for (const name of await readdir(folder))
    if (name.endsWith(".webp") && !keep.has(name))
      await rm(path.join(folder, name));
}

export async function refresh({
  strict = false,
  offline = false,
  file = SNAPSHOT,
  fetcher = fetch,
  feedUrl = FEED,
} = {}) {
  let snapshot;
  let fresh = false;
  const before = await readFile(file, "utf8")
    .then(JSON.parse)
    .catch(() => null);
  if (offline)
    snapshot = normalizeArticles(
      JSON.parse(await readFile(file, "utf8")).articles,
    );
  else {
    try {
      snapshot = await fetchFeed(fetcher, feedUrl);
      fresh = true;
    } catch (error) {
      if (strict) throw error;
      console.warn(
        `RSS unavailable; using checked-in article snapshot. ${error.message}`,
      );
      snapshot = normalizeArticles(
        JSON.parse(await readFile(file, "utf8")).articles,
      );
    }
  }
  if (fresh)
    await refreshCovers(snapshot, {
      before,
      folder: path.join(path.dirname(file), "covers"),
      fetcher,
      feedUrl,
    });
  await writeFile(file, JSON.stringify(snapshot, null, 2) + "\n");
  return { snapshot, hash: contentHash(snapshot) };
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const { hash } = await refresh({
    strict: process.argv.includes("--strict"),
    offline: process.env.BLOG_MODE === "snapshot",
    feedUrl: process.env.PORTFOLIO_RSS_URL || FEED,
  });
  console.log(`Latest three articles: ${hash}`);
  if (process.env.GITHUB_OUTPUT)
    await appendFile(process.env.GITHUB_OUTPUT, `hash=${hash}\n`);
}
