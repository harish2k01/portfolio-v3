// Development only: /olympus/?scenario=newnode and friends.
import { lastKnown, type Machine, type Rack } from "../../lib/rack";

export function scenario(name: string): Rack | null {
  const load = [25, 45, 20, 10, 10, 5, 5, 5];
  const machines: Machine[] = lastKnown.machines.map((m, i) => ({
    ...m,
    cpuPercent: load[i],
    memoryPercent: m.kind === "guest" ? undefined : 55,
    uptimeDays: 24,
    pods: m.kind === "node" ? [15, 55, 51, 48][i] : undefined,
  }));
  const node = (extra: Partial<Machine>): Machine => ({
    name: "poseidon",
    kind: "node",
    role: "Worker",
    up: true,
    cores: 8,
    memoryGiB: 32,
    cpuPercent: 15,
    memoryPercent: 20,
    uptimeDays: 0,
    pods: 12,
    ...extra,
  });
  const rack: Rack = {
    time: new Date().toISOString(),
    state: "healthy",
    lastSync: new Date(Date.now() - 7e5).toISOString(),
    machines,
  };
  switch (name) {
    case "newnode":
      machines.push(node({}));
      break;
    case "newvm":
      machines.push(node({ name: "artemis", host: "pve" }));
      break;
    case "many":
      ["poseidon", "hera", "ares", "artemis"].forEach((n) =>
        machines.push(node({ name: n })),
      );
      break;
    case "down":
      machines.find((m) => m.name === "hermes")!.up = false;
      rack.state = "degraded";
      break;
    case "removed":
      rack.machines = machines.filter((m) => m.name !== "athena");
      break;
    case "stale":
      rack.time = new Date(Date.now() - 3 * 3600e3).toISOString();
      break;
    case "offline":
      return null;
  }
  return rack;
}
