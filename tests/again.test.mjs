import assert from "node:assert/strict";
import test from "node:test";
import { again, programsReady, within } from "../src/scripts/again.ts";

const never = new Promise(() => {});

test("gives up on work that never ends, and passes on what does", async () => {
  await assert.rejects(within(0.5, never), /too long/);
  assert.equal(await within(1, Promise.resolve(7)), 7);
  await assert.rejects(within(1, Promise.reject(new Error("no"))), /no/);
});

test("tries a download again after a failure", async () => {
  let tries = 0;
  const get = async () => {
    if (++tries < 2) throw new Error("gap");
    return "here";
  };
  assert.equal(await again(get), "here");
  assert.equal(tries, 2);
});

test("draws anyway when the browser never says its programs are ready", async () => {
  const renderer = (ready) => ({
    info: { programs: [{ isReady: () => ready }] },
  });
  const since = performance.now();
  await programsReady(renderer(true), 0.2);
  assert.ok(performance.now() - since < 100);
  await programsReady(renderer(null), 0.2);
});
