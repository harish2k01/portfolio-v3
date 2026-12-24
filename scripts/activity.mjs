// Build-time facts about the public repositories shown on the site: when each
// last changed, and any new public repository tagged with the "portfolio" topic.
// Descriptions stay hand-written in src/data/projects.ts.
import { readFile, writeFile } from "node:fs/promises";
import { fileURLToPath, pathToFileURL } from "node:url";

const FILE = fileURLToPath(
  new URL("../src/data/activity.json", import.meta.url),
);
const OWNER = "harish2k01";

export function normalize(list) {
  if (!Array.isArray(list) || !list.length)
    throw new Error("GitHub returned no repositories");
  const repos = {};
  const tagged = [];
  for (const repo of list) {
    if (
      repo.private ||
      repo.fork ||
      !Number.isFinite(Date.parse(repo.pushed_at))
    )
      continue;
    if (repo.html_url !== `https://github.com/${OWNER}/${repo.name}`) continue;
    repos[repo.name] = { month: repo.pushed_at.slice(0, 7) };
    if ((repo.topics || []).includes("portfolio") && repo.description)
      tagged.push({
        name: repo.name,
        description: String(repo.description).slice(0, 240),
        repo: repo.html_url,
        tags: [repo.language].filter(Boolean),
      });
  }
  const sorted = Object.fromEntries(
    Object.entries(repos).sort(([a], [b]) => a.localeCompare(b)),
  );
  return { schema: 1, repos: sorted, tagged };
}

export async function refresh({
  offline = false,
  fetcher = fetch,
  file = FILE,
} = {}) {
  if (offline) return JSON.parse(await readFile(file, "utf8"));
  try {
    const response = await fetcher(
      `https://api.github.com/users/${OWNER}/repos?per_page=100&type=owner`,
      {
        headers: {
          Accept: "application/vnd.github+json",
          "User-Agent": "portfolio-build",
        },
        signal: AbortSignal.timeout(15_000),
      },
    );
    if (!response.ok) throw new Error(`GitHub answered ${response.status}`);
    const activity = normalize(await response.json());
    await writeFile(file, JSON.stringify(activity, null, 2) + "\n");
    return activity;
  } catch (error) {
    console.warn(
      `Repository activity unavailable; using the saved copy. ${error.message}`,
    );
    return JSON.parse(await readFile(file, "utf8"));
  }
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  const { repos, tagged } = await refresh({
    offline: process.env.BLOG_MODE === "snapshot",
  });
  console.log(
    `Repository activity: ${Object.keys(repos).length} repositories, ${tagged.length} tagged`,
  );
}
