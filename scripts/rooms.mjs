// Works out ahead of time what phones and tablets would find hard to do: what
// the rack and the DeLorean reflect, and the soft shadow of the rack on the
// floor. Run it after the surroundings or the cabinet have changed:
//   npm run dev     (in another terminal)
//   node scripts/rooms.mjs
// It uses a local Chrome and its graphics card. Set CHROME_PATH or SITE if
// yours are somewhere else.
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import sharp from "sharp";

const site = process.env.SITE ?? "http://127.0.0.1:4321";
const out = fileURLToPath(new URL("../src/assets/models/", import.meta.url));
const chrome = [
  process.env.CHROME_PATH,
  "C:/Program Files/Google/Chrome/Application/chrome.exe",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/usr/bin/google-chrome",
  "/usr/bin/chromium",
].find((file) => file && existsSync(file));
if (!chrome) throw new Error("Chrome not found. Set CHROME_PATH.");
const pause = (ms) => new Promise((done) => setTimeout(done, ms));

const profile = await fs.mkdtemp(path.join(os.tmpdir(), "rooms-"));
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
/** Runs one function of rooms.bake.ts in the page, and returns its bytes. */
async function bake(call) {
  const { result, exceptionDetails } = await send("Runtime.evaluate", {
    expression: `import("/src/scripts/rooms.bake.ts").then((m) => m.${call})`,
    awaitPromise: true,
    returnByValue: true,
  });
  if (exceptionDetails)
    throw new Error(exceptionDetails.exception?.description ?? call);
  return Buffer.from(result.value, "base64");
}

try {
  await send("Page.navigate", { url: `${site}/404` });
  await pause(2500);
  for (const name of ["rack", "car-day", "car-night"]) {
    const room = await bake(`bakeRoom("${name}")`);
    await fs.writeFile(path.join(out, `${name}.room`), room);
    console.log(`${name}.room`, room.length);
  }
  const grey = await bake("bakeFloor()");
  const side = Math.sqrt(grey.length);
  const { size } = await sharp(grey, {
    raw: { width: side, height: side, channels: 1 },
  })
    .resize(192, 192)
    .webp({ quality: 92 })
    .toFile(path.join(out, "rack.floor.webp"));
  console.log("rack.floor.webp", size);
} finally {
  await send("Browser.close");
  await new Promise((done) =>
    browser.exitCode === null ? browser.once("exit", done) : done(),
  );
  await fs
    .rm(profile, { recursive: true, force: true, maxRetries: 5 })
    .catch(() => {});
}
