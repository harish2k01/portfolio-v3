// The browser only ever talks to this site's own /api/rack.json. NGINX fetches that
// from Iris inside the cluster; no Iris address or token reaches the visitor.
export type Kind = "node" | "host" | "guest" | "board";
export interface Machine {
  name: string;
  kind: Kind;
  role: string;
  up: boolean;
  host?: string;
  model?: string;
  cores?: number;
  memoryGiB?: number;
  cpuPercent?: number;
  memoryPercent?: number;
  uptimeDays?: number;
  pods?: number;
}
export interface Rack {
  time: string;
  state: "healthy" | "degraded" | "unknown";
  lastSync?: string;
  machines: Machine[];
}
export type Signal = "live" | "stale" | "offline";

const KINDS = ["node", "host", "guest", "board"];
const STALE_MS = 5 * 60_000;
const text = (value: unknown, max = 60) =>
  typeof value === "string" && value.length > 0
    ? value.slice(0, max)
    : undefined;
const count = (value: unknown, max: number) =>
  typeof value === "number" && Number.isFinite(value)
    ? Math.min(max, Math.max(0, Math.round(value)))
    : undefined;

/** Accepts only the documented shape; anything else counts as no signal. */
export function parseRack(input: unknown): Rack | null {
  const raw = input as Record<string, unknown> | null;
  if (!raw || raw.schema !== 1 || !Array.isArray(raw.machines)) return null;
  if (!Number.isFinite(Date.parse(String(raw.time)))) return null;
  const machines: Machine[] = [];
  for (const item of raw.machines.slice(0, 24) as Record<string, unknown>[]) {
    const name = text(item?.name, 24);
    if (!name || !KINDS.includes(item.kind as string)) continue;
    if (machines.some((machine) => machine.name === name)) continue;
    machines.push({
      name,
      kind: item.kind as Kind,
      role: text(item.role) ?? "Machine",
      up: item.up === true,
      host: text(item.host, 24),
      model: text(item.model),
      cores: count(item.cores, 1024),
      memoryGiB: count(item.memoryGiB, 65536),
      cpuPercent: count(item.cpuPercent, 100),
      memoryPercent: count(item.memoryPercent, 100),
      uptimeDays: count(item.uptimeDays, 99999),
      pods: count(item.pods, 9999),
    });
  }
  if (!machines.length) return null;
  const state =
    raw.state === "healthy" || raw.state === "degraded" ? raw.state : "unknown";
  return {
    time: String(raw.time),
    state,
    lastSync: text(raw.lastSync, 40),
    machines,
  };
}

export function signalOf(rack: Rack | null, now = Date.now()): Signal {
  if (!rack) return "offline";
  return now - Date.parse(rack.time) > STALE_MS ? "stale" : "live";
}

/** Drawn when Olympus cannot be reached: the known hardware, with no readings. */
export const lastKnown: Rack = {
  time: "1970-01-01T00:00:00Z",
  state: "unknown",
  machines: [
    {
      name: "zeus",
      kind: "node",
      role: "Control plane",
      up: true,
      cores: 4,
      memoryGiB: 8,
    },
    {
      name: "athena",
      kind: "node",
      role: "Worker",
      up: true,
      cores: 4,
      memoryGiB: 16,
    },
    {
      name: "hermes",
      kind: "node",
      role: "Worker",
      up: true,
      cores: 8,
      memoryGiB: 16,
    },
    {
      name: "apollo",
      kind: "node",
      role: "Worker",
      up: true,
      host: "pve",
      cores: 8,
      memoryGiB: 12,
    },
    {
      name: "pve",
      kind: "host",
      role: "Virtual machine host",
      up: true,
      cores: 12,
      memoryGiB: 24,
    },
    { name: "truenas", kind: "guest", role: "Guest", up: true, host: "pve" },
    { name: "jellyfin", kind: "guest", role: "Guest", up: true, host: "pve" },
    {
      name: "rpi3",
      kind: "board",
      role: "Backup DNS",
      up: true,
      cores: 4,
      memoryGiB: 1,
    },
  ],
};

export async function fetchRack(url = "/api/rack.json"): Promise<Rack | null> {
  try {
    const response = await fetch(url, {
      // Older browsers cannot time out by themselves; they just wait longer.
      signal: AbortSignal.timeout?.(12_000),
      cache: "no-store",
    });
    return response.ok ? parseRack(await response.json()) : null;
  } catch {
    return null;
  }
}

export interface Bay {
  machine: Machine;
  guests: Machine[];
  row: number;
  /** Left edge and width, in columns. */
  column: number;
  span: number;
}
const ORDER: Kind[] = ["node", "host", "board", "guest"];

/**
 * Places any set of machines into rows. Control planes go in the middle of the
 * first row, virtual machines inside their host, and small boards last.
 */
export function layout(
  machines: Machine[],
  columns: number,
): { bays: Bay[]; rows: number } {
  const hosts = new Set(
    machines.filter((m) => m.kind === "host").map((m) => m.name),
  );
  const inside = (m: Machine) =>
    m.kind !== "host" && !!m.host && hosts.has(m.host);
  const units = machines
    .filter((m) => !inside(m))
    .sort(
      (a, b) =>
        ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind) ||
        a.name.localeCompare(b.name),
    );
  const rows: { machine: Machine; guests: Machine[]; span: number }[][] = [[]];
  let used = 0;
  for (const machine of units) {
    const guests = machines
      .filter((m) => inside(m) && m.host === machine.name)
      .sort(
        (a, b) =>
          ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind) ||
          a.name.localeCompare(b.name),
      );
    const span = machine.kind === "host" ? Math.min(columns, 2) : 1;
    const last = rows[rows.length - 1];
    const newGroup =
      last.length > 0 &&
      last[0].machine.kind === "node" &&
      machine.kind !== "node";
    if (used + span > columns || newGroup) {
      rows.push([]);
      used = 0;
    }
    rows[rows.length - 1].push({ machine, guests, span });
    used += span;
  }
  const bays: Bay[] = [];
  rows.forEach((row, index) => {
    const leader = row.findIndex(
      (unit) => unit.machine.role === "Control plane",
    );
    if (leader >= 0)
      row.splice(Math.floor((row.length - 1) / 2), 0, ...row.splice(leader, 1));
    let column = (columns - row.reduce((sum, unit) => sum + unit.span, 0)) / 2;
    for (const unit of row) {
      bays.push({ ...unit, row: index, column });
      column += unit.span;
    }
  });
  return { bays, rows: rows.length };
}

export const ago = (iso: string, now = Date.now()) => {
  const minutes = Math.max(0, Math.round((now - Date.parse(iso)) / 60_000));
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  return hours < 48 ? `${hours} h ago` : `${Math.round(hours / 24)} days ago`;
};
