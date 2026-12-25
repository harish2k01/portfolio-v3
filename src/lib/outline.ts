// A line drawing of the rack, seen from exactly where the 3D camera stands, so
// the real one can appear on top of it. Drawn while the 3D version loads.
type Point = [number, number, number];
const U = 4.445,
  BASE = 7,
  H = 12 * U,
  MID = BASE + H / 2;
const LEFT = -30,
  RIGHT = 30,
  BOTTOM = BASE - 3.3,
  TOP = BASE + H + 3.7,
  BACK = -25,
  FACE = 25,
  RAILS = 20;
// Where one machine ends and the next begins, in rack units from the bottom.
const SHELVES = [0, 4, 5, 7, 7.5, 8.5, 9, 10, 11, 12];

/** On phones and tablets the door is folded right back, out of the way. */
export type Door = "closed" | "open" | "folded";

export function outline(door: Door, night: boolean) {
  const open = door === "open";
  // These follow the camera in scripts/rack/rack.ts.
  const width = open ? 116 : 90,
    height = night ? 104 : { closed: 98, open: 88, folded: 93 }[door],
    around = 0.42,
    up = night ? 0.045 : 0.16;
  const goal: Point = [open ? -8 : 0, MID + (night ? 7 : 0.5), 4 * +open];
  const far = height / (2 * Math.tan((10 * Math.PI) / 180));
  const [sa, ca, su, cu] = [
    Math.sin(around),
    Math.cos(around),
    Math.sin(up),
    Math.cos(up),
  ];
  const at = ([x, y, z]: Point) => {
    const [dx, dy, dz] = [x - goal[0], y - goal[1], z - goal[2]];
    const flat = dx * sa + dz * ca;
    const depth = far - (flat * cu + dy * su);
    const right = dx * ca - dz * sa,
      rise = dy * cu - flat * su;
    return [right, -rise].map((n) => ((n * far) / depth).toFixed(2)).join(" ");
  };
  const line = (...points: Point[]) => `M${points.map(at).join("L")}`;
  const ring = (...points: Point[]) => `${line(...points)}Z`;
  const box = (l: number, r: number, b: number, t: number, z: number) =>
    ring([l, b, z], [r, b, z], [r, t, z], [l, t, z]);
  return {
    box: `${-width / 2} ${-height / 2} ${width} ${height}`,
    paths: [
      box(LEFT, RIGHT, BOTTOM, TOP, FACE),
      line(
        [LEFT, TOP, FACE],
        [LEFT, TOP, BACK],
        [RIGHT, TOP, BACK],
        [RIGHT, TOP, FACE],
      ),
      line([RIGHT, TOP, BACK], [RIGHT, BOTTOM, BACK], [RIGHT, BOTTOM, FACE]),
      box(LEFT + 2, RIGHT - 2, BASE, BASE + H, FACE),
      ...SHELVES.map((n) =>
        line([-24, BASE + n * U, RAILS], [24, BASE + n * U, RAILS]),
      ),
      line([-24, BASE, RAILS], [-24, BASE + H, RAILS]),
      line([24, BASE, RAILS], [24, BASE + H, RAILS]),
    ],
  };
}
