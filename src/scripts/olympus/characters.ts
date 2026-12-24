import {
  CapsuleGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  DoubleSide,
  ExtrudeGeometry,
  Group,
  LatheGeometry,
  Mesh,
  MeshStandardMaterial,
  Shape,
  SphereGeometry,
  TorusGeometry,
  Vector2,
  type BufferGeometry,
  type Object3D,
} from "three";
import type { CharacterName } from "../../data/machines";

// Toy-like figures built from simple shapes, so there are no model files to
// download. Each stands about 1.7 units tall with its feet at y = 0.
export interface Figure {
  group: Group;
  /** Idle movement. `energy` is 0 to 1 and follows the machine's real load. */
  animate(time: number, energy: number): void;
  setAwake(awake: boolean): void;
  wave(): void;
}

const mat = (color: string, extra: Partial<MeshStandardMaterial> = {}) =>
  Object.assign(
    new MeshStandardMaterial({ color, roughness: 0.62, metalness: 0 }),
    extra,
  );
const metal = (color: string) =>
  mat(color, { roughness: 0.28, metalness: 0.75 });
const glow = (color: string, intensity = 1.3) => {
  const material = mat(color);
  material.emissive = new Color(color);
  material.emissiveIntensity = intensity;
  return material;
};

function part(
  parent: Object3D,
  geometry: BufferGeometry,
  material: MeshStandardMaterial,
  [x, y, z]: [number, number, number] = [0, 0, 0],
  rotation: [number, number, number] = [0, 0, 0],
  scale: [number, number, number] = [1, 1, 1],
) {
  const mesh = new Mesh(geometry, material);
  mesh.position.set(x, y, z);
  mesh.rotation.set(...rotation);
  mesh.scale.set(...scale);
  mesh.castShadow = true;
  parent.add(mesh);
  return mesh;
}
const ball = (r: number, detail = 20) =>
  new SphereGeometry(r, detail, Math.round(detail * 0.7));

/** A pleated robe: a turned profile whose radius ripples around the body. */
function robe(length: number, hem: number, folds = 13) {
  const profile = [
    [hem * 0.96, 0],
    [hem, 0.05],
    [hem * 0.86, length * 0.35],
    [0.25, length * 0.68],
    [0.27, length * 0.85],
    [0.23, length * 0.96],
    [0.1, length],
  ].map(([x, y]) => new Vector2(x, y));
  const geometry = new LatheGeometry(profile, 78);
  const position = geometry.attributes.position;
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i);
    const z = position.getZ(i);
    const depth = Math.max(0, 1 - position.getY(i) / (length * 0.72));
    const ripple = 1 + Math.cos(Math.atan2(z, x) * folds) * 0.075 * depth;
    position.setX(i, x * ripple);
    position.setZ(i, z * ripple);
  }
  geometry.computeVertexNormals();
  return geometry;
}

interface Look {
  skin: string;
  cloth: string;
  trim: string;
  length?: number;
  hem?: number;
}
function body(look: Look) {
  const group = new Group();
  const sway = new Group();
  group.add(sway);
  const skin = mat(look.skin);
  const cloth = mat(look.cloth, { side: DoubleSide });
  const trim = metal(look.trim);
  const length = look.length ?? 1.0;
  const lift = 1.06 - length;
  for (const x of [-0.13, 0.13]) {
    part(sway, new CapsuleGeometry(0.07, 0.3, 4, 12), skin, [x, 0.24, 0]);
    part(sway, ball(0.1), trim, [x, 0.06, 0.06], [0, 0, 0], [0.9, 0.55, 1.45]);
  }
  part(
    sway,
    robe(length, look.hem ?? 0.4),
    cloth,
    [0, lift, 0],
    [0, 0, 0],
    [1, 1, 0.86],
  );
  part(
    sway,
    new TorusGeometry(0.262, 0.03, 8, 40),
    trim,
    [0, lift + length * 0.69, 0],
    [Math.PI / 2, 0, 0],
    [1, 0.88, 1],
  );
  const head = new Group();
  head.position.set(0, 1.32, 0.02);
  sway.add(head);
  part(sway, new CylinderGeometry(0.085, 0.1, 0.14, 14), skin, [0, 1.07, 0]);
  part(head, ball(0.27, 30), skin, [0, 0, 0], [0, 0, 0], [1, 1.03, 0.95]);
  const dark = mat("#2a1f36", { roughness: 0.25 });
  const eyes = new Group();
  head.add(eyes);
  for (const x of [-0.095, 0.095]) {
    part(
      eyes,
      ball(0.033, 14),
      dark,
      [x, 0.0, 0.243],
      [0, 0, 0],
      [0.85, 1.25, 0.5],
    );
    part(eyes, ball(0.01, 8), glow("#ffffff", 0.7), [x + 0.011, 0.016, 0.259]);
    part(
      head,
      ball(0.045, 12),
      mat("#f08f86", { transparent: true, opacity: 0.55 }),
      [x * 1.65, -0.075, 0.205],
      [0, x * 4, 0],
      [1, 0.62, 0.25],
    );
  }
  part(head, ball(0.03, 12), skin, [0, -0.04, 0.262]);
  part(
    head,
    new TorusGeometry(0.05, 0.011, 8, 18, Math.PI),
    dark,
    [0, -0.088, 0.238],
    [0.25, 0, Math.PI],
  );
  const arm = (side: number) => {
    const pivot = new Group();
    pivot.position.set(side * 0.235, 0.97, 0);
    pivot.rotation.z = side * 0.5;
    sway.add(pivot);
    part(pivot, ball(0.1), cloth);
    part(pivot, new CapsuleGeometry(0.06, 0.27, 4, 12), skin, [0, -0.18, 0]);
    part(
      pivot,
      new TorusGeometry(0.066, 0.017, 8, 20),
      trim,
      [0, -0.3, 0],
      [Math.PI / 2, 0, 0],
    );
    const hand = new Group();
    hand.position.set(0, -0.38, 0);
    pivot.add(hand);
    part(hand, ball(0.075, 14), skin);
    return { pivot, hand };
  };
  return {
    group,
    sway,
    head,
    eyes,
    skin,
    cloth,
    trim,
    left: arm(-1),
    right: arm(1),
  };
}
type Body = ReturnType<typeof body>;

function curls(
  head: Object3D,
  material: MeshStandardMaterial,
  count: number,
  size: number,
  front = 0.12,
  top = 1,
) {
  // Spread points evenly over the scalp, leaving the face clear.
  for (let i = 0; i < count; i++) {
    const y = 1 - (i / count) * 1.45;
    const r = Math.sqrt(Math.max(0, 1 - y * y));
    const a = i * 2.39996;
    const z = Math.sin(a) * r;
    if ((z > front && y < 0.62) || y > top) continue;
    part(head, ball(size * (0.88 + (i % 3) * 0.12), 12), material, [
      Math.cos(a) * r * 0.255,
      y * 0.26 + 0.02,
      z * 0.245,
    ]);
  }
}
function laurel(head: Object3D, material: MeshStandardMaterial, y = 0.13) {
  for (let i = 0; i < 14; i++) {
    const a = Math.PI * 0.5 + (i < 7 ? 1 : -1) * (0.28 + (i % 7) * 0.33);
    part(
      head,
      ball(0.055, 10),
      material,
      [Math.cos(a) * 0.285, y + 0.02, Math.sin(a) * 0.27],
      [0, -a, i < 7 ? 0.5 : -0.5],
      [0.35, 0.6, 1.1],
    );
  }
}
function wing(material: MeshStandardMaterial, size = 1) {
  const group = new Group();
  for (let i = 0; i < 4; i++)
    part(
      group,
      ball(0.1 * size, 14),
      material,
      [0.08 * size + i * 0.035 * size, 0.09 * size * (3 - i) * 0.75, 0],
      [0, 0, 0.75 - i * 0.24],
      [1.75 - i * 0.22, 0.42, 0.22],
    );
  return group;
}
function extruded(points: [number, number][], depth: number) {
  const shape = new Shape(points.map(([x, y]) => new Vector2(x, y)));
  const geometry = new ExtrudeGeometry(shape, {
    depth,
    bevelEnabled: true,
    bevelSize: 0.012,
    bevelThickness: 0.012,
    bevelSegments: 2,
  });
  geometry.translate(0, 0, -depth / 2);
  return geometry;
}

const dress: Record<
  CharacterName,
  () => {
    body: Body;
    extra?: (t: number, energy: number) => void;
    hover?: number;
  }
> = {
  zeus() {
    const b = body({
      skin: "#d99b74",
      cloth: "#fbf4e6",
      trim: "#f2b632",
      hem: 0.43,
    });
    const white = mat("#f7f3ff", { roughness: 0.85 });
    curls(b.head, white, 42, 0.095);
    for (let i = 0; i < 17; i++) {
      const a = Math.PI * (0.08 + (i % 7) * 0.14);
      const row = Math.floor(i / 7);
      part(b.head, ball(0.082 - row * 0.008, 12), white, [
        Math.cos(a) * (0.225 - row * 0.055),
        -0.15 - row * 0.075,
        0.03 + Math.sin(a) * (0.19 - row * 0.025),
      ]);
    }
    for (const x of [-0.055, 0.055])
      part(
        b.head,
        ball(0.052, 12),
        white,
        [x, -0.078, 0.262],
        [0, 0, x * -6],
        [1.3, 0.55, 0.6],
      );
    for (const x of [-0.095, 0.095])
      part(
        b.head,
        ball(0.05, 10),
        white,
        [x, 0.075, 0.24],
        [0, 0, x * -3],
        [1.1, 0.36, 0.45],
      );
    laurel(b.head, metal("#f7c33c"), 0.15);
    part(
      b.sway,
      new TorusGeometry(0.29, 0.075, 10, 40, Math.PI * 1.25),
      mat("#7657d6"),
      [0, 0.86, 0],
      [0.25, 0.1, 0.95],
      [1, 1.2, 0.95],
    );
    const bolt = new Group();
    part(
      bolt,
      extruded(
        [
          [0.02, 0.44],
          [0.2, 0.44],
          [0.09, 0.14],
          [0.22, 0.14],
          [-0.1, -0.42],
          [-0.01, -0.03],
          [-0.14, -0.03],
        ],
        0.06,
      ),
      glow("#ffd83d", 1.1),
    );
    bolt.position.set(0.03, -0.05, 0.08);
    bolt.rotation.set(0, 0, 3.85);
    b.right.hand.add(bolt);
    b.right.pivot.rotation.z = 2.35;
    return {
      body: b,
      extra: (t, energy) => {
        bolt.scale.setScalar(
          1 + Math.max(0, Math.sin(t * (4 + energy * 9))) * 0.07,
        );
      },
    };
  },
  athena() {
    const b = body({
      skin: "#c98660",
      cloth: "#b79df5",
      trim: "#f2b632",
      hem: 0.42,
    });
    const hair = mat("#4a2738", { roughness: 0.8 });
    curls(b.head, hair, 34, 0.085, 0.05, 0.2);
    for (const x of [-0.2, 0.2])
      part(
        b.head,
        new CapsuleGeometry(0.075, 0.24, 4, 12),
        hair,
        [x, -0.2, -0.06],
        [0.1, 0, x * 0.6],
      );
    const gold = metal("#f2b632");
    part(
      b.head,
      new SphereGeometry(0.33, 28, 18, 0, Math.PI * 2, 0, Math.PI * 0.46),
      gold,
      [0, 0.045, -0.02],
    );
    part(
      b.head,
      new TorusGeometry(0.325, 0.026, 8, 36),
      gold,
      [0, 0.085, -0.02],
      [Math.PI / 2, 0, 0],
    );
    part(
      b.head,
      new TorusGeometry(0.4, 0.075, 10, 34, Math.PI * 0.8),
      mat("#ff7d63", { roughness: 0.9 }),
      [0, 0.07, -0.09],
      [0, Math.PI / 2, 0],
      [1, 1, 0.7],
    );
    const shield = new Group();
    part(
      shield,
      new CylinderGeometry(0.3, 0.3, 0.05, 40),
      gold,
      [0, 0, 0],
      [Math.PI / 2, 0, 0],
    );
    part(
      shield,
      new CylinderGeometry(0.24, 0.24, 0.06, 40),
      mat("#5b3fb8"),
      [0, 0, 0.008],
      [Math.PI / 2, 0, 0],
    );
    for (const x of [-0.085, 0.085]) {
      part(
        shield,
        ball(0.075, 18),
        mat("#fff7da"),
        [x, 0.045, 0.045],
        [0, 0, 0],
        [1, 1, 0.35],
      );
      part(
        shield,
        ball(0.035, 12),
        mat("#2a1f36"),
        [x, 0.045, 0.075],
        [0, 0, 0],
        [1, 1, 0.4],
      );
    }
    part(
      shield,
      new ConeGeometry(0.04, 0.09, 4),
      gold,
      [0, -0.045, 0.055],
      [Math.PI, 0, 0],
    );
    shield.position.set(0.02, 0.02, 0.13);
    b.left.hand.add(shield);
    b.left.pivot.rotation.set(-0.5, 0, -0.35);
    const spear = new Group();
    part(spear, new CylinderGeometry(0.02, 0.02, 1.5, 10), mat("#8a5a3a"));
    part(spear, new ConeGeometry(0.06, 0.2, 4), metal("#dfe6f5"), [0, 0.85, 0]);
    spear.position.set(0, 0.16, 0.05);
    spear.rotation.z = -0.55;
    b.right.hand.add(spear);
    b.right.pivot.rotation.z = 0.6;
    return { body: b };
  },
  apollo() {
    const b = body({
      skin: "#e0a67d",
      cloth: "#ff9c6e",
      trim: "#ffcf4a",
      length: 0.86,
      hem: 0.37,
    });
    curls(b.head, mat("#f5b93f", { roughness: 0.7 }), 46, 0.09, 0.16);
    laurel(b.head, mat("#6cab4e"), 0.16);
    const sun = new Group();
    part(sun, new TorusGeometry(0.42, 0.024, 8, 48), glow("#ffd34d", 0.9));
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      part(
        sun,
        new ConeGeometry(0.036, i % 2 ? 0.13 : 0.21, 6),
        glow("#ffd34d", 0.9),
        [Math.cos(a) * 0.53, Math.sin(a) * 0.53, 0],
        [0, 0, a - Math.PI / 2],
      );
    }
    sun.position.set(0, 1.35, -0.2);
    b.sway.add(sun);
    const lyre = new Group();
    const gold = metal("#f2b632");
    part(
      lyre,
      new TorusGeometry(0.16, 0.026, 8, 28, Math.PI * 1.35),
      gold,
      [0, 0, 0],
      [0, 0, Math.PI * 0.825 + Math.PI / 2 - 0.55],
    );
    part(
      lyre,
      new CylinderGeometry(0.018, 0.018, 0.33, 8),
      gold,
      [0, 0.16, 0],
      [0, 0, Math.PI / 2],
    );
    for (const x of [-0.06, -0.02, 0.02, 0.06])
      part(lyre, new CylinderGeometry(0.005, 0.005, 0.29, 5), mat("#fff8e4"), [
        x,
        0.015,
        0,
      ]);
    lyre.position.set(0.08, 0.02, 0.13);
    b.left.hand.add(lyre);
    b.left.pivot.rotation.set(-0.95, 0, -0.1);
    b.right.pivot.rotation.set(-0.9, 0, -0.1);
    return {
      body: b,
      extra: (t, energy) => {
        sun.rotation.z = t * (0.12 + energy * 0.5);
        b.right.pivot.rotation.x =
          -0.95 + Math.sin(t * (2 + energy * 5)) * 0.13;
      },
    };
  },
  hermes() {
    const b = body({
      skin: "#b9764f",
      cloth: "#b9e36a",
      trim: "#f2b632",
      length: 0.74,
      hem: 0.38,
    });
    curls(b.head, mat("#3a2430", { roughness: 0.8 }), 36, 0.085, 0.1, 0.25);
    const teal = mat("#1fa596", { roughness: 0.5 });
    part(
      b.head,
      new SphereGeometry(0.315, 28, 16, 0, Math.PI * 2, 0, Math.PI * 0.42),
      teal,
      [0, 0.07, -0.02],
      [-0.1, 0, 0],
    );
    part(
      b.head,
      new CylinderGeometry(0.42, 0.42, 0.03, 40),
      teal,
      [0, 0.145, -0.02],
      [-0.1, 0, 0],
    );
    const feather = mat("#fdfaff", { roughness: 0.5 });
    const wings: Group[] = [];
    for (const side of [-1, 1]) {
      const cap = wing(feather, 1.15);
      cap.position.set(side * 0.27, 0.2, -0.03);
      cap.scale.x = side;
      b.head.add(cap);
      wings.push(cap);
      const heel = wing(feather, 0.75);
      heel.position.set(side * 0.19, 0.1, -0.03);
      heel.scale.x = side;
      b.sway.add(heel);
      wings.push(heel);
    }
    const staff = new Group();
    const gold = metal("#f2b632");
    part(staff, new CylinderGeometry(0.018, 0.018, 0.85, 10), gold);
    part(staff, ball(0.055, 14), gold, [0, 0.45, 0]);
    for (let i = 0; i < 16; i++)
      for (const side of [0, Math.PI]) {
        const y = i * 0.032 - 0.12;
        part(staff, ball(0.024, 8), side ? teal : mat("#ff7d63"), [
          Math.cos(i * 0.62 + side) * 0.07,
          y,
          Math.sin(i * 0.62 + side) * 0.045,
        ]);
      }
    for (const side of [-1, 1]) {
      const small = wing(feather, 0.62);
      small.position.set(side * 0.03, 0.38, 0);
      small.scale.x = side;
      staff.add(small);
    }
    staff.position.set(0, 0.12, 0.06);
    staff.rotation.z = -0.75;
    b.right.hand.add(staff);
    b.right.pivot.rotation.z = 0.95;
    return {
      body: b,
      hover: 0.09,
      extra: (t, energy) =>
        wings.forEach((w, i) => {
          w.rotation.y = Math.sin(t * (7 + energy * 12) + i) * 0.4;
        }),
    };
  },
  iris() {
    const b = body({
      skin: "#8f5638",
      cloth: "#7cc9ff",
      trim: "#fdfaff",
      hem: 0.41,
    });
    const hair = mat("#2b1c38", { roughness: 0.75 });
    curls(b.head, hair, 38, 0.09, 0.06);
    part(b.head, ball(0.15, 18), hair, [0, 0.31, -0.08]);
    for (const x of [-0.21, 0.21])
      part(
        b.head,
        new CapsuleGeometry(0.06, 0.26, 4, 12),
        hair,
        [x, -0.2, -0.06],
        [0, 0, x * 0.5],
      );
    part(b.head, ball(0.045, 12), mat("#ff7d63"), [0.2, 0.2, 0.13]);
    ["#ff7d63", "#ffb347", "#f7dc52", "#8ed36a", "#58b6f5", "#8d6be8"].forEach(
      (color, i) =>
        part(
          b.sway,
          new TorusGeometry(0.88 - i * 0.055, 0.029, 8, 48, Math.PI),
          glow(color, 0.45),
          [0, 0.42, -0.24],
        ),
    );
    const feather = mat("#fdfaff");
    const wings = [-1, 1].map((side) => {
      const w = wing(feather, 1.7);
      w.position.set(side * 0.12, 0.72, -0.15);
      w.scale.x = side;
      b.sway.add(w);
      return w;
    });
    b.right.pivot.rotation.z = 1.7;
    b.left.pivot.rotation.z = -0.35;
    return {
      body: b,
      extra: (t) =>
        wings.forEach((w, i) => {
          w.rotation.y = (i ? -1 : 1) * (0.25 + Math.sin(t * 2.4) * 0.18);
        }),
    };
  },
  newcomer() {
    const b = body({
      skin: "#c98660",
      cloth: "#ff9c86",
      trim: "#f2b632",
      hem: 0.4,
    });
    curls(b.head, mat("#5a3524", { roughness: 0.8 }), 38, 0.088, 0.1);
    laurel(b.head, mat("#6cab4e"), 0.14);
    const bundle = new Group();
    part(bundle, ball(0.15, 16), mat("#f7cf52"));
    part(
      bundle,
      new CylinderGeometry(0.016, 0.016, 0.85, 8),
      mat("#8a5a3a"),
      [-0.2, -0.17, 0.06],
      [0, 0, -0.95],
    );
    bundle.position.set(0.42, 1.24, -0.2);
    b.sway.add(bundle);
    b.right.pivot.rotation.set(-0.4, 0, 1.2);
    return { body: b };
  },
};

export function createFigure(name: CharacterName, clothing?: string): Figure {
  const { body: b, extra, hover = 0 } = dress[name]();
  if (name === "newcomer" && clothing) b.cloth.color.set(clothing);
  const rest = b.left.pivot.rotation.z;
  const restRight = b.right.pivot.rotation.z;
  const phase = name.length * 1.7 + name.charCodeAt(0);
  const paints = new Map<
    MeshStandardMaterial,
    { color: Color; glow: number }
  >();
  b.group.traverse((item) => {
    const material = (item as Mesh).material as
      | MeshStandardMaterial
      | undefined;
    if (material && !paints.has(material))
      paints.set(material, {
        color: material.color.clone(),
        glow: material.emissiveIntensity,
      });
  });
  let awake = true;
  let sleep = 0;
  let greeting = 0;
  let last = 0;
  const grey = new Color("#59607a");
  return {
    group: b.group,
    animate(time, energy) {
      const dt = Math.min(0.1, time - last);
      last = time;
      const t = time + phase;
      const before = sleep;
      sleep += ((awake ? 0 : 1) - sleep) * Math.min(1, dt * 5);
      if (Math.abs(before - sleep) > 0.0005)
        paints.forEach((paint, material) => {
          material.color.copy(paint.color).lerp(grey, sleep * 0.8);
          material.emissiveIntensity = paint.glow * (1 - sleep);
        });
      const live = 1 - sleep;
      greeting = Math.max(0, greeting - dt);
      const breath = Math.sin(t * (1.3 + energy * 2.4));
      b.sway.position.y =
        live *
        (hover +
          hover * 0.5 * Math.sin(t * 2) +
          Math.max(0, breath) * 0.014 +
          (greeting > 0 ? Math.abs(Math.sin(greeting * 9)) * 0.09 : 0));
      b.sway.rotation.z = live * Math.sin(t * 0.8) * 0.022 + sleep * 0.09;
      b.head.rotation.set(
        sleep * 0.55 + live * Math.sin(t * 0.7) * 0.04,
        live * Math.sin(t * 0.43) * 0.28,
        live * breath * 0.025,
      );
      const blink = t % 4.3 < 0.13 ? 0.1 : 1;
      b.eyes.scale.y = sleep > 0.5 ? 0.12 : blink;
      if (live > 0.02) extra?.(t, energy * live);
      b.left.pivot.rotation.z = rest + live * breath * 0.03;
      const target =
        greeting > 0 && name !== "zeus"
          ? 2.5 + Math.sin(greeting * 13) * 0.32
          : restRight;
      b.right.pivot.rotation.z +=
        (target - b.right.pivot.rotation.z) * Math.min(1, dt * 11);
    },
    setAwake(value) {
      awake = value;
    },
    wave() {
      greeting = 1.7;
    },
  };
}
