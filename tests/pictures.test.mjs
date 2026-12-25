import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { test } from "node:test";

const folder = new URL("../src/assets/spin/", import.meta.url);
const files = (await readdir(folder)).filter((name) => name.endsWith(".bin"));
const turns = files.filter((name) => name.endsWith(".turn.bin"));
const packs = files.filter((name) => !turns.includes(name));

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
      for (const kind of [".bin", ".turn.bin"])
        assert.ok(
          files.includes(`${thing}-${time}${kind}`),
          thing + time + kind,
        );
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

for (const name of turns)
  test(`${name} fits its finished pictures`, async () => {
    const { head, pictures, end, size } = await unpack(name);
    const full = await readFile(new URL(name.replace(".turn", ""), folder));
    assert.equal(end, size);
    // The shape of everything comes first, then one picture for every side.
    assert.equal(pictures.length, head.count + 1);
    assert.equal(head.mesh.views.length, head.count);
    assert.ok(head.mesh.near > head.mesh.far && head.mesh.far > 0);
    for (const view of head.mesh.views) {
      assert.equal(view.length, 16);
      assert.ok(view.every(Number.isFinite));
    }
    // It asks for finished pictures by their place in the other file.
    assert.equal(head.fine.length, head.count + head.phases);
    for (const [at, long] of head.fine) {
      assert.equal(full.toString("latin1", at, at + 4), "RIFF");
      assert.equal(full.readUInt32LE(at + 4) + 8, long);
    }
    assert.ok(size < 2_500_000, `${size} bytes`);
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
