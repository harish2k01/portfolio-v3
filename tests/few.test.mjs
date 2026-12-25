import assert from "node:assert/strict";
import { test } from "node:test";
import { Few } from "../src/scripts/few.ts";

const soon = () => new Promise((done) => setTimeout(done, 5));

test("a picture wanted in every frame is fetched once", async () => {
  const fetched = [];
  const few = new Few(
    4,
    async (key) => (fetched.push(key), `picture ${key}`),
    () => {},
  );
  for (let frame = 0; frame < 50; frame++) {
    few.want(7);
    if (frame % 10 === 0) await soon();
  }
  assert.deepEqual(fetched, [7]);
  assert.equal(few.get(7), "picture 7");
});

test("only the ones used last are kept", async () => {
  const dropped = [];
  const few = new Few(
    2,
    async (key) => key,
    (it) => dropped.push(it),
  );
  for (const key of [1, 2, 1, 3]) {
    few.want(key);
    await soon();
  }
  assert.deepEqual(dropped, [2]);
  few.clear();
  assert.deepEqual(dropped, [2, 1, 3]);
});

test("a failed one is not asked for again at once", async () => {
  let tries = 0;
  const few = new Few(
    2,
    async () => {
      tries++;
      throw new Error("offline");
    },
    () => {},
    400,
  );
  for (let i = 0; i < 5; i++) {
    few.want(1);
    await soon();
  }
  assert.equal(tries, 1);
  await new Promise((done) => setTimeout(done, 500));
  few.want(1);
  assert.equal(tries, 2);
});
