// Rebuilds the 3D machines: BLENDER=/path/to/blender node models/build.mjs [name…]
// Only needed after changing a file in this folder; the results are checked in.
import { spawn } from "node:child_process";
import { copyFile, mkdtemp, mkdir, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import sharp from "sharp";

const all = ["mini", "switch", "laptop", "pi", "phone", "stand", "pve"];
const names = process.argv.length > 2 ? process.argv.slice(2) : all;
const out = path.resolve("src/assets/models");
const work = await mkdtemp(path.join(tmpdir(), "models-"));
await mkdir(out, { recursive: true });

const build = (name) =>
  new Promise((done, fail) => {
    const run = spawn(
      process.env.BLENDER ?? "blender",
      ["-b", "--factory-startup", "-P", "models/make.py", "--", name],
      { env: { ...process.env, MODELS_OUT: work } },
    );
    let log = "";
    for (const stream of [run.stdout, run.stderr])
      stream.on("data", (part) => (log += part));
    run.on("error", fail);
    run.on("close", () => {
      const line = log.match(/DONE.*/)?.[0];
      if (line) done(line);
      else fail(new Error(`${name}: ${log.slice(-1500)}`));
    });
  });
try {
  // Two at a time, so the graphics card has room for each.
  const queue = [...names];
  await Promise.all(
    [0, 1].map(async () => {
      for (let name; (name = queue.shift()); ) {
        console.log(await build(name));
        const shade = path.join(out, `${name}.webp`);
        await sharp(path.join(work, `${name}.png`))
          .greyscale()
          .webp({ quality: 62 })
          .toFile(shade);
        // For phones and tablets, which are short of graphics memory.
        const { width } = await sharp(shade).metadata();
        await sharp(shade)
          .resize(width / 2)
          .webp({ quality: 70 })
          .toFile(path.join(out, `${name}.half.webp`));
        await copyFile(
          path.join(work, `${name}.glb`),
          path.join(out, `${name}.glb`),
        );
        const { size } = await stat(path.join(out, `${name}.webp`));
        console.log(`  shading ${Math.round(size / 1024)} KB`);
      }
    }),
  );
} finally {
  await rm(work, { recursive: true, force: true });
}
