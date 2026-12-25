// Renders the link preview pictures (public/og.png and public/og/) from
// scripts/assets/og.html with a local headless Chrome. Run it after a build,
// when a title, the rack picture or a project diagram has changed.
// Set CHROME_PATH if Chrome is not in a standard location.
import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import sharp from "sharp";

const WIDTH = 1200;
const HEIGHT = 630;
const root = fileURLToPath(new URL("..", import.meta.url));

const candidates = [
  process.env.CHROME_PATH,
  "C:/Program Files/Google/Chrome/Application/chrome.exe",
  "C:/Program Files (x86)/Google/Chrome/Application/chrome.exe",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/usr/bin/google-chrome",
  "/usr/bin/chromium",
  "/usr/bin/chromium-browser",
].filter(Boolean);
const chrome = candidates.find((candidate) => existsSync(candidate));
if (!chrome) throw new Error("Chrome not found. Set CHROME_PATH.");

const read = (file) => fs.readFile(path.join(root, file), "utf8");
// The project diagrams come from the built pages, their styles from the source.
const diagram = async (slug) => {
  const html = await read(`dist/projects/${slug}/index.html`);
  return `<div class="art">${html.match(/<svg[^>]*class="diagram"[\s\S]*?<\/svg>/)[0]}</div>`;
};
const styles =
  (await read("src/styles/global.css")).match(/:root \{[^}]*\}/)[0] +
  (await read("src/components/Diagram.astro"))
    .match(/<style>([\s\S]*?)<\/style>/)[1]
    .replace(/:global\([\s\S]*$/, "");
const picture = (file) => `<img src="../../src/assets/${file}" alt="" />`;
const page = (title, line, art) => ({
  kind: "page",
  body: `${art}<h1>${title}</h1><p><b>${line}</b><br />Harish Thangadurai</p>`,
});
const cards = {
  "og.png": {
    kind: "",
    body: `${picture("rack.webp")}<h1>Harish Thangadurai</h1><p><b>I make systems make sense.</b><br />Site Reliability Engineer</p>`,
  },
  "og/rack.png": page(
    "Olympus, my homelab",
    "Live and in 3D",
    picture("rack-open.webp"),
  ),
  "og/deploy.png": page(
    "How I update Olympus",
    "GitOps, animated step by step",
    await diagram("homelab-ops"),
  ),
  "og/projects.png": page(
    "Projects",
    "Infrastructure, GitOps and observability",
    await diagram("grafana-dashboards"),
  ),
  "og/homelab-ops.png": page(
    "Homelab Ops",
    "My Kubernetes cluster, run from Git",
    await diagram("homelab-ops"),
  ),
  "og/helm-charts.png": page(
    "Helm Charts",
    "Charts I publish and use myself",
    await diagram("helm-charts"),
  ),
  "og/k8s-debug-pod.png": page(
    "K8s Debug Pod",
    "Find out why an app is failing",
    await diagram("k8s-debug-pod"),
  ),
  "og/grafana-dashboards.png": page(
    "Grafana Dashboards",
    "Reviewed in Git, shown in Grafana",
    await diagram("grafana-dashboards"),
  ),
  "og/iris.png": page("Iris", "Does anything need me?", await diagram("iris")),
  "og/railwatch.png": page(
    "RailWatch",
    "Never miss a booking day",
    await diagram("railwatch"),
  ),
  "og/railwatch-app.png": page(
    "RailWatch for Android",
    "Private, offline trip planning",
    await diagram("railwatch-app"),
  ),
};

const template = await read("scripts/assets/og.html");
const dir = await fs.mkdtemp(path.join(os.tmpdir(), "og-"));
const shot = path.join(dir, "og.png");
// Next to the template, so its links to fonts and pictures work.
const draft = path.join(root, "scripts/assets/.og-draft.html");
await fs.mkdir(path.join(root, "public/og"), { recursive: true });
try {
  for (const [name, { kind, body }] of Object.entries(cards)) {
    await fs.writeFile(
      draft,
      template
        .replace("<!--kind-->", kind)
        .replace("/*styles*/", () => (kind ? styles : ""))
        .replace("<!--card-->", () => body),
    );
    execFileSync(chrome, [
      "--headless=new",
      "--disable-gpu",
      "--hide-scrollbars",
      "--allow-file-access-from-files",
      "--force-device-scale-factor=1",
      `--user-data-dir=${path.join(dir, "profile")}`,
      `--window-size=${WIDTH},${HEIGHT}`,
      "--virtual-time-budget=3000",
      `--screenshot=${shot}`,
      pathToFileURL(draft).href,
    ]);
    const image = sharp(shot);
    const { width, height } = await image.metadata();
    if (width !== WIDTH || height !== HEIGHT)
      throw new Error(`Expected ${WIDTH}x${HEIGHT}, got ${width}x${height}`);
    await image
      .png({ compressionLevel: 9, palette: true })
      .toFile(path.join(root, "public", name));
    console.log(`Wrote public/${name}`);
  }
  await sharp(path.join(root, "public/favicon.svg"), { density: 288 })
    .resize(180, 180)
    .flatten({ background: "#17181a" })
    .png()
    .toFile(path.join(root, "public/apple-touch-icon.png"));
  console.log("Wrote public/apple-touch-icon.png");
} finally {
  await fs.rm(draft, { force: true });
  await fs.rm(dir, { recursive: true, force: true });
}
