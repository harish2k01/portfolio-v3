import { test } from "node:test";
import assert from "node:assert/strict";
import { GitOps, NOTICE_MS } from "../src/lib/gitops.ts";

function run(ops, limit = 20_000) {
  let lowest = Infinity;
  for (
    let ms = 0;
    ms < limit && !(ops.idle && ops.sync === "Synced");
    ms += 100
  ) {
    ops.tick(100);
    lowest = Math.min(lowest, ops.cluster.readyCount);
  }
  return lowest;
}

test("a release waits for Argo CD, then rolls out without downtime", () => {
  const ops = new GitOps();
  ops.release();
  assert.equal(ops.sync, "OutOfSync");
  ops.tick(NOTICE_MS - 100);
  assert.equal(ops.cluster.image, 1, "nothing changes before it is noticed");
  assert.equal(run(ops), 2);
  assert.ok(ops.cluster.pods.every((pod) => pod.image === 2));
  assert.deepEqual(ops.events, ["drift", "applied", "synced"]);
});

test("scaling in Git adds copies, and scaling back removes them", () => {
  const ops = new GitOps();
  ops.scale(4);
  run(ops);
  assert.equal(ops.cluster.readyCount, 4);
  ops.scale(2);
  assert.equal(run(ops), 2);
  assert.equal(ops.cluster.pods.length, 2);
});

test("a change made by hand is put back to what Git says", () => {
  const ops = new GitOps();
  ops.byHand(5);
  assert.equal(ops.sync, "OutOfSync");
  ops.tick(200);
  assert.ok(ops.cluster.pods.length > 2, "the change does take effect first");
  run(ops);
  assert.equal(ops.cluster.replicas, 2);
  assert.equal(ops.cluster.pods.length, 2);
  assert.equal(ops.git.copies, 2);
});

test("a broken release never takes the site down, and a revert fixes it", () => {
  const ops = new GitOps();
  const bad = ops.release(true);
  assert.equal(run(ops, 9000), 2);
  assert.ok(ops.stuck);
  ops.revert();
  assert.equal(run(ops), 2);
  assert.ok(ops.idle);
  assert.equal(ops.git.version, 1);
  assert.equal(ops.release(), bad + 1, "a bad version number is not reused");
  run(ops);
  assert.ok(ops.cluster.pods.every((pod) => pod.image === bad + 1));
});
