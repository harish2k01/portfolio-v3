import { test } from "node:test";
import assert from "node:assert/strict";
import { parseRack, signalOf, layout, lastKnown } from "../src/lib/rack.ts";

const feed = (machines, extra = {}) => ({
  schema: 1,
  time: "2026-12-24T10:00:00Z",
  state: "healthy",
  machines,
  ...extra,
});
const node = (name, extra = {}) => ({
  name,
  kind: "node",
  role: "Worker",
  up: true,
  ...extra,
});

test("unknown fields and malformed machines never reach the page", () => {
  const rack = parseRack(
    feed([
      node("zeus", { address: "10.0.0.1", cpuPercent: 140 }),
      node("zeus"),
      { name: "x", kind: "weapon" },
      null,
    ]),
  );
  assert.equal(rack.machines.length, 1);
  assert.equal(rack.machines[0].cpuPercent, 100);
  assert.ok(!("address" in rack.machines[0]));
  for (const bad of [
    null,
    "x",
    {},
    feed([]),
    feed([node("a")], { schema: 2 }),
    feed([node("a")], { time: "soon" }),
  ])
    assert.equal(parseRack(bad), null);
});

test("old readings are never presented as live", () => {
  const rack = parseRack(feed([node("zeus")]));
  const at = Date.parse(rack.time);
  assert.equal(signalOf(rack, at + 60_000), "live");
  assert.equal(signalOf(rack, at + 600_000), "stale");
  assert.equal(signalOf(null), "offline");
  assert.equal(signalOf(lastKnown), "stale");
});

test("any set of machines fits without overlapping", () => {
  const sets = [
    lastKnown.machines,
    [...lastKnown.machines, node("poseidon")],
    [...lastKnown.machines, ...["a", "b", "c", "d", "e"].map((n) => node(n))],
    [...lastKnown.machines, { ...lastKnown.machines[4], name: "pve2" }],
    lastKnown.machines.filter((m) => m.name !== "hermes"),
    [node("alone")],
  ];
  for (const machines of sets)
    for (const columns of [2, 3, 4]) {
      const { bays, rows } = layout(machines, columns);
      const shown = bays.flatMap((bay) => [
        bay.machine.name,
        ...bay.guests.map((g) => g.name),
      ]);
      assert.deepEqual([...shown].sort(), machines.map((m) => m.name).sort());
      for (let row = 0; row < rows; row++) {
        let edge = 0;
        for (const bay of bays.filter((b) => b.row === row)) {
          assert.ok(bay.column >= edge - 1e-9);
          edge = bay.column + bay.span;
        }
        assert.ok(edge <= columns + 1e-9);
      }
    }
});

test("virtual machines sit inside their host; a lone VM still appears", () => {
  const { bays } = layout(lastKnown.machines, 3);
  const host = bays.find((bay) => bay.machine.name === "pve");
  assert.deepEqual(
    host.guests.map((g) => g.name),
    ["apollo", "jellyfin", "truenas"],
  );
  const noHost = lastKnown.machines.filter((m) => m.name !== "pve");
  assert.ok(
    layout(noHost, 3).bays.some((bay) => bay.machine.name === "apollo"),
  );
});
