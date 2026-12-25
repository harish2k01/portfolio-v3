import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { test } from "node:test";

const folder = new URL("../src/assets/spin/", import.meta.url);
const packs = (await readdir(folder)).filter((name) => name.endsWith(".bin"));

async function unpack(name) {
  const file = await readFile(new URL(name, folder)),
    length = file.readUInt32LE(0),
    head = JSON.parse(file.subarray(4, 4 + length));
  let at = 4 + length;
  const pictures = head.sizes.map((size) => file.subarray(at, (at += size)));
  return { head, pictures, end: at, size: file.length };
}

test("everything on show has pictures for day and night", () => {
  const things = "rack switch zeus athena hermes iris phone pve car";
  for (const thing of things.split(" "))
    for (const time of ["day", "night"])
      assert.ok(packs.includes(`${thing}-${time}.bin`), `${thing}-${time}`);
});

for (const name of packs)
  test(`${name} is complete`, async () => {
    const { head, pictures, end, size } = await unpack(name);
    assert.equal(end, size);
    assert.equal(pictures.length, head.count + head.phases);
    assert.equal(head.shots.length, head.count);
    // Every side is there once, and the first one comes first.
    assert.equal(head.order[0], 0);
    assert.deepEqual(
      [...head.order].sort((a, b) => a - b),
      [...Array(head.count).keys()],
    );
    for (const picture of pictures) {
      assert.equal(picture.toString("latin1", 0, 4), "RIFF");
      assert.equal(picture.toString("latin1", 8, 12), "WEBP");
    }
    // Small enough for a phone away from home.
    assert.ok(size < 6_000_000, `${size} bytes`);
  });

for (const time of ["day", "night"])
  test(`the ${time} rack knows what is where`, async () => {
    const { head } = await unpack(`rack-${time}.bin`),
      [front] = head.shots;
    for (const name of ["zeus", "athena", "hermes", "iris", "phone", "pve"]) {
      const letter = String.fromCharCode(97 + head.names.indexOf(name));
      assert.ok(head.names.includes(name), name);
      assert.ok(front.map.includes(letter), `${name} can be tapped`);
    }
    assert.ok(front.leds.length > 5);
    assert.equal(front.screen?.length, 8);
  });
