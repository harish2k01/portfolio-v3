import { test } from "node:test";
import assert from "node:assert/strict";
import { Cluster, REPLICAS } from "../src/lib/cluster.ts";

/** Runs until settled (or the time limit) and records the fewest ready pods. */
function run(cluster, limit = 20_000) {
  let lowest = Infinity;
  let most = 0;
  let elapsed = 0;
  do {
    cluster.tick(100);
    elapsed += 100;
    lowest = Math.min(lowest, cluster.readyCount);
    most = Math.max(
      most,
      cluster.pods.filter((pod) => pod.phase !== "terminating").length,
    );
  } while (!cluster.settled && elapsed < limit);
  return { lowest, most };
}

test("a rollout replaces every pod without losing capacity", () => {
  const cluster = new Cluster();
  cluster.deploy(2);
  const { lowest, most } = run(cluster);
  assert.ok(cluster.settled);
  assert.ok(cluster.pods.every((pod) => pod.image === 2));
  assert.equal(lowest, REPLICAS, "maxUnavailable 0");
  assert.equal(most, REPLICAS + 1, "maxSurge 1");
});

test("a deleted pod is replaced while the other keeps serving", () => {
  const cluster = new Cluster();
  assert.equal(cluster.delete(cluster.pods[0].id), true);
  assert.equal(run(cluster).lowest, 1);
  assert.ok(cluster.settled);
  assert.ok(!cluster.events.some((event) => event.type === "down"));
});

test("deleting every pod causes measured downtime, then recovery", () => {
  const cluster = new Cluster();
  cluster.pods.slice().forEach((pod) => cluster.delete(pod.id));
  run(cluster);
  assert.ok(cluster.settled);
  assert.equal(cluster.events.filter((e) => e.type === "down").length, 1);
  assert.ok(cluster.events.find((e) => e.type === "up").downtime >= 1500);
});

test("a broken image never replaces healthy pods, and a revert cleans up", () => {
  const cluster = new Cluster();
  cluster.deploy(2, true);
  assert.equal(run(cluster).lowest, REPLICAS);
  assert.ok(cluster.stuck);
  assert.ok(cluster.pods.some((pod) => pod.phase === "failing"));
  cluster.pods
    .filter((pod) => pod.image === 1)
    .forEach((pod) => cluster.delete(pod.id));
  run(cluster, 5000);
  assert.equal(cluster.readyCount, REPLICAS, "old pods heal mid-rollout");
  cluster.revert();
  run(cluster);
  assert.ok(cluster.settled);
  assert.ok(cluster.pods.every((pod) => pod.image === 1));
});

test("unplugging a node moves its pods to the workers that are left", () => {
  const cluster = new Cluster(["athena", "hermes", "apollo"]);
  assert.equal(new Set(cluster.pods.map((pod) => pod.node)).size, REPLICAS);
  const lost = cluster.pods[0].node;
  cluster.unplug(lost);
  assert.equal(run(cluster).lowest, 1);
  assert.ok(cluster.settled);
  assert.ok(cluster.pods.every((pod) => pod.node !== lost));
});

test("with every worker unplugged pods wait, then start when one returns", () => {
  const cluster = new Cluster(["athena", "hermes"]);
  ["athena", "hermes"].forEach((node) => cluster.unplug(node));
  run(cluster, 5000);
  assert.ok(cluster.waiting);
  assert.equal(cluster.readyCount, 0);
  cluster.plug("hermes");
  run(cluster);
  assert.ok(cluster.settled);
  assert.ok(cluster.pods.every((pod) => pod.node === "hermes"));
});
