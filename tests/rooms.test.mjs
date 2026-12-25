import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import sharp from "sharp";

const folder = new URL("../src/assets/models/", import.meta.url);

for (const [name, first] of [
  ["rack", 64],
  ["car-day", 128],
  ["car-night", 128],
])
  test(`${name}.room holds every step, and light in all of them`, async () => {
    const file = await readFile(new URL(`${name}.room`, folder));
    const texels = new Uint32Array(
      file.buffer.slice(file.byteOffset, file.byteOffset + file.length),
    );
    let at = 0;
    for (let side = first; side >= 8; side /= 2)
      for (let face = 0; face < 6; face++) {
        const all = texels.subarray(at, (at += side * side));
        assert.ok(
          all.some((texel) => texel & 0x7ffffff),
          `face ${face} at ${side} is black`,
        );
      }
    assert.equal(at, texels.length);
  });

test("the shadow on the floor has no edge", async () => {
  const { data, info } = await sharp(
    await readFile(new URL("rack.floor.webp", folder)),
  )
    .greyscale()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const middle = ((info.height >> 1) * info.width + (info.width >> 1)) | 0;
  assert.ok(data[middle] > 60);
  for (const i of [0, info.width - 1, data.length - 1]) assert.ok(data[i] < 40);
});
