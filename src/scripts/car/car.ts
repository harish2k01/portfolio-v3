// A DeLorean, modelled in code. Units are metres; z runs from nose (0) to tail.
import { softly } from "../soft";
import {
  BackSide,
  BoxGeometry,
  BufferGeometry,
  CanvasTexture,
  CatmullRomCurve3,
  Color,
  CylinderGeometry,
  DoubleSide,
  Float32BufferAttribute,
  Group,
  InstancedMesh,
  LatheGeometry,
  MathUtils,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  PlaneGeometry,
  PMREMGenerator,
  RepeatWrapping,
  Scene,
  SphereGeometry,
  SRGBColorSpace,
  TubeGeometry,
  Vector2,
  Vector3,
  type Material,
  type Object3D,
  type Texture,
  type WebGLRenderer,
} from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";

import shadeUrl from "./shade.bin?url";
import { fetchAgain } from "../again";

export const LENGTH = 4.2;
const FRONT_AXLE = 0.94,
  REAR_AXLE = 3.34,
  WHEEL = 0.325,
  ARCH = 0.392,
  CREASE = 0.55;

/** Piecewise curve through [z, value] pairs. */
const line =
  (points: [number, number][], soft = 0) =>
  (z: number) => {
    const read = (at: number) => {
      let i = 0;
      while (i < points.length - 2 && at > points[i + 1][0]) i++;
      const [a, b] = [points[i], points[i + 1]];
      return MathUtils.lerp(
        a[1],
        b[1],
        MathUtils.clamp((at - a[0]) / (b[0] - a[0]), 0, 1),
      );
    };
    return soft
      ? (read(z - soft) +
          read(z - soft / 2) +
          read(z) +
          read(z + soft / 2) +
          read(z + soft)) /
          5
      : read(z);
  };
const half = line(
  [
    [0, 0.845],
    [0.5, 0.895],
    [1.2, 0.925],
    [2.9, 0.93],
    [3.7, 0.905],
    [4.2, 0.86],
  ],
  0.22,
); // plan width
const belt = line(
  [
    [0, 0.665],
    [0.14, 0.7],
    [1.36, 0.865],
    [2.5, 0.905],
    [3.5, 0.935],
    [4.2, 0.915],
  ],
  0.07,
); // top of the flanks
const sill = line(
  [
    [0, 0.27],
    [0.5, 0.215],
    [1.4, 0.2],
    [2.9, 0.2],
    [3.75, 0.24],
    [4.2, 0.31],
  ],
  0.06,
);
const roof = line(
  [
    [1.36, 0.865],
    [2.04, 1.12],
    [2.3, 1.142],
    [2.72, 1.128],
    [3.96, 0.935],
  ],
  0.025,
);
const edge = line(
  [
    [1.36, 0.815],
    [2.04, 0.585],
    [2.72, 0.585],
    [3.96, 0.8],
  ],
  0.05,
); // half width of the roof
const shoulder = (z: number) => half(z) - 0.085;
const flank = (z: number, y: number) =>
  y < CREASE
    ? half(z) - 0.07 * ((CREASE - y) / 0.35) ** 1.5
    : half(z) - 0.085 * ((y - CREASE) / (belt(z) - CREASE)) ** 1.25;
const under = (z: number) => {
  const arch = [FRONT_AXLE, REAR_AXLE].map((c) =>
    Math.abs(z - c) < ARCH ? WHEEL + Math.sqrt(ARCH * ARCH - (z - c) ** 2) : 0,
  );
  return Math.max(sill(z), ...arch);
};
const NOSE = 0.1,
  TAIL = 4.12;
const bow = (u: number) => Math.abs(u) ** 2.6; // how far the ends wrap round

function patch(
  at: (u: number, v: number) => Vector3,
  nu: number,
  nv: number,
  columns?: number[],
) {
  const us = columns ?? Array.from({ length: nu + 1 }, (_, i) => i / nu);
  const position: number[] = [],
    uv: number[] = [],
    index: number[] = [];
  us.forEach((u) => {
    for (let j = 0; j <= nv; j++) {
      const p = at(u, j / nv);
      position.push(p.x, p.y, p.z);
      uv.push(p.z * 1.2, (p.y + p.x) * 1.2);
    }
  });
  for (let i = 0; i < us.length - 1; i++)
    for (let j = 0; j < nv; j++) {
      const a = i * (nv + 1) + j,
        b = a + nv + 1;
      index.push(a, b, a + 1, b, b + 1, a + 1);
    }
  const g = new BufferGeometry();
  g.setAttribute("position", new Float32BufferAttribute(position, 3));
  g.setAttribute("uv", new Float32BufferAttribute(uv, 2));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

function brushed() {
  const c = document.createElement("canvas");
  c.width = 16;
  c.height = 512;
  const g = c.getContext("2d")!;
  let seed = 3;
  const rnd = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  for (let y = 0; y < 512; y++) {
    const v = 118 + rnd() * 34;
    g.fillStyle = `rgb(${v},${v},${v})`;
    g.fillRect(0, y, 16, 1);
  }
  const t = new CanvasTexture(c);
  t.wrapS = t.wrapT = RepeatWrapping;
  t.repeat.set(1, 1.6);
  t.anisotropy = 8;
  return t;
}

/** Steel is never even: hands, cloths and weather leave it slightly patchy. */
function worn() {
  const c = document.createElement("canvas");
  c.width = c.height = 256;
  const g = c.getContext("2d")!;
  let seed = 11;
  const rnd = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  g.fillStyle = "#d8d8d8";
  g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 70; i++) {
    const x = rnd() * 256,
      y = rnd() * 256,
      r = 14 + rnd() * 46,
      v = rnd() > 0.5 ? 255 : 150;
    for (const ox of [0, 256, -256])
      for (const oy of [0, 256, -256]) {
        const f = g.createRadialGradient(x + ox, y + oy, 0, x + ox, y + oy, r);
        f.addColorStop(0, `rgba(${v},${v},${v},0.09)`);
        f.addColorStop(1, `rgba(${v},${v},${v},0)`);
        g.fillStyle = f;
        g.fillRect(0, 0, 256, 256);
      }
  }
  const t = new CanvasTexture(c);
  t.wrapS = t.wrapT = RepeatWrapping;
  return t;
}

const makers = new WeakMap<WebGLRenderer, PMREMGenerator>();
/**
 * The room the car reflects: a white cyclorama with a long light overhead and
 * a dark floor, or a night road. A crisp horizon is what makes metal read as metal.
 */
export function studio(renderer: WebGLRenderer, dark = false): Texture {
  const room = new Scene();
  const c = document.createElement("canvas");
  c.width = 1024;
  c.height = 512;
  const g = c.getContext("2d")!;
  const sky = g.createLinearGradient(0, 0, 0, 512);
  const stops: [number, string][] = dark
    ? [
        [0, "#1a2540"],
        [0.3, "#0c1222"],
        [0.47, "#24345c"],
        [0.5, "#3a4c78"],
        [0.505, "#07090f"],
        [1, "#020306"],
      ]
    : [
        [0, "#8f959b"],
        [0.2, "#7b8187"],
        [0.36, "#2f3338"],
        [0.45, "#6b7177"],
        [0.5, "#dfe3e6"],
        [0.506, "#141517"],
        [0.6, "#2b2d30"],
        [0.75, "#54575a"],
        [1, "#6b6e71"],
      ];
  stops.forEach(([at, colour]) => sky.addColorStop(at, colour));
  g.fillStyle = sky;
  g.fillRect(0, 0, 1024, 512);
  if (!dark) {
    // Softboxes and dark flags round the room: they slide over the steel as it turns.
    const wash = (
      x: number,
      w: number,
      tone: string,
      strength: number,
      top: number,
      bottom: number,
    ) => {
      for (const at of [x, x - 1024, x + 1024]) {
        const side = g.createLinearGradient(at - w, 0, at + w, 0);
        side.addColorStop(0, `rgba(${tone},0)`);
        side.addColorStop(0.5, `rgba(${tone},${strength})`);
        side.addColorStop(1, `rgba(${tone},0)`);
        g.fillStyle = side;
        g.fillRect(at - w, top, w * 2, bottom - top);
      }
    };
    wash(120, 150, "255,255,255", 0.38, 150, 256);
    wash(400, 130, "12,14,17", 0.42, 120, 256);
    wash(610, 110, "255,255,255", 0.32, 170, 256);
    wash(860, 170, "12,14,17", 0.4, 110, 256);
  }
  const map = new CanvasTexture(c);
  map.colorSpace = SRGBColorSpace;
  const dome = new Mesh(
    new SphereGeometry(40, 48, 64),
    new MeshBasicMaterial({ map, side: BackSide }),
  );
  room.add(dome);
  const panel = (
    w: number,
    h: number,
    x: number,
    y: number,
    z: number,
    power: number,
    tint = "#fff",
  ) => {
    const m = new Mesh(
      new PlaneGeometry(w, h),
      new MeshBasicMaterial({
        color: new Color(tint).multiplyScalar(power),
        side: DoubleSide,
      }),
    );
    m.position.set(x, y, z);
    m.lookAt(0, 0, 0);
    room.add(m);
  };
  if (dark) {
    for (let i = -3; i <= 3; i++)
      panel(1.2, 1.6, i % 2 ? 6 : -6, 7, i * 5, 9, "#ffd7a0");
    panel(3, 26, 0, 12, 0, 1.5, "#8fb2ff");
    panel(20, 0.7, -10, 2, 0, 2.2, "#74a8ff");
    panel(20, 0.5, 10, 1.6, 0, 1.6, "#ffb27a");
  } else {
    panel(4, 18, 1.5, 10, 0, 3.6);
    panel(1, 18, -6, 8.5, 0, 4.2);
    panel(20, 1.1, 12, 4.6, 0, 3);
    panel(20, 0.8, -12, 5.4, 0, 2.4);
    panel(4, 3, -5, 4, 12, 2.2);
    panel(4, 3, 5, 4, -12, 2.2);
  }
  // Kept, because its programs are slow to build and serve day and night.
  let make = makers.get(renderer);
  if (!make) makers.set(renderer, (make = new PMREMGenerator(renderer)));
  return make.fromScene(room, 0.004).texture;
}

export interface Car {
  group: Group;
  wheels: Group[];
  charge(level: number): void;
  beams(on: number): void;
}

/** The meshes that carry baked shading, in a fixed order. */
export function shaded(group: Group) {
  const body: Mesh[] = [],
    wheel: Mesh[] = [];
  const walk = (o: Object3D, out: Mesh[] | null) => {
    if (o.userData.side !== undefined) out = o.userData.first ? wheel : null;
    if (out && o instanceof Mesh && !(o instanceof InstancedMesh)) out.push(o);
    o.children.forEach((child) => walk(child, out));
  };
  walk(group, body);
  return { body, wheel };
}
/** Applies the baked shading, then joins still parts so few draws are needed. */
function finish(group: Group, body: Group, shade: Uint8Array) {
  const sets = shaded(group);
  let at = 0;
  const paint = (mesh: Mesh) => {
    const n = mesh.geometry.attributes.position.count,
      colour = new Float32Array(n * 3);
    for (let i = 0; i < n; i++)
      colour.fill(
        0.12 + 0.88 * Math.min(1, (shade[at + i] ?? 255) / 235) ** 1.15,
        i * 3,
        i * 3 + 3,
      );
    at += n;
    mesh.geometry.setAttribute("color", new Float32BufferAttribute(colour, 3));
    (mesh.material as MeshStandardMaterial).vertexColors = true;
  };
  sets.body.forEach(paint);
  sets.wheel.forEach(paint);
  const plain = new Set<Material>();
  group.traverse((o) => {
    if (o instanceof Mesh && !o.geometry.attributes.color)
      plain.add(o.material as Material);
  });
  // The other wheels share the first one's shading.
  const first = sets.wheel;
  const rest: Mesh[][] = [];
  group.traverse((o) => {
    if (o.userData.side !== undefined && !o.userData.first)
      rest.push(
        o.children.filter(
          (c): c is Mesh => c instanceof Mesh && !(c instanceof InstancedMesh),
        ),
      );
  });
  rest.forEach((list) =>
    list.forEach((mesh, i) => (mesh.geometry = first[i].geometry)),
  );
  group.updateMatrixWorld(true);
  const joined = new Map<Material, Mesh[]>();
  const back = body.matrixWorld.clone().invert();
  sets.body.forEach((mesh) =>
    joined.set(mesh.material as Material, [
      ...(joined.get(mesh.material as Material) ?? []),
      mesh,
    ]),
  );
  joined.forEach((meshes, material) => {
    const parts = meshes.map((mesh) => {
      const g = mesh.geometry.index
        ? mesh.geometry.toNonIndexed()
        : mesh.geometry.clone();
      return g.applyMatrix4(mesh.matrixWorld).applyMatrix4(back);
    });
    meshes.forEach((mesh) => mesh.removeFromParent());
    body.add(new Mesh(mergeGeometries(parts), material));
  });
}

export function buildCar(shade?: Uint8Array): Car {
  const group = new Group(),
    body = new Group();
  body.position.z = -LENGTH / 2;
  group.add(body);
  const grain = brushed();
  const steel = new MeshPhysicalMaterial({
    color: "#c3c5c6",
    metalness: 1,
    roughness: 0.3,
    roughnessMap: worn(),
    anisotropy: 0.2,
    bumpMap: grain,
    bumpScale: 0.1,
    side: DoubleSide,
  });
  const fascia = new MeshStandardMaterial({
    color: "#8b8f94",
    metalness: 0.55,
    roughness: 0.5,
    side: DoubleSide,
  });
  const black = new MeshStandardMaterial({
    color: "#131416",
    roughness: 0.55,
    metalness: 0.2,
    side: DoubleSide,
  });
  const matte = new MeshStandardMaterial({
    color: "#070708",
    roughness: 0.95,
    side: DoubleSide,
  });
  const glass = new MeshPhysicalMaterial({
    color: "#050607",
    roughness: 0.04,
    metalness: 0,
    envMapIntensity: 0.75,
    side: DoubleSide,
  });
  const chrome = new MeshStandardMaterial({
    color: "#a9adb1",
    metalness: 1,
    roughness: 0.24,
  });
  const lens = new MeshPhysicalMaterial({
    color: "#dfe6ea",
    roughness: 0.12,
    metalness: 0.35,
    clearcoat: 1,
    emissive: "#fff2d6",
    emissiveIntensity: 0.15,
  });
  const red = new MeshStandardMaterial({
    color: "#b8121c",
    roughness: 0.25,
    emissive: "#ff1a1a",
    emissiveIntensity: 0.35,
  });
  const amber = new MeshStandardMaterial({
    color: "#e88a1c",
    roughness: 0.25,
    emissive: "#ff8a14",
    emissiveIntensity: 0.25,
  });
  const blue = new MeshStandardMaterial({
    color: "#26303c",
    roughness: 0.3,
    emissive: "#4aa8ff",
    emissiveIntensity: 0,
  });
  const copper = new MeshStandardMaterial({
    color: "#6d7075",
    metalness: 0.9,
    roughness: 0.4,
  });

  const add = (
    g: BufferGeometry,
    m: Material,
    x = 0,
    y = 0,
    z = 0,
    parent: Object3D = body,
  ) => {
    const o = new Mesh(g, m);
    o.position.set(x, y, z);
    o.castShadow = o.receiveShadow = true;
    parent.add(o);
    return o;
  };
  const box = (
    w: number,
    h: number,
    d: number,
    m: Material,
    x: number,
    y: number,
    z: number,
    r = 0.01,
    parent: Object3D = body,
  ) =>
    add(
      r
        ? new RoundedBoxGeometry(
            w,
            h,
            d,
            3,
            Math.min(r, w / 2.1, h / 2.1, d / 2.1),
          )
        : new BoxGeometry(w, h, d),
      m,
      x,
      y,
      z,
      parent,
    );
  const tube = (points: Vector3[], r: number, m: Material, tension = 0.5) =>
    add(
      new TubeGeometry(
        new CatmullRomCurve3(points, false, "catmullrom", tension),
        Math.max(24, points.length * 6),
        r,
        8,
      ),
      m,
    );

  // Columns bunch up where the arches turn vertical, so they stay round.
  const zs: number[] = [];
  for (let i = 0; i <= 90; i++) zs.push(NOSE + ((TAIL - NOSE) * i) / 90);
  for (const c of [FRONT_AXLE, REAR_AXLE])
    for (let i = 0; i <= 64; i++)
      zs.push(c - ARCH * Math.cos((i / 64) * Math.PI) * 1.0005);
  const columns = [...new Set(zs)].sort((a, b) => a - b);

  for (const s of [-1, 1]) {
    // Flanks: below and above the crease, cut round the wheels.
    add(
      patch(
        (z, v) => {
          const low = Math.min(under(z), CREASE),
            y = MathUtils.lerp(low, CREASE, v);
          return new Vector3(s * flank(z, y), y, z);
        },
        0,
        8,
        columns,
      ),
      steel,
    );
    add(
      patch(
        (z, v) => {
          const low = Math.max(CREASE, under(z)),
            y = MathUtils.lerp(low, belt(z), v);
          return new Vector3(s * flank(z, y), y, z);
        },
        0,
        10,
        columns,
      ),
      steel,
    );
    // Cabin side: one surface, with the windows laid just proud of it.
    const side = (z: number, t: number, out = 0) =>
      new Vector3(
        s * (MathUtils.lerp(shoulder(z), edge(z), t) + out),
        MathUtils.lerp(belt(z), roof(z), t) + out * 0.4,
        z,
      );
    add(
      patch((u, v) => side(1.36 + u * 2.6, v), 70, 5),
      steel,
    );
    const pane = (
      a: number,
      b: number,
      low: (z: number) => number,
      high: (z: number) => number,
      m: Material,
      out: number,
    ) =>
      add(
        patch(
          (u, v) => {
            const z = MathUtils.lerp(a, b, u);
            return side(
              z,
              MathUtils.lerp(low(z), Math.max(low(z), high(z)), v),
              out,
            );
          },
          40,
          4,
        ),
        m,
      );
    const top = (inset: number) => (z: number) =>
      1 - inset / Math.max(0.02, roof(z) - belt(z));
    const foot = (inset: number) => (z: number) =>
      inset / Math.max(0.02, roof(z) - belt(z));
    pane(1.5, 2.57, foot(0.012), top(0.02), black, 0.003);
    pane(1.56, 2.54, foot(0.026), top(0.036), glass, 0.006); // door glass
    pane(2.72, 3.62, foot(0.03), top(0.04), black, 0.003);
    pane(2.75, 3.54, foot(0.042), top(0.054), glass, 0.006); // quarter glass
    tube(
      [0, 0.25, 0.5, 0.75, 1].map((v) => {
        const z = 1.6 + v * 0.92;
        return side(z, 0.42 * Math.min(1, 0.5 + v), 0.008);
      }),
      0.0055,
      black,
    );
    // Arch lips and dark wells.
    for (const c of [FRONT_AXLE, REAR_AXLE]) {
      const rim = Array.from({ length: 37 }, (_, i) => {
        const q = (i / 36) * Math.PI,
          z = c - Math.cos(q) * ARCH,
          y = WHEEL + Math.sin(q) * ARCH;
        return new Vector3(s * (flank(z, Math.max(y, sill(z))) + 0.002), y, z);
      });
      tube(rim, 0.013, steel);
      const well = add(
        new CylinderGeometry(ARCH, ARCH, 0.42, 48, 1, true, 0, Math.PI),
        matte,
        s * 0.68,
        WHEEL,
        c,
      );
      well.rotation.z = Math.PI / 2;
      const wall = add(
        new CylinderGeometry(ARCH, ARCH, 0.02, 48, 1, false, 0, Math.PI),
        matte,
        s * 0.5,
        WHEEL,
        c,
      );
      wall.rotation.z = Math.PI / 2;
    }
    // Rub strip along the crease, broken by nothing but the doors.
    for (const [a, b] of [
      [0.12, 0.52],
      [1.36, 2.92],
      [3.76, 4.08],
    ])
      add(
        patch(
          (u, v) => {
            const z = MathUtils.lerp(a, b, u),
              y = CREASE - 0.022 + v * 0.044;
            return new Vector3(
              s * (flank(z, y) + 0.008 * Math.sin(v * Math.PI) + 0.003),
              y,
              z,
            );
          },
          50,
          6,
        ),
        black,
      );
    // Shut lines.
    const onSide = (z: number, y: number) =>
      new Vector3(s * (flank(z, y) + 0.0005), y, z);
    const shut = (points: Vector3[]) => tube(points, 0.0042, matte, 0.1);
    shut(
      [0.27, 0.4, CREASE, 0.7, 0.86].map((y) =>
        onSide(1.44 + (y - 0.27) * 0.05, y),
      ),
    );
    shut(
      [0.27, 0.4, CREASE, 0.7, 0.9].map((y) =>
        onSide(2.68 - (y - 0.27) * 0.05, y),
      ),
    );
    shut([1.44, 1.9, 2.3, 2.68].map((z) => onSide(z, 0.27)));
    shut([0, 0.35, 0.7, 1].map((t) => side(2.65, t, 0.001)));
    shut(
      [edge(2.65), 0.45, 0.26].map(
        (x) =>
          new Vector3(
            s * x,
            roof(2.65) + 0.017 * (1 - (x / 0.585) ** 2) + 0.001,
            2.65,
          ),
      ),
    );
    shut(
      [2.65, 2.4, 2.09].map((z) => new Vector3(s * 0.26, roof(z) + 0.0145, z)),
    );
    // Mirror, door pull, side marker.
    box(0.17, 0.1, 0.075, black, s * 0.97, 0.955, 1.63, 0.03);
    box(0.12, 0.022, 0.03, black, s * 0.87, 0.915, 1.62, 0.008);
    box(
      0.012,
      0.03,
      0.13,
      black,
      s * (flank(2.5, 0.615) + 0.001),
      0.615,
      2.5,
      0.005,
    );
    box(
      0.01,
      0.036,
      0.12,
      amber,
      s * (flank(0.4, 0.47) + 0.002),
      0.47,
      0.4,
      0.004,
    );
    box(
      0.01,
      0.036,
      0.12,
      red,
      s * (flank(3.86, 0.47) + 0.002),
      0.47,
      3.86,
      0.004,
    );
    // Time-machine conduit along the sill and over the arch.
    const along = [1.42, 1.8, 2.2, 2.6, 2.86].map(
      (z) => new Vector3(s * (flank(z, 0.29) + 0.022), 0.29, z),
    );
    tube(along, 0.02, copper);
    tube(
      along.map((p) => p.clone().add(new Vector3(s * 0.004, 0.047, 0))),
      0.012,
      blue,
    );
    [1.5, 2.1, 2.75].forEach((z) =>
      box(0.03, 0.11, 0.05, black, s * (flank(z, 0.3) + 0.018), 0.31, z, 0.008),
    );
  }

  // Bonnet, screen, roof and rear deck: one skin per panel.
  const cap = (z: number) => (z < 1.36 ? belt(z) : roof(z));
  const wide = (z: number) =>
    z < 1.36 ? shoulder(z) : z > 3.96 ? shoulder(z) : edge(z);
  const skin = (
    a: number,
    b: number,
    m: Material,
    inset = 0,
    lift = 0,
    nu = 30,
    wrap: "nose" | "tail" | "" = "",
  ) =>
    add(
      patch(
        (u, v) => {
          const q = v * 2 - 1;
          let z = MathUtils.lerp(a, b, u);
          if (wrap === "nose") z += NOSE * bow(q) * (1 - u);
          if (wrap === "tail") z -= (LENGTH - TAIL) * bow(q) * u;
          return new Vector3(
            q * (wide(z) - inset),
            (z > 3.96 ? belt(z) : cap(z)) +
              0.022 * (1 - q * q) * MathUtils.smoothstep(z, 0, 0.4) +
              lift,
            z,
          );
        },
        nu,
        26,
      ),
      m,
    );
  skin(0, 1.36, steel, 0, 0, 44, "nose");
  skin(1.36, 2.06, black, 0, 0);
  skin(1.41, 2.03, glass, 0.045, 0.004);
  skin(2.05, 2.73, steel, 0, 0);
  skin(2.72, 3.97, matte, 0, 0);
  skin(3.95, LENGTH, steel, 0, 0, 10, "tail");
  // Bonnet creases and shut line, wipers.
  for (const s of [-1, 1]) {
    tube(
      [0.12, 0.5, 0.9, 1.28].map(
        (z) =>
          new Vector3(
            s * (0.42 + z * 0.13),
            belt(z) + 0.022 * (1 - ((0.42 + z * 0.13) / wide(z)) ** 2) + 0.001,
            z,
          ),
      ),
      0.006,
      steel,
    );
    tube(
      [0.1, 0.5, 0.9, 1.3].map(
        (z) => new Vector3(s * (wide(z) - 0.035), belt(z) + 0.003, z),
      ),
      0.004,
      matte,
    );
    tube(
      [
        new Vector3(s * 0.05 - 0.05, 0.885, 1.38),
        new Vector3(s * 0.3 - 0.08, 0.93, 1.45),
        new Vector3(s * 0.5 - 0.1, 0.965, 1.56),
      ],
      0.008,
      black,
    );
  }
  tube(
    [-0.74, -0.4, 0, 0.4, 0.74].map(
      (x) => new Vector3(x, belt(1.31) + 0.022 * (1 - (x / 0.84) ** 2), 1.31),
    ),
    0.004,
    matte,
  );
  // Louvres over the rear glass.
  for (let i = 0; i < 6; i++) {
    const z = 2.86 + i * 0.175,
      w = edge(z) * 2 - 0.13;
    const slat = add(
      patch(
        (u, v) => {
          const q = v * 2 - 1;
          return new Vector3(
            (q * w) / 2,
            0.02 * (1 - q * q) + u * 0.022,
            (u - 0.5) * 0.17,
          );
        },
        4,
        20,
      ),
      black,
      0,
      roof(z) + 0.008,
      z,
    );
    slat.rotation.x = 0.03;
    box(w, 0.018, 0.012, black, 0, roof(z + 0.08) + 0.035, z + 0.085, 0.004);
  }
  for (const s of [-1, 1])
    tube(
      [2.74, 3.1, 3.5, 3.93].map(
        (z) => new Vector3(s * (edge(z) - 0.045), roof(z) + 0.012, z),
      ),
      0.012,
      steel,
    );

  // Nose: grille, four square lamps, painted bumper.
  const end = (
    y0: number,
    y1: number,
    m: Material,
    rear: boolean,
    out = 0,
    inset = 0,
  ) =>
    add(
      patch(
        (u, v) => {
          const q = u * 2 - 1,
            y = MathUtils.lerp(y0, y1, v),
            z = rear ? LENGTH : 0;
          const w = Math.min(flank(rear ? TAIL : NOSE, y), 2) - inset;
          const lean =
            y < 0.5 ? (0.5 - y) * 0.16 : (y - 0.5) * (rear ? 0.1 : 0.22);
          const wrap = (rear ? LENGTH - TAIL : NOSE) * bow(q);
          return new Vector3(
            q * w,
            y,
            rear
              ? z - wrap - lean * (1 - bow(q)) + out
              : z + wrap + lean * (1 - bow(q)) - out,
          );
        },
        40,
        8,
      ),
      m,
    );
  end(0.27, 0.49, fascia, false);
  end(0.49, 0.53, black, false, 0.012);
  end(0.53, 0.666, fascia, false);
  end(0.545, 0.652, matte, false, 0.004, 0.06);
  for (let i = 0; i < 6; i++)
    box(
      0.62,
      0.0055,
      0.012,
      copper,
      0,
      0.558 + i * 0.0165,
      0.013 + i * 0.0035,
      0.002,
    );
  for (const s of [-1, 1])
    for (const x of [0.405, 0.6]) {
      const z = 0.02 + NOSE * bow(x / 0.84);
      const lamp = new Group();
      lamp.position.set(s * x, 0.6, z);
      lamp.rotation.y = -s * (x > 0.5 ? 0.1 : 0.03);
      lamp.rotation.x = 0.1;
      body.add(lamp);
      box(0.185, 0.098, 0.04, black, 0, 0, 0, 0.008, lamp);
      box(0.17, 0.084, 0.03, chrome, 0, 0, -0.01, 0.008, lamp);
      box(0.15, 0.066, 0.022, lens, 0, 0, -0.02, 0.008, lamp);
    }
  for (const s of [-1, 1])
    box(0.17, 0.045, 0.02, amber, s * 0.55, 0.4, 0.022, 0.006);
  box(0.52, 0.07, 0.03, matte, 0, 0.33, 0.012, 0.01);
  const badge = (() => {
    const c = document.createElement("canvas");
    c.width = 256;
    c.height = 64;
    const g = c.getContext("2d")!;
    g.strokeStyle = "#dfe2e5";
    g.lineWidth = 9;
    const path = (...p: number[]) => {
      g.beginPath();
      for (let i = 0; i < p.length; i += 2)
        g[i ? "lineTo" : "moveTo"](p[i], p[i + 1]);
      g.stroke();
    };
    path(18, 14, 76, 14, 76, 50, 18, 50);
    path(18, 32, 58, 32);
    path(98, 54, 98, 14, 158, 14, 158, 54);
    path(128, 14, 128, 54);
    path(238, 14, 180, 14, 180, 50, 238, 50);
    path(198, 32, 238, 32);
    const t = new CanvasTexture(c);
    t.colorSpace = SRGBColorSpace;
    return t;
  })();
  const logo = add(
    new PlaneGeometry(0.2, 0.05),
    new MeshStandardMaterial({
      map: badge,
      transparent: true,
      metalness: 0.6,
      roughness: 0.3,
    }),
    0,
    0.6,
    -0.004,
  );
  logo.rotation.y = Math.PI;
  logo.castShadow = false;

  // Tail: gridded lamps in a black panel, plate, bumper.
  end(0.31, 0.56, fascia, true);
  end(0.56, 0.6, black, true, 0.012);
  end(0.6, 0.915, fascia, true);
  end(0.62, 0.86, black, true, 0.005, 0.03);
  for (const s of [-1, 1])
    for (let col = 0; col < 4; col++)
      for (let r = 0; r < 3; r++) {
        const x = 0.36 + col * 0.118,
          z = LENGTH - 0.004 - (LENGTH - TAIL) * bow(x / 0.83);
        const lampBox = box(
          0.106,
          0.062,
          0.03,
          col === 0
            ? r === 1
              ? lens
              : red
            : col === 3 && r === 0
              ? amber
              : red,
          s * x,
          0.67 + r * 0.071,
          z,
          0.006,
        );
        lampBox.rotation.y = s * (x > 0.6 ? 0.12 : 0.04);
      }
  const plateArt = (() => {
    const c = document.createElement("canvas");
    c.width = 512;
    c.height = 256;
    const g = c.getContext("2d")!;
    g.fillStyle = "#e9e6dc";
    g.fillRect(0, 0, 512, 256);
    g.fillStyle = "#1f3a7a";
    g.textAlign = "center";
    g.font = '700 116px "Geist Variable", sans-serif';
    g.fillText("HARISH", 256, 178);
    g.font = '600 40px "Geist Variable", sans-serif';
    g.fillText("88 MPH", 256, 58);
    const t = new CanvasTexture(c);
    t.colorSpace = SRGBColorSpace;
    return t;
  })();
  add(
    new PlaneGeometry(0.3, 0.15),
    new MeshStandardMaterial({ map: plateArt, roughness: 0.5 }),
    0,
    0.74,
    LENGTH + 0.004,
  );
  for (const s of [-1, 1]) {
    const pipe = add(
      new CylinderGeometry(0.032, 0.032, 0.12, 24, 1, true),
      chrome,
      s * 0.42,
      0.29,
      LENGTH - 0.05,
    );
    pipe.rotation.x = Math.PI / 2;
  }

  // Time machine: twin vents, reactor, coils and cabling behind the cabin.
  for (const s of [-1, 1]) {
    const vent = new Group();
    vent.position.set(s * 0.4, 1.0, 3.78);
    vent.rotation.x = -0.28;
    body.add(vent);
    box(0.36, 0.3, 0.5, black, 0, 0.03, 0, 0.03, vent);
    for (let i = 0; i < 6; i++) {
      const fin = box(
        0.3,
        0.012,
        0.09,
        copper,
        0,
        -0.075 + i * 0.042,
        0.245,
        0.003,
        vent,
      );
      fin.rotation.x = 0.45;
    }
    box(0.38, 0.026, 0.03, steel, 0, 0.17, 0.24, 0.006, vent);
    box(0.38, 0.026, 0.03, steel, 0, -0.1, 0.24, 0.006, vent);
    for (let i = 0; i < 4; i++)
      box(0.05, 0.05, 0.05, copper, -0.12 + i * 0.08, 0.2, -0.08, 0.01, vent);
    tube(
      [
        new Vector3(s * 0.56, 1.02, 3.6),
        new Vector3(s * 0.7, 1.03, 3.35),
        new Vector3(s * 0.69, 1.045, 3.05),
        new Vector3(s * 0.6, 1.13, 2.78),
      ],
      0.022,
      copper,
    );
    tube(
      [
        new Vector3(s * 0.22, 1.1, 3.58),
        new Vector3(s * 0.3, 1.14, 3.3),
        new Vector3(s * 0.42, 1.15, 2.9),
      ],
      0.014,
      black,
    );
  }
  const reactor = new Group();
  reactor.position.set(0, 1.1, 3.5);
  body.add(reactor);
  add(
    new CylinderGeometry(0.1, 0.12, 0.16, 40),
    new MeshStandardMaterial({ color: "#d9d9d4", roughness: 0.4 }),
    0,
    0,
    0,
    reactor,
  );
  add(new CylinderGeometry(0.075, 0.1, 0.07, 40), copper, 0, 0.115, 0, reactor);
  add(
    new CylinderGeometry(0.125, 0.125, 0.02, 40),
    black,
    0,
    -0.03,
    0,
    reactor,
  );
  add(new CylinderGeometry(0.03, 0.03, 0.04, 24), blue, 0, 0.16, 0, reactor);
  // Flux band over the roof.
  tube(
    [-1, -0.6, -0.2, 0.2, 0.6, 1].map(
      (q) =>
        new Vector3(
          q * (edge(2.74) + 0.012),
          roof(2.74) + 0.03 * (1 - q * q) + 0.012,
          2.74,
        ),
    ),
    0.017,
    blue,
    0.4,
  );

  box(1.35, 0.2, 3.7, matte, 0, 0.34, 2.12, 0.05);
  box(1.0, 0.3, 1.7, matte, 0, 0.6, 2.1, 0);

  // Wheels: smooth tyre, polished lip and the car's fine turbine spokes.
  const wheels: Group[] = [];
  const tyre = new LatheGeometry(
    [
      [0.215, -0.1],
      [0.27, -0.112],
      [0.306, -0.104],
      [0.3225, -0.086],
      [WHEEL, -0.05],
      [WHEEL, 0.05],
      [0.3225, 0.086],
      [0.306, 0.104],
      [0.27, 0.112],
      [0.215, 0.1],
    ].map(([r, y]) => new Vector2(r, y)),
    72,
  );
  const lip = new LatheGeometry(
    [
      [0.222, -0.09],
      [0.222, 0.092],
      [0.214, 0.102],
      [0.203, 0.098],
      [0.196, 0.07],
      [0.19, 0.045],
    ].map(([r, y]) => new Vector2(r, y)),
    72,
  );
  const rubber = new MeshStandardMaterial({
      color: "#141517",
      roughness: 0.85,
      side: DoubleSide,
    }),
    alloy = new MeshStandardMaterial({
      color: "#aeb2b6",
      metalness: 0.95,
      roughness: 0.28,
      side: DoubleSide,
    });
  const spokes0 = alloy.clone();
  spokes0.color.multiplyScalar(0.82);
  const spoke = new RoundedBoxGeometry(0.0125, 0.03, 0.142, 2, 0.004);
  for (const z of [FRONT_AXLE, REAR_AXLE])
    for (const s of [-1, 1]) {
      const axle = new Group();
      axle.position.set(s * 0.775, WHEEL, z);
      axle.rotation.z = -s * (Math.PI / 2);
      body.add(axle);
      const w = new Group();
      axle.add(w);
      wheels.push(w);
      w.userData.side = s;
      w.userData.first = wheels.length === 1;
      add(tyre, rubber, 0, 0, 0, w);
      add(lip, alloy, 0, 0, 0, w);
      for (let g = 0; g < 3; g++) {
        const groove = add(
          new CylinderGeometry(
            WHEEL + 0.0006,
            WHEEL + 0.0006,
            0.007,
            72,
            1,
            true,
          ),
          matte,
          0,
          -0.028 + g * 0.028,
          0,
          w,
        );
        groove.castShadow = false;
      }
      add(new CylinderGeometry(0.205, 0.205, 0.01, 48), matte, 0, 0.012, 0, w);
      add(new CylinderGeometry(0.13, 0.13, 0.014, 48), copper, 0, 0.022, 0, w);
      const spokes = new InstancedMesh(spoke, spokes0, 30);
      const m = new Matrix4(),
        t = new Matrix4();
      for (let i = 0; i < 30; i++) {
        m.makeRotationY((i / 30) * Math.PI * 2)
          .multiply(t.makeTranslation(0, 0.066, 0.128))
          .multiply(t.makeRotationX(0.12));
        spokes.setMatrixAt(i, m);
      }
      spokes.castShadow = true;
      w.add(spokes);
      add(new CylinderGeometry(0.052, 0.066, 0.05, 40), alloy, 0, 0.068, 0, w);
      add(new CylinderGeometry(0.034, 0.034, 0.012, 32), black, 0, 0.096, 0, w);
    }
  if (shade) finish(group, body, shade);
  return {
    group,
    wheels,
    charge(level) {
      blue.emissiveIntensity = level * 7;
    },
    beams(on) {
      lens.emissiveIntensity = 0.15 + on * 7;
      red.emissiveIntensity = 0.35 + on * 1.1;
    },
  };
}
/** The soft patch of dark that puts the car on the ground. */
export function groundShadow(opacity: number) {
  const c = document.createElement("canvas");
  c.width = c.height = 256;
  const g = c.getContext("2d")!;
  softly(g, 16, "#000", () => g.fillRect(74, 48, 108, 160));
  const m = new Mesh(
    new PlaneGeometry(4.4, 6.7),
    new MeshBasicMaterial({
      map: new CanvasTexture(c),
      transparent: true,
      opacity,
      depthWrite: false,
    }),
  );
  m.rotation.x = -Math.PI / 2;
  m.position.y = 0.012;
  return m;
}
/** Turns the wheels by a distance in metres. */
export const roll = (car: Car, metres: number) =>
  car.wheels.forEach(
    (w) =>
      (w.rotation.y += (w.userData.side as number) * -1 * (metres / WHEEL)),
  );

/** The shading is worked out ahead of time by bake.ts. */
export const loadCar = async () => {
  try {
    const reply = await fetchAgain(shadeUrl);
    return buildCar(new Uint8Array(await reply.arrayBuffer()));
  } catch {
    return buildCar();
  }
};
