// Takes the pictures that phones and tablets show instead of a 3D model, and
// packs them into src/assets/spin/. Run it after the rack has changed:
//   npm run dev     (in another terminal)
//   node scripts/shoot.mjs [day|night] [rack|zeus|...]
// It uses a local Chrome and its graphics card. Set CHROME_PATH or SITE if
// yours are somewhere else.
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const ALL = [
  "rack",
  "switch",
  "zeus",
  "athena",
  "hermes",
  "iris",
  "phone",
  "pve",
  "car",
];
const [theme, only] = process.argv.slice(2);
const site = process.env.SITE ?? "http://127.0.0.1:4321";
const out = fileURLToPath(new URL("../src/assets/spin/", import.meta.url));
const chrome = [
  process.env.CHROME_PATH,
  "C:/Program Files/Google/Chrome/Application/chrome.exe",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/usr/bin/google-chrome",
  "/usr/bin/chromium",
].find((file) => file && existsSync(file));
if (!chrome) throw new Error("Chrome not found. Set CHROME_PATH.");
const pause = (ms) => new Promise((done) => setTimeout(done, ms));

/** Which picture to load next: far apart first, the gaps later. */
export function spread(count) {
  const order = [];
  for (let step = count; order.length < count; step /= 2)
    for (let i = 0; i < count; i += Math.max(1, step)) {
      const at = Math.round(i) % count;
      if (!order.includes(at)) order.push(at);
    }
  return order;
}

async function studio(night, what) {
  const profile = await fs.mkdtemp(path.join(os.tmpdir(), "shoot-"));
  const browser = spawn(
    chrome,
    [
      "--headless=new",
      "--enable-gpu",
      "--ignore-gpu-blocklist",
      "--remote-debugging-port=0",
      `--user-data-dir=${profile}`,
      "about:blank",
    ],
    { stdio: "ignore" },
  );
  let port;
  for (let i = 0; i < 60 && !port; i++) {
    await pause(250);
    port = await fs
      .readFile(path.join(profile, "DevToolsActivePort"), "utf8")
      .then(
        (text) => text.split("\n")[0],
        () => null,
      );
  }
  const tabs = await (await fetch(`http://127.0.0.1:${port}/json`)).json();
  const socket = new WebSocket(
    tabs.find((tab) => tab.type === "page").webSocketDebuggerUrl,
  );
  await new Promise((done) => (socket.onopen = done));
  const waiting = new Map();
  let id = 0;
  socket.onmessage = ({ data }) => {
    const message = JSON.parse(data);
    waiting.get(message.id)?.(message.result);
    waiting.delete(message.id);
  };
  const send = (method, params = {}) =>
    new Promise((done) => {
      waiting.set(++id, done);
      socket.send(JSON.stringify({ id, method, params }));
    });
  const run = async (code) => {
    const { result, exceptionDetails } = await send("Runtime.evaluate", {
      expression: `(async () => { ${code} })()`,
      awaitPromise: true,
      returnByValue: true,
    });
    if (exceptionDetails)
      throw new Error(exceptionDetails.exception?.description ?? code);
    return result.value;
  };
  const close = async () => {
    await send("Browser.close");
    await new Promise((done) =>
      browser.exitCode === null ? browser.once("exit", done) : done(),
    );
    await fs
      .rm(profile, { recursive: true, force: true, maxRetries: 5 })
      .catch(() => {});
  };
  await send("Emulation.setDeviceMetricsOverride", {
    width: 700,
    height: 700,
    deviceScaleFactor: 2,
    mobile: false,
  });
  await send("Page.navigate", { url: `${site}/404` });
  await pause(2500);
  if (what === "car") {
    // The DeLorean is drawn small, but sharp enough for any phone.
    const size = await run(
      `if (${night}) document.documentElement.dataset.theme = "night";
       const canvas = document.createElement("canvas");
       canvas.style.cssText = "position:fixed;inset:0 auto auto 0;z-index:99;width:232px;height:136px";
       document.body.replaceChildren(canvas);
       const { cornerCar, START } = await import("/src/scripts/car/corner.ts");
       const car = await cornerCar(canvas, true);
       car.night(${night});
       window.studio = { car: (angle) => ({ src: car.still("image/png", START + angle).src, shot: { leds: [] } }) };
       return [canvas.width, canvas.height];`,
    );
    return { about: { lamps: [], names: [], grid: [0, 0], size }, run, close };
  }
  const about = await run(
    `window.studio = await (await import("/src/scripts/rack/shoot.ts")).openStudio(${night});
     const { lamps, names, grid, size } = studio; return { lamps, names, grid, size };`,
  );
  return { about, run, close };
}

async function shoot(what, night) {
  const { about, run, close } = await studio(night, what);
  const count = what === "rack" || what === "car" ? 72 : 48;
  const parts = [],
    shots = [];
  const keep = async ({ src, shot }) => {
    const taken = Buffer.from(src.split(",")[1], "base64");
    if (process.env.KEEP)
      await fs.writeFile(
        path.join(process.env.KEEP, `${what}-${night}-${parts.length}.png`),
        taken,
      );
    // The shadow is so faint that packing it any harder gives it an edge.
    const image = await sharp(taken)
      .webp({ quality: 76, alphaQuality: 100, effort: 6 })
      .toBuffer();
    parts.push(image);
    return shot;
  };
  const order = spread(count);
  for (const i of order) {
    const angle = (i / count) * Math.PI * 2;
    shots[i] = await keep(
      await run(
        what === "rack" || what === "car"
          ? `return studio.${what}(${angle})`
          : `return studio.machine("${what}", ${angle})`,
      ),
    );
  }
  // At rest the fans of the large machine turn: nine blades, so 40 degrees.
  const phases = what === "rack" ? 8 : 0;
  const box = { left: 0, top: 0, width: 0, height: 0 };
  if (phases) {
    const [w, h] = about.size,
      [x, y, r] = shots[0].places.pve;
    box.left = Math.round((x - r * 0.95) * w);
    box.top = Math.round(y * h - r * 0.42 * w);
    box.width = Math.round(r * 1.4 * w);
    box.height = Math.min(h - box.top, Math.round(r * 0.84 * w));
    for (let i = 0; i < phases; i++) {
      const { src } = await run(
        `return studio.rack(0, ${((i / phases) * 40 * Math.PI) / 180})`,
      );
      parts.push(
        await sharp(Buffer.from(src.split(",")[1], "base64"))
          .extract(box)
          .webp({ quality: 80, effort: 6 })
          .toBuffer(),
      );
    }
  }
  await close();
  if (what === "rack" || what === "car")
    await fs.writeFile(
      path.join(out, `${what}-${night ? "night" : "day"}.webp`),
      parts[0],
    );
  // One file: how long the description is, the description, the pictures.
  const head = Buffer.from(
    JSON.stringify({
      ...about,
      count,
      order,
      shots,
      phases,
      fans: phases ? [box.left, box.top, box.width, box.height] : undefined,
      sizes: parts.map((part) => part.length),
    }),
  );
  const size = Buffer.alloc(4);
  size.writeUInt32LE(head.length);
  const file = path.join(out, `${what}-${night ? "night" : "day"}.bin`);
  await fs.writeFile(file, Buffer.concat([size, head, ...parts]));
  console.log(
    path.basename(file),
    `${Math.round((await fs.stat(file)).size / 1024)} KB`,
    `(${Math.round(head.length / 1024)} KB of it text)`,
  );
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  await fs.mkdir(out, { recursive: true });
  const jobs = [];
  for (const night of [false, true])
    if (!theme || (theme === "night") === night)
      for (const what of only ? [only] : ALL) jobs.push([what, night]);
  // A few at a time: they share one graphics card.
  await Promise.all(
    Array.from({ length: 4 }, async () => {
      for (let job; (job = jobs.shift()); ) await shoot(...job);
    }),
  );
}
