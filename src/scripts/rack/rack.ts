// The homelab rack. Units are centimetres; one rack unit is 4.445.
import {
  ACESFilmicToneMapping,
  BoxGeometry,
  BufferGeometry,
  CanvasTexture,
  CatmullRomCurve3,
  Color,
  CylinderGeometry,
  DirectionalLight,
  ExtrudeGeometry,
  Group,
  HemisphereLight,
  PointLight,
  InstancedMesh,
  MathUtils,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshPhysicalMaterial,
  CustomBlending,
  DoubleSide,
  DstAlphaFactor,
  OneFactor,
  OneMinusSrcAlphaFactor,
  NoBlending,
  MeshStandardMaterial,
  Object3D,
  OrthographicCamera,
  Path,
  PCFShadowMap,
  PerspectiveCamera,
  PlaneGeometry,
  PMREMGenerator,
  Raycaster,
  RepeatWrapping,
  Scene,
  ShadowMaterial,
  ShaderChunk,
  Shape,
  SrcAlphaFactor,
  SRGBColorSpace,
  TubeGeometry,
  Vector2,
  Vector3,
  WebGLRenderer,
  ZeroFactor,
  type Material,
} from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { createDeveloper, sample } from "./develop";
import {
  board as piBoard,
  chip,
  coat,
  legends,
  realSize,
  tape,
} from "./surfaces";
import { shownName } from "../../lib/names";
import type { Rack } from "../../lib/rack";

// Most soft light comes from the lamps below, which cast shadows. Only a share
// of it comes from the surroundings, which cannot.
const SHARE = "0.3";
ShaderChunk.lights_fragment_maps = ShaderChunk.lights_fragment_maps.replace(
  "irradiance += getIBLIrradiance( geometryNormal );",
  "#ifndef IBL_SHARE\n#define IBL_SHARE 1.0\n#endif\nirradiance += getIBLIrradiance( geometryNormal ) * IBL_SHARE;",
);

const U = 4.445;
const UNITS = 12;
const W = 60,
  D = 50,
  FACE = 48.3;
const BASE = 7;
const H = UNITS * U;
const FRONT = D / 2 - 5;

export interface RackOptions {
  open?: boolean;
  reduced?: boolean;
  onPick?: (name: string | null) => void;
  onHover?: (name: string | null) => void;
  onTouch?: () => void;
}
export interface RackModel {
  select(name: string | null): void;
  open(on: boolean): void;
  setRack(rack: Rack, live: boolean): void;
  night(on: boolean): void;
  setOff(names: Set<string>): void;
  /** Sends a light along the cable to a machine. */
  send(name: string): void;
  /** Where a machine is on the canvas, in CSS pixels. */
  anchor(name: string): { x: number; y: number } | null;
  peek(name: string | null): void;
  setRunning(on: boolean): void;
  resize(): void;
  has(name: string): boolean;
}

function print(text: string, height: number, color = "#c9ccd0", weight = 600) {
  const c = document.createElement("canvas");
  const g = c.getContext("2d")!;
  const font = `${weight} 96px "Geist Variable", sans-serif`;
  g.font = font;
  c.width = Math.ceil(g.measureText(text).width) + 16;
  c.height = 128;
  g.font = font;
  g.fillStyle = color;
  g.textBaseline = "middle";
  g.fillText(text, 8, 66);
  const map = new CanvasTexture(c);
  map.colorSpace = SRGBColorSpace;
  map.anisotropy = 8;
  const m = new Mesh(
    new PlaneGeometry((height * c.width) / c.height, height),
    new MeshStandardMaterial({
      map,
      transparent: true,
      roughness: 0.6,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    }),
  );
  m.geometry.translate((height * c.width) / c.height / 2, 0, 0);
  return m;
}

export function createRack(
  canvas: HTMLCanvasElement,
  options: RackOptions,
): RackModel {
  const renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(2, devicePixelRatio));
  renderer.autoClear = false;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.autoUpdate = false;
  renderer.shadowMap.type = PCFShadowMap;
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;
  const scene = new Scene();
  const camera = new PerspectiveCamera(20, 1, 10, 1600);

  // A photo studio: large soft boxes in a dim room, seen only as reflections.
  const studio = new Scene();
  studio.background = new Color("#4c4e52");
  const soft = (
    w: number,
    h: number,
    x: number,
    y: number,
    z: number,
    power: number,
    tint = "#ffffff",
  ) => {
    const m = new Mesh(
      new PlaneGeometry(w, h),
      new MeshBasicMaterial({ color: new Color(tint).multiplyScalar(power) }),
    );
    m.position.set(x, y, z);
    m.lookAt(0, 0, 0);
    studio.add(m);
  };
  soft(9, 5, 0, 9, 3, 7);
  soft(3.2, 9, -9, 2, 5, 6, "#fff4e6");
  soft(1.6, 9, 9, 2, 4, 8, "#eaf2ff");
  soft(12, 2, 0, -1, 11, 1.1);
  const pmrem = new PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(studio, 0.03).texture;
  scene.environmentIntensity = 1.3;
  // Two large soft boxes and the room itself. Their positions wander over the
  // whole box while the picture develops.
  const coarse = matchMedia("(pointer: coarse)").matches;
  const lamp = (
    color: string,
    power: number,
    home: [number, number, number],
    size: number,
  ) => {
    const light = new DirectionalLight(color, power);
    light.castShadow = true;
    light.shadow.mapSize.setScalar(coarse ? 1024 : 2048);
    light.shadow.radius = 5;
    light.shadow.bias = -0.0005;
    light.shadow.normalBias = 0.1;
    light.shadow.camera.near = 10;
    light.shadow.camera.far = 440;
    light.layers.enableAll();
    scene.add(light, light.target);
    return { light, home: new Vector3(...home), size, power };
  };
  const key = lamp("#fff6ea", 1.75, [-70, 125, 165], 46),
    side = lamp("#eef4ff", 0.95, [130, 95, 135], 40),
    sky = lamp("#f7faff", 0, [0, 200, 0], 0);
  const SKY = 3.1;
  const shade = new ShadowMaterial();
  const hemi = new HemisphereLight("#f7faff", "#c9c7c2", SKY * 0.36);
  hemi.layers.enableAll();
  scene.add(hemi);
  // Night: a warm strip under the lid washes down over everything.
  let dark = false;
  const strip = [-15, 0, 15].map((x) => {
    const l = new PointLight("#ffb971", 0, 0, 1.95);
    l.userData.x = x;
    l.layers.enableAll();
    scene.add(l);
    return l;
  });
  /** Lights whatever is being looked at; `n` picks the sample, 0 is at rest. */
  function light3(centre: Vector3, extent: number, n: number) {
    const [a, b] = sample(n),
      [c, d] = sample(n + 57);
    for (const [l, u, w] of [
      [key, a, b],
      [side, c, d],
    ] as const) {
      const p = l.light.position.copy(l.home);
      if (n)
        p.add(
          shift
            .set((u - 0.5) * 2, (w - 0.5) * 2, (0.5 - u) * 0.8)
            .multiplyScalar(l.size),
        );
      p.setLength(220).add(centre);
    }
    const room = dark ? 0.16 : 1;
    // The room: every direction, a little darker from below.
    if (n) {
      const up = 1 - 1.62 * d,
        around = c * Math.PI * 2,
        flat = Math.sqrt(Math.max(0, 1 - up * up));
      sky.light.position
        .set(Math.cos(around) * flat, up, Math.sin(around) * flat)
        .multiplyScalar(220)
        .add(centre);
      sky.light.intensity = SKY * (up > 0 ? 0.72 + up * 0.4 : 0.5) * room;
    } else {
      // Moving: one light from above and in front stands in for the room.
      sky.light.position.set(20, 170, 138).add(centre);
      sky.light.intensity = SKY * 0.34 * room;
    }
    hemi.intensity = n ? 0 : SKY * 0.2 * room;
    key.light.intensity = key.power * (dark ? 0.16 : 1);
    side.light.intensity = side.power * (dark ? 0.7 : 1);
    shade.opacity = dark ? 0 : n ? 0.42 : 0.15;
    const top = extent > 60 ? H / 2 + 7 : extent * 1.15,
      ahead = extent > 60 ? FRONT + 27 : extent * 1.25;
    strip.forEach((l) => {
      l.visible = dark;
      l.intensity = extent > 60 ? 10500 : extent ** 1.95 * 9;
      l.position
        .set(
          (l.userData.x * extent) / 92 + (n ? (a - 0.5) * extent * 0.18 : 0),
          top + (n ? (b - 0.5) * 3 : 0),
          ahead + (n ? (d - 0.5) * 5 : 0),
        )
        .applyAxisAngle(UP, extent > 60 ? 0 : camera.rotation.y)
        .add(centre);
    });
    for (const l of [key, side, sky]) {
      l.light.target.position.copy(centre);
      l.light.target.updateMatrixWorld();
      const cam = l.light.shadow.camera;
      if (cam.right !== extent) {
        Object.assign(cam, {
          left: -extent,
          right: extent,
          top: extent,
          bottom: -extent,
        });
        cam.updateProjectionMatrix();
      }
    }
    renderer.shadowMap.needsUpdate = true;
  }
  const shift = new Vector3(),
    UP = new Vector3(0, 1, 0);
  const developer = createDeveloper(renderer);

  const grain = coat(512, 5200, 6, 4.2);
  // Uneven sheen, as if someone had handled it.
  const wear = (() => {
    const c = document.createElement("canvas");
    c.width = c.height = 512;
    const g = c.getContext("2d")!;
    g.fillStyle = "#c4c4c4";
    g.fillRect(0, 0, 512, 512);
    let seed = 11;
    const rnd = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
    for (let i = 0; i < 260; i++) {
      const x = rnd() * 512,
        y = rnd() * 512,
        size = 20 + rnd() * 90,
        v = rnd() > 0.5 ? 255 : 120;
      for (const ox of [0, 512, -512])
        for (const oy of [0, 512, -512]) {
          const f = g.createRadialGradient(
            x + ox,
            y + oy,
            0,
            x + ox,
            y + oy,
            size,
          );
          f.addColorStop(0, `rgba(${v},${v},${v},0.13)`);
          f.addColorStop(1, `rgba(${v},${v},${v},0)`);
          g.fillStyle = f;
          g.fillRect(x + ox - size, y + oy - size, size * 2, size * 2);
        }
    }
    for (let i = 0; i < 9000; i++) {
      const v = 150 + rnd() * 90;
      g.fillStyle = `rgba(${v},${v},${v},0.35)`;
      g.fillRect(rnd() * 512, rnd() * 512, 1.5, 1.5);
    }
    const t = new CanvasTexture(c);
    t.wrapS = t.wrapT = RepeatWrapping;
    t.repeat.set(0.045, 0.045);
    t.anisotropy = 8;
    return t;
  })();
  const std = (
    color: string,
    roughness: number,
    metalness: number,
    bump = 0.25,
  ) =>
    new MeshStandardMaterial({
      color,
      roughness: roughness * 1.25,
      metalness,
      roughnessMap: wear,
      bumpMap: bump ? grain : null,
      bumpScale: bump,
    });
  const steel = std("#2b2c2f", 0.5, 0.3, 0.14);
  const panel = std("#36383b", 0.46, 0.35, 0.14);
  const plastic = std("#1d1f22", 0.4, 0.05, 0.12);
  const inside = new MeshStandardMaterial({
    color: "#131416",
    roughness: 0.95,
  });
  const zinc = new MeshStandardMaterial({
    color: "#a9adb2",
    roughness: 0.32,
    metalness: 1,
  });
  const silver = new MeshStandardMaterial({
    color: "#a6a9ae",
    roughness: 0.36,
    metalness: 0.95,
  });
  const hole = new MeshStandardMaterial({ color: "#020203", roughness: 1 });
  const usb = new MeshStandardMaterial({ color: "#1c4fae", roughness: 0.5 });
  const white0 = new MeshStandardMaterial({ color: "#dcdcd8", roughness: 0.7 });
  const led = (color: string) =>
    new MeshStandardMaterial({
      color: "#050505",
      emissive: color,
      emissiveIntensity: 1.5,
    });
  const green = led("#35e06f");
  const gold = new MeshStandardMaterial({
    color: "#d3b160",
    roughness: 0.3,
    metalness: 1,
  });
  const clear = new MeshPhysicalMaterial({
    color: "#eef3f6",
    roughness: 0.12,
    transparent: true,
    opacity: 0.55,
    clearcoat: 1,
  });
  silver.bumpMap = grain;
  silver.bumpScale = 0.12;
  silver.roughnessMap = wear;
  silver.roughness = 0.46;
  zinc.roughnessMap = wear;
  zinc.roughness = 0.4;
  /** Turns a drawing into a flat label lying on a surface. */
  const decal = (map: CanvasTexture, w: number, h: number, roughness = 0.6) => {
    const m = new Mesh(
      new PlaneGeometry(w, h),
      new MeshStandardMaterial({
        map,
        transparent: true,
        roughness,
        polygonOffset: true,
        polygonOffsetFactor: -2,
      }),
    );
    m.receiveShadow = true;
    m.userData.keep = true;
    return m;
  };

  const root = new Group();
  scene.add(root);
  const add = (
    parent: Object3D,
    geometry: ConstructorParameters<typeof Mesh>[0],
    material: Material,
    x = 0,
    y = 0,
    z = 0,
  ) => {
    const map = material as MeshStandardMaterial;
    if (map.roughnessMap && geometry) realSize(geometry);
    const m = new Mesh(geometry, material);
    m.position.set(x, y, z);
    m.castShadow = m.receiveShadow = true;
    parent.add(m);
    return m;
  };
  const box = (
    p: Object3D,
    w: number,
    h: number,
    d: number,
    m: Material,
    x = 0,
    y = 0,
    z = 0,
    r = 0.12,
  ) =>
    add(
      p,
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
    );
  const row = (
    n: number,
    gap: number,
    f: (offset: number, i: number) => void,
  ) => {
    for (let i = 0; i < n; i++) f((i - (n - 1) / 2) * gap, i);
  };

  // Sheet metal with real openings.
  function sheet(w: number, h: number, t: number, holes: Path[]) {
    const s = new Shape();
    s.moveTo(-w / 2, -h / 2);
    s.lineTo(w / 2, -h / 2);
    s.lineTo(w / 2, h / 2);
    s.lineTo(-w / 2, h / 2);
    s.closePath();
    s.holes.push(...holes);
    const g = new ExtrudeGeometry(s, {
      depth: t,
      bevelEnabled: true,
      bevelSize: 0.03,
      bevelThickness: 0.03,
      bevelSegments: 2,
      curveSegments: 6,
    });
    g.translate(0, 0, -t);
    return g;
  }
  function hexes(
    x0: number,
    x1: number,
    y0: number,
    y1: number,
    r: number,
    wall: number,
  ) {
    const out: Path[] = [];
    const dx = r * 1.732 + wall,
      dy = r * 1.5 + wall * 0.87;
    let line = 0;
    for (let y = y0 + r; y <= y1 - r; y += dy, line++)
      for (let x = x0 + r + (line % 2 ? dx / 2 : 0); x <= x1 - r; x += dx) {
        const p = new Path();
        for (let i = 0; i <= 6; i++) {
          const a = Math.PI / 6 - (i * Math.PI) / 3;
          p[i ? "lineTo" : "moveTo"](x + Math.cos(a) * r, y + Math.sin(a) * r);
        }
        out.push(p);
      }
    return out;
  }
  function slots(n: number, gap: number, w: number, h: number, cx = 0, cy = 0) {
    return Array.from({ length: n }, (_, i) => {
      const x = cx + (i - (n - 1) / 2) * gap,
        p = new Path(),
        r = w / 2;
      p.absarc(x, cy + h / 2 - r, r, Math.PI, 0, true);
      p.absarc(x, cy - h / 2 + r, r, 0, Math.PI, true);
      p.closePath();
      return p;
    });
  }

  // ---- Cabinet
  const mid = BASE + H / 2;
  box(root, 2, H + 6, D, steel, -W / 2 + 1, mid, 0, 0.3);
  box(root, 2, H + 6, D, steel, W / 2 - 1, mid, 0, 0.3);
  add(
    root,
    sheet(W, D, 1.8, [...slots(18, 1.9, 0.75, 9, 0, -11)]),
    steel,
    0,
    BASE + H + 3.5,
    0,
  ).rotation.x = -Math.PI / 2;
  box(root, W, 1.8, D, steel, 0, BASE - 2.4, 0, 0.3);
  box(root, W - 3, H + 4, 0.6, inside, 0, mid, -D / 2 + 1.4, 0);
  add(
    root,
    sheet(W - 0.6, H + 5, 0.5, [
      ...slots(26, 1.7, 0.8, 9, 0, 17),
      ...slots(26, 1.7, 0.8, 9, 0, -17),
    ]),
    steel,
    0,
    mid,
    -D / 2 + 0.1,
  ).rotation.y = Math.PI;
  for (const [w, h, x, y] of [
    [W, 3.4, 0, BASE + H + 2],
    [W, 3.4, 0, BASE - 1.8],
  ] as const)
    box(root, w, h, 1.4, steel, x, y, D / 2 - 0.4, 0.25);
  [-1, 1].forEach((sx) =>
    [-1, 1].forEach((sz) => {
      add(
        root,
        new CylinderGeometry(1.9, 2.1, 2.2, 32),
        plastic,
        sx * (W / 2 - 6),
        BASE - 4.4,
        sz * (D / 2 - 6),
      );
      add(
        root,
        new CylinderGeometry(0.8, 0.8, 1.6, 20),
        zinc,
        sx * (W / 2 - 6),
        BASE - 3.4,
        sz * (D / 2 - 6),
      );
    }),
  );
  const square = new BoxGeometry(0.95, 0.95, 0.5);
  [-1, 1].forEach((s) => {
    box(
      root,
      2.6,
      H,
      0.35,
      panel,
      s * (FACE / 2 + 0.35),
      mid,
      FRONT - 0.35,
      0.05,
    );
    const holes = new InstancedMesh(square, hole, UNITS * 3);
    const m = new Matrix4();
    for (let i = 0; i < UNITS * 3; i++)
      holes.setMatrixAt(
        i,
        m.makeTranslation(
          s * (FACE / 2 - 0.45),
          BASE + U * Math.floor(i / 3) + [0.64, 2.22, 3.81][i % 3],
          FRONT - 0.36,
        ),
      );
    root.add(holes);
  });

  // ---- Equipment
  const drawers = new Map<string, { group: Group; reach: number }>();
  const leds: { mesh: Mesh; rate: number; name: string }[] = [];
  let building = "";
  const light = (
    p: Object3D,
    x: number,
    y: number,
    z: number,
    m: Material = green,
    rate = 0,
  ) => {
    const l = add(
      p,
      new CylinderGeometry(0.15, 0.15, 0.12, 16),
      m.clone(),
      x,
      y,
      z,
    );
    l.rotation.x = Math.PI / 2;
    l.castShadow = false;
    l.receiveShadow = false;
    l.userData.keep = l.userData.live = true;
    l.layers.set(2);
    leds.push({ mesh: l, rate, name: building });
    return l;
  };
  // Everything that can be taken out. The pivot is the machine's own centre.
  interface Unit {
    pivot: Group;
    home: Group;
    rest: Vector3;
    tilt: Vector3;
    radius: number;
    pose: [number, number];
    p: number;
    nudge: number;
    lift: number;
    front: number;
  }
  const units = new Map<string, Unit>();
  function unit(
    name: string,
    home: Group,
    centre: Vector3,
    radius: number,
    pose: [number, number],
    front: number,
    tilt = new Vector3(),
    offset = centre.clone().negate(),
  ) {
    const pivot = new Group();
    pivot.position.copy(centre);
    pivot.rotation.set(tilt.x, tilt.y, tilt.z);
    pivot.userData.name = name;
    home.add(pivot);
    const inner = new Group();
    inner.position.copy(offset);
    pivot.add(inner);
    units.set(name, {
      pivot,
      home,
      rest: centre.clone(),
      tilt,
      radius,
      pose,
      p: 0,
      nudge: 0,
      lift: 0,
      front,
    });
    building = name;
    return inner;
  }
  /** Joins still parts that share a material, so the whole rack is cheap to draw. */
  function bake(group: Object3D) {
    const sets = new Map<Material, Mesh[]>();
    for (const child of group.children)
      if (
        child instanceof Mesh &&
        !(child instanceof InstancedMesh) &&
        !child.userData.keep &&
        !child.children.length
      ) {
        const material = child.material as Material;
        sets.set(material, [...(sets.get(material) ?? []), child]);
      }
    sets.forEach((meshes, material) => {
      if (meshes.length < 2) return;
      const parts = meshes.map((m) => {
        m.updateMatrix();
        const g: BufferGeometry = m.geometry.index
          ? m.geometry.toNonIndexed()
          : m.geometry.clone();
        for (const key of Object.keys(g.attributes))
          if (!["position", "normal", "uv"].includes(key))
            g.deleteAttribute(key);
        g.clearGroups();
        return g.applyMatrix4(m.matrix);
      });
      const joined = new Mesh(mergeGeometries(parts), material);
      joined.castShadow = joined.receiveShadow = true;
      meshes.forEach((m) => {
        m.geometry.dispose();
        group.remove(m);
      });
      group.add(joined);
    });
    group.children.forEach((child) => child instanceof Group && bake(child));
  }
  const at = (unit: number, size: number) => BASE + (unit + size / 2) * U;
  function drawer(
    name: string,
    unit: number,
    size: number,
    reach: number,
    x = 0,
  ) {
    const group = new Group();
    group.position.set(x, at(unit, size), FRONT);
    group.userData.name = name;
    root.add(group);
    drawers.set(name, { group, reach });
    building = name;
    return group;
  }
  const screw = (p: Object3D, x: number, y: number) => {
    const washer = add(
      p,
      new CylinderGeometry(0.52, 0.52, 0.08, 28),
      plastic,
      x,
      y,
      0.04,
    );
    const head = add(
      p,
      new CylinderGeometry(0.3, 0.41, 0.2, 28),
      zinc,
      x,
      y,
      0.17,
    );
    washer.rotation.x = head.rotation.x = Math.PI / 2;
    const turn = ((x * 7.3 + y * 3.1) % 1) * Math.PI;
    for (const a of [0, Math.PI / 2])
      box(p, 0.4, 0.085, 0.05, hole, x, y, 0.255, 0).rotation.z = turn + a;
  };
  const ears = (p: Object3D, h: number, w = FACE) =>
    [-1, 1].forEach((s) =>
      (h > 6 ? [-1, 1] : [0]).forEach((v) =>
        screw(p, s * (w / 2 - 0.85), v * (h / 2 - 1.4)),
      ),
    );
  function vent(unit: number, size: number) {
    const g = new Group();
    g.position.set(0, at(unit, size), FRONT);
    const h = size * U - 0.1;
    add(g, sheet(FACE, h, 0.25, slots(38, 1.05, 0.5, h - 1.5)), panel);
    ears(g, h);
    root.add(g);
    return g;
  }

  // Eight-port switch in the middle of a one-unit panel.
  const sw = drawer("switch", 11, 1, 0);
  add(
    sw,
    sheet(FACE, U - 0.1, 0.25, [
      (() => {
        const p = new Path();
        p.moveTo(-9, -1.55);
        p.lineTo(-9, 1.55);
        p.lineTo(9, 1.55);
        p.lineTo(9, -1.55);
        p.closePath();
        return p;
      })(),
      ...slots(9, 1.1, 0.5, 2.6, -16),
      ...slots(9, 1.1, 0.5, 2.6, 16),
    ]),
    panel,
  );
  ears(sw, U);
  const swu = unit("switch", sw, new Vector3(0, 0, -4.8), 11, [0.5, 0.3], 0.3);
  box(swu, 17.6, 2.9, 10, std("#26292d", 0.45, 0.65), 0, 0, -4.8, 0.18);
  const ports: Vector3[] = [];
  const order = [1, 0, 2, 5, 6]; // the port each cable goes into
  row(8, 1.52, (x, i) => {
    box(swu, 1.32, 1.2, 0.3, zinc, x + 1.9, -0.42, 0.12, 0.04);
    box(swu, 1.1, 0.95, 0.34, hole, x + 1.9, -0.45, 0.14, 0);
    ports.push(new Vector3(x + 1.9, -0.45, 0.2));
    // Only the ports with a cable in them have a link, so only those blink.
    if (order.includes(i))
      light(swu, x + 1.9, 0.62, 0.22, green, 6 + (i % 3) * 1.7);
  });
  light(swu, -7.6, -0.45, 0.22);
  row(12, 0.8, (z) =>
    box(swu, 0.06, 1.2, 0.4, hole, 8.8, 0.2, -4.8 + z * 0.8, 0),
  );

  // HP mini PCs, each in its own half-width tray. New nodes get the same body.
  function mark(size: number) {
    const m = print("hp", size, "#d5d8dc", 700);
    m.userData.keep = true;
    return m;
  }
  function mini(name: string, x: number, slot: number, rate: number) {
    const w = FACE / 2 - 0.15;
    const g = drawer(name, slot, 1, 17, x);
    const p = new Path();
    p.moveTo(-9.3, -1.8);
    p.lineTo(-9.3, 1.8);
    p.lineTo(9.3, 1.8);
    p.lineTo(9.3, -1.8);
    p.closePath();
    add(g, sheet(w, U - 0.1, 0.25, [p]), panel);
    box(g, w - 1.6, 0.2, 20, panel, 0, -1.95, -10, 0.05);
    [-1, 1].forEach((s) =>
      box(g, 0.2, 3.2, 20, panel, s * (w / 2 - 0.9), -0.4, -10, 0.05),
    );
    screw(g, Math.sign(x) * (w / 2 - 0.85), 0);
    const u = unit(
      name,
      g,
      new Vector3(0, -0.15, -8.4),
      12.5,
      [0.55, 0.32],
      0.5,
    );
    box(u, 17.6, 3.3, 17.5, plastic, 0, -0.15, -8.4, 0.35);
    row(46, 0.36, (dx) => box(u, 0.17, 0.95, 0.1, hole, dx, 0.82, 0.33, 0));
    [-1.4, -0.1].forEach((px) => {
      const j = add(
        u,
        new CylinderGeometry(0.24, 0.24, 0.1, 20),
        hole,
        px,
        -0.72,
        0.34,
      );
      j.rotation.x = Math.PI / 2;
    });
    box(u, 0.9, 0.32, 0.1, hole, 1.5, -0.72, 0.34, 0.1);
    [3.3, 5.2].forEach((px) => {
      box(u, 1.35, 0.55, 0.1, zinc, px, -0.72, 0.33, 0.04);
      box(u, 1.15, 0.36, 0.14, usb, px, -0.72, 0.34, 0);
    });
    box(u, 0.95, 0.95, 0.12, std("#1d1f22", 0.35, 0.3), 7.6, -0.72, 0.33, 0.2);
    light(u, 7.6, -0.35, 0.4, green, rate * 0.6);
    light(u, 6.6, -0.72, 0.4, green, rate);
    const t = print(name, 0.95);
    t.position.set(-8, -0.7, 0.36);
    u.add(t);
    // Lid: vents, a seam and the maker's mark.
    row(16, 0.7, (dx) => box(u, 0.35, 0.05, 5, hole, dx, 1.51, -12.6, 0));
    box(u, 17, 0.03, 0.05, hole, 0, 1.51, -1.4, 0);
    const logo = mark(2.6);
    logo.rotation.x = -Math.PI / 2;
    logo.position.set(-1.6, 1.53, -5.6);
    u.add(logo);
    // Back: power, video, USB and network.
    const back = -17.2;
    row(20, 0.36, (dx) =>
      box(u, 0.17, 0.8, 0.1, hole, dx - 3.6, 0.85, back, 0),
    );
    const jack = add(
      u,
      new CylinderGeometry(0.42, 0.42, 0.14, 24),
      zinc,
      7.2,
      -0.6,
      back,
    );
    jack.rotation.x = Math.PI / 2;
    [5, 3].forEach((px) => {
      box(u, 1.5, 0.6, 0.12, zinc, px, -0.7, back, 0.05);
      box(u, 1.2, 0.36, 0.16, hole, px, -0.7, back, 0);
    });
    [0.9, -0.9].forEach((px) => {
      box(u, 1.35, 1.3, 0.12, zinc, px, -0.55, back, 0.04);
      [-0.3, 0.3].forEach((y) =>
        box(u, 1.15, 0.36, 0.16, usb, px, -0.55 + y, back, 0),
      );
    });
    box(u, 1.5, 1.3, 0.12, zinc, -3.2, -0.55, back, 0.04);
    box(u, 1.15, 0.95, 0.16, hole, -3.2, -0.6, back, 0);
    return g;
  }
  mini("zeus", -FACE / 4, 9, 7);
  mini("athena", FACE / 4, 9, 8.5);

  // Laptop, closed, on a sliding shelf.
  const lap = drawer("hermes", 7.5, 1, 19);
  add(lap, sheet(FACE, 1.5, 0.25, []), panel, 0, -1.35, 0);
  [-1, 1].forEach((s) => screw(lap, s * (FACE / 2 - 0.85), -1.35));
  box(lap, 43, 0.25, 30, panel, 0, -0.75, -15, 0.05);
  const lu = unit(
    "hermes",
    lap,
    new Vector3(-2, 0.2, -11.5),
    20,
    [0.5, 0.16],
    0.4,
  );
  box(lu, 32, 0.85, 22, silver, -2, -0.05, -11.5, 0.4);
  box(lu, 27.4, 0.05, 9.4, std("#232529", 0.7, 0.1), -2, 0.38, -15.4, 0.02);
  const cap2 = std("#33363b", 0.6, 0.05);
  row(5, 1.82, (z, i) =>
    row(i === 4 ? 9 : 14, i === 4 ? 2.95 : 1.92, (x, j) =>
      box(
        lu,
        i === 4 ? (j === 4 ? 2.7 : 2.5) : 1.62,
        0.12,
        1.5,
        cap2,
        -2 + x,
        0.45,
        -15.4 + z,
        0.1,
      ),
    ),
  );
  box(lu, 10, 0.04, 6, std("#8f9297", 0.3, 0.8), -2, 0.38, -5, 0.02);
  const keys = decal(legends(), 28, 10);
  keys.rotation.x = -Math.PI / 2;
  keys.position.set(-2, 0.516, -15.4);
  const tag = decal(tape("hermes"), 3.4, 0.9);
  tag.rotation.x = -Math.PI / 2;
  tag.position.set(9.6, 0.385, -3.2);
  lu.add(keys, tag);
  box(lu, 1.1, 0.28, 0.1, hole, 10, -0.05, -0.48, 0);
  light(lu, 12.4, -0.05, -0.46, green, 5);
  box(lu, 0.14, 0.62, 1.3, hole, -18, -0.05, -4.2, 0); // network port, left side
  [-7, -9.4].forEach((z) => box(lu, 0.14, 0.34, 1.3, usb, -18, -0.05, z, 0));
  const lidHinge = new Group();
  lidHinge.position.set(-2, 0.46, -22.3);
  lu.add(lidHinge);
  box(lidHinge, 32, 0.6, 21.8, silver, 0, 0.3, 10.9, 0.3);
  const logo = mark(3.4);
  logo.rotation.x = -Math.PI / 2;
  logo.rotation.z = Math.PI;
  logo.position.set(2.1, 0.62, 11);
  lidHinge.add(logo);
  box(lidHinge, 31, 0.04, 20.6, hole, 0, -0.01, 10.9, 0);
  const lapFace = document.createElement("canvas");
  lapFace.width = 1280;
  lapFace.height = 800;
  const lapMap = new CanvasTexture(lapFace);
  lapMap.colorSpace = SRGBColorSpace;
  lapMap.anisotropy = 8;
  const lapGlow = new MeshStandardMaterial({
    color: "#000",
    roughness: 0.2,
    emissive: "#fff",
    emissiveMap: lapMap,
    emissiveIntensity: 0,
  });
  const lapScreen = new Mesh(new PlaneGeometry(29.2, 18.2), lapGlow);
  lapScreen.rotation.x = Math.PI / 2;
  lapScreen.position.set(0, -0.05, 11.3);
  lapScreen.userData.keep = true;
  lidHinge.add(lapScreen);
  const badge = mark(0.95);
  badge.rotation.x = Math.PI / 2;
  badge.position.set(-0.6, -0.045, 1.35);
  lidHinge.add(badge);
  box(lidHinge, 0.35, 0.03, 0.35, plastic, 0, -0.04, 21.05, 0.01); // Camera
  function paintLaptop() {
    todo = 400;
    const g = lapFace.getContext("2d")!;
    g.fillStyle = "#101317";
    g.fillRect(0, 0, 1280, 800);
    g.font = '500 40px "Geist Mono Variable", monospace';
    const rows = [
      ["$ kubectl get nodes", "#e8eaed"],
      ["", ""],
      ["NAME       STATUS     ROLES", "#8d949c"],
      ...nodeRows.map((n) => [
        `${n.name.padEnd(11)}${(n.up ? "Ready" : "NotReady").padEnd(11)}${n.role}`,
        n.up ? "#dfe3e8" : "#ffb35c",
      ]),
    ];
    rows.slice(0, 11).forEach(([text, color], i) => {
      g.fillStyle = color || "#000";
      g.fillText(text, 70, 110 + i * 62);
    });
    lapMap.needsUpdate = true;
  }
  const ht = print("hermes", 0.9);
  ht.position.set(-22.2, -1.36, 0.05);
  lap.add(ht);

  // Raspberry Pi in its red and white case.
  const pi = drawer("iris", 5, 2, 15);
  add(pi, sheet(FACE, 1.5, 0.25, []), panel, 0, -3.6, 0);
  [-1, 1].forEach((s) => screw(pi, s * (FACE / 2 - 0.85), -3.6));
  box(pi, 43, 0.25, 26, panel, 0, -2.95, -13, 0.05);
  const pic = unit(
    "iris",
    pi,
    new Vector3(-12.5, -1.6, -6),
    6.6,
    [0.5, 0.42],
    0.6,
    new Vector3(0, 0.22, 0),
    new Vector3(0, -1.2, 0),
  );
  const red = std("#b3122f", 0.38, 0, 0.1),
    white = std("#e4e2dd", 0.42, 0, 0.1);
  box(pic, 9.6, 0.4, 7, red, 0, 0.2, 0, 0.18);
  [-1, 1].forEach((s) => {
    box(pic, 0.35, 1.8, 7, red, s * 4.62, 1.05, 0, 0.16);
    box(pic, 9.6, 1.8, 0.35, red, 0, 1.05, s * 3.32, 0.16);
  });
  // The board, seen when the lid lifts.
  box(pic, 8.5, 0.14, 5.6, std("#17603a", 0.4, 0.1), 0, 0.85, 0, 0.05);
  const top = decal(piBoard(), 8.5, 5.6, 0.38);
  top.rotation.x = -Math.PI / 2;
  top.position.set(0, 0.925, 0);
  pic.add(top);
  const part = (
    w: number,
    h: number,
    d: number,
    m: Material,
    x: number,
    z: number,
    lines?: string[],
  ) => {
    box(pic, w, h, d, m, x, 0.92 + h / 2, z, 0.03);
    if (!lines) return;
    const print = decal(chip(lines), w - 0.06, d - 0.06, 0.55);
    print.rotation.x = -Math.PI / 2;
    print.position.set(x, 0.925 + h, z);
    pic.add(print);
  };
  part(1.4, 0.15, 1.4, plastic, 1.6, 0.1, ["BCM2837", "ARMv8", "1.2 GHz"]);
  part(1.1, 0.1, 1.1, plastic, -0.6, -0.4, ["LAN9514", "JZX"]);
  part(0.62, 0.12, 0.62, zinc, 3.5, -0.9);
  part(0.5, 0.1, 0.4, plastic, 0.2, 1.1);
  part(0.45, 0.24, 2.1, white0, -2.6, -0.3); // Camera and display ribbons
  part(0.45, 0.24, 2.1, white0, 3.85, 0.7);
  for (let i = 0; i < 34; i++) {
    const a = (i * 0.7549) % 1,
      b = (i * 0.5698) % 1;
    part(
      i % 3 ? 0.16 : 0.1,
      0.07,
      i % 3 ? 0.1 : 0.16,
      i % 4 ? white0 : plastic,
      -3.6 + a * 7.2,
      -1.7 + b * 3.4,
    );
  }
  [-0.9, -1.35].forEach((x) =>
    add(pic, new CylinderGeometry(0.2, 0.2, 0.34, 20), zinc, x, 1.09, 1.15),
  );
  box(pic, 5.15, 0.24, 0.5, plastic, 0.6, 1.02, -2.45, 0.02);
  row(20, 0.25, (x) =>
    [-0.13, 0.13].forEach((z) =>
      box(pic, 0.065, 0.62, 0.065, gold, 0.6 + x, 1.15, -2.45 + z, 0),
    ),
  );
  row(3, 1.5, (x) => box(pic, 0.8, 0.3, 0.6, zinc, 1.4 + x, 1, 1.9, 0.05));
  const piLid = new Group();
  pic.add(piLid);
  box(piLid, 9.4, 0.75, 6.8, white, 0, 2.15, 0, 0.36);
  [-2.9, -0.8].forEach((x) => {
    box(pic, 1.5, 1.35, 0.2, zinc, x, 1.05, 3.45, 0.05);
    [-0.3, 0.3].forEach((y) =>
      box(pic, 1.2, 0.42, 0.24, hole, x, 1.05 + y, 3.46, 0),
    );
  });
  box(pic, 1.6, 1.3, 0.2, zinc, 1.7, 1.05, 3.45, 0.05);
  box(pic, 1.25, 0.95, 0.24, hole, 1.7, 1, 3.46, 0);
  light(pic, 4, 1.1, 3.5, led("#ff3126"));
  const it = print("iris", 0.9);
  it.position.set(-22.2, -3.61, 0.05);
  pi.add(it);

  // A Redmi Note 7 showing the cluster's health, on charge.
  box(pi, 4, 3, 4, plastic, 8, -1.9, -8.6, 0.3);
  const phone = unit(
    "phone",
    pi,
    new Vector3(8, 0.95, -5.5),
    9.4,
    [0.16, 0.02],
    0.5,
    new Vector3(-0.2, -0.16, 0),
    new Vector3(),
  );
  box(phone, 15.9, 7.5, 0.81, std("#15171b", 0.22, 0.3, 0), 0, 0, 0, 0.4);
  box(phone, 15.5, 7.2, 0.06, std("#0f1a33", 0.12, 0.4, 0), 0, 0, -0.4, 0.03);
  box(phone, 2.9, 1.1, 0.18, plastic, -5.6, 2.5, -0.44, 0.08);
  [-6.2, -5].forEach((x) => {
    const lens = add(
      phone,
      new CylinderGeometry(0.42, 0.42, 0.1, 28),
      hole,
      x,
      2.5,
      -0.55,
    );
    lens.rotation.x = Math.PI / 2;
  });
  const finger = add(
    phone,
    new CylinderGeometry(0.62, 0.62, 0.05, 32),
    plastic,
    -3.6,
    0,
    -0.44,
  );
  finger.rotation.x = Math.PI / 2;
  box(phone, 0.1, 0.9, 0.3, hole, 7.94, 0, 0, 0.04); // USB-C, bottom edge
  const face = document.createElement("canvas");
  face.width = 1200;
  face.height = 560;
  const faceMap = new CanvasTexture(face);
  faceMap.colorSpace = SRGBColorSpace;
  faceMap.anisotropy = 8;
  let todo = 0; // samples left to take after something small changed
  let nodeRows: { name: string; up: boolean; role: string }[] = [];
  let status = { up: 0, total: 0, pods: 0, live: false, healthy: true };
  let minute = "";
  const clock = () =>
    new Date().toLocaleTimeString("en-GB", {
      hour: "2-digit",
      minute: "2-digit",
      timeZone: "Asia/Kolkata",
    });
  function paintPhone() {
    todo = 400;
    minute = clock();
    const g = face.getContext("2d")!;
    const good = status.live && status.healthy && status.up === status.total;
    const tone = !status.live ? "#7f8892" : good ? "#37d98a" : "#ffb02e";
    g.fillStyle = "#0b0e12";
    g.fillRect(0, 0, 1200, 560);
    g.fillStyle = "#000";
    g.beginPath();
    g.arc(0, 280, 26, 0, 7);
    g.fill();
    const parts = Math.max(1, status.total);
    g.lineWidth = 18;
    for (let i = 0; i < parts; i++) {
      const gap = parts > 1 ? 0.07 : 0,
        a = (i * Math.PI * 2) / parts - Math.PI / 2;
      g.strokeStyle = status.live && i >= status.up ? "#ffb02e" : tone;
      g.beginPath();
      g.arc(310, 280, 200, a + gap, a + (Math.PI * 2) / parts - gap);
      g.stroke();
    }
    g.fillStyle = "#f3f5f7";
    g.textAlign = "center";
    g.font = '600 120px "Geist Variable"';
    g.fillText(minute, 310, 322);
    g.textAlign = "left";
    g.font = '600 76px "Geist Variable"';
    g.fillText(
      !status.live ? "No signal" : good ? "All good" : "Needs a look",
      600,
      250,
    );
    g.fillStyle = "#a3acb6";
    g.font = '500 46px "Geist Variable"';
    if (status.live) {
      g.fillText(`${status.up} of ${status.total} nodes ready`, 600, 330);
      g.fillText(`${status.pods} pods running`, 600, 396);
    } else g.fillText("No live readings", 600, 330);
    faceMap.needsUpdate = true;
  }
  const glow = new Mesh(
    new PlaneGeometry(15.1, 7),
    new MeshStandardMaterial({
      color: "#000",
      roughness: 0.15,
      emissive: "#fff",
      emissiveMap: faceMap,
      emissiveIntensity: 0.95,
    }),
  );
  glow.position.z = 0.42;
  glow.userData.keep = true;
  phone.add(glow);
  // Charger with a lead each for the phone and the Pi.
  const leads = new Group();
  pi.add(leads);
  const brick = std("#e4e3df", 0.5, 0, 0.05);
  box(leads, 4.6, 3.6, 3.2, brick, 19, -1, -13, 0.4);
  const lead = (
    points: [number, number, number][],
    color: string,
    r: number,
  ) => {
    const m = add(
      leads,
      new TubeGeometry(
        new CatmullRomCurve3(
          points.map((q) => new Vector3(...q)),
          false,
          "centripetal",
        ),
        90,
        r,
        10,
      ),
      new MeshStandardMaterial({ color, roughness: 0.55, transparent: true }),
    );
    m.userData.keep = true;
    return m;
  };
  const phoneLead = lead(
    [
      [15.9, 0.95, -4.2],
      [17.4, 0.9, -4],
      [19.4, -0.2, -3.6],
      [20.6, -2.2, -4.2],
      [20.6, -2.55, -7],
      [19.6, -2, -9.6],
      [19, -1, -11.4],
    ],
    "#ecebe7",
    0.2,
  );
  const phonePlug = box(
    leads,
    1.5,
    0.75,
    0.5,
    new MeshStandardMaterial({
      color: "#ecebe7",
      roughness: 0.5,
      transparent: true,
    }),
    16.5,
    0.94,
    -4.12,
    0.2,
  );
  phonePlug.rotation.y = -0.16;
  phonePlug.userData.keep = true;
  const piLead = lead(
    [
      [-7.5, -1.9, -8.2],
      [-5.5, -2, -9],
      [-3, -2.6, -10.8],
      [6, -2.6, -13],
      [14, -2.6, -12.4],
      [16.8, -1.5, -12.6],
    ],
    "#1b1c1e",
    0.17,
  );

  const spareVents = [vent(10, 1), vent(4, 1)];

  // Proxmox host: four units with a honeycomb front.
  const pveBay = drawer("pve", 0, 4, 38);
  const pve = unit("pve", pveBay, new Vector3(0, 0, -20), 33, [0.5, 0.62], 1);
  const ph = 4 * U - 0.1;
  add(
    pve,
    sheet(FACE, ph, 0.4, hexes(-20.6, 12.4, -7.3, 7.3, 0.62, 0.24)),
    panel,
  );
  add(pve, sheet(44, ph - 0.8, 0.05, []), inside, 0, 0, -3.2).scale.y = 0.94;
  box(pve, 0.3, ph - 0.6, 40, steel, -21.9, 0, -20.6, 0.05);
  box(pve, 0.3, ph - 0.6, 40, steel, 21.9, 0, -20.6, 0.05);
  const lid = new Group();
  lid.position.copy(pveBay.position);
  root.add(lid);
  box(lid, 44, 0.3, 40, steel, 0, ph / 2 - 0.4, -20.6, 0.05);
  box(pve, 44, 0.3, 40, steel, 0, -ph / 2 + 0.4, -20.6, 0.05);
  row(20, 1.6, (x) => box(lid, 0.7, 0.06, 9, hole, x, ph / 2 - 0.24, -25, 0));
  // What is really in there: micro-ATX board, tower-less cooler, two memory sticks, an SSD and four drives.
  const deck = -ph / 2 + 0.6;
  const pcb = document.createElement("canvas");
  pcb.width = pcb.height = 1024;
  {
    const g = pcb.getContext("2d")!;
    g.fillStyle = "#101214";
    g.fillRect(0, 0, 1024, 1024);
    g.save();
    g.beginPath();
    g.moveTo(0, 0);
    g.lineTo(700, 0);
    g.lineTo(0, 700);
    g.moveTo(1024, 420);
    g.lineTo(1024, 1024);
    g.lineTo(420, 1024);
    g.clip();
    g.strokeStyle = "#b9bcc0";
    for (let i = -60; i < 130; i++) {
      g.lineWidth = i % 7 ? 3 : 8;
      g.beginPath();
      g.moveTo(i * 17, 1024);
      g.lineTo(i * 17 + 1024, 0);
      g.stroke();
    }
    g.restore();
    let seed = 11;
    const rnd = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
    for (let i = 0; i < 1500; i++) {
      g.fillStyle = ["#2a2d31", "#8d9197", "#3a3326", "#1b1e22"][i % 4];
      g.fillRect(rnd() * 1024, rnd() * 1024, 4 + rnd() * 9, 3 + rnd() * 6);
    }
  }
  const pcbMap = new CanvasTexture(pcb);
  pcbMap.colorSpace = SRGBColorSpace;
  pcbMap.anisotropy = 8;
  const board = new Group();
  board.position.set(8.5, deck + 0.6, -29);
  pve.add(board);
  box(board, 24, 0.16, 22, plastic, 0, 0, 0, 0);
  const art = add(
    board,
    new PlaneGeometry(24, 22),
    new MeshStandardMaterial({ map: pcbMap, roughness: 0.5 }),
    0,
    0.09,
    0,
  );
  art.rotation.x = -Math.PI / 2;
  const ring = add(
    board,
    new CylinderGeometry(5.6, 5.6, 1.6, 72, 1, true),
    new MeshStandardMaterial({ color: "#1d1f22", roughness: 0.4, side: 2 }),
    -2,
    5,
    -3.5,
  );
  ring.castShadow = true;
  for (let i = 0; i < 44; i++) {
    const f = box(board, 0.09, 3.6, 4.2, silver, 0, 0, 0, 0);
    const q = (i / 44) * Math.PI * 2;
    f.position.set(-2 + Math.sin(q) * 3.2, 2.3, -3.5 + Math.cos(q) * 3.2);
    f.rotation.y = q;
  }
  const spin = new Group();
  spin.position.set(-2, 5, -3.5);
  board.add(spin);
  add(spin, new CylinderGeometry(1.75, 1.75, 1.5, 48), plastic);
  add(spin, new CylinderGeometry(1.2, 1.2, 0.06, 48), silver, 0, 0.78, 0);
  for (let i = 0; i < 7; i++) {
    const arm = new Group();
    arm.rotation.y = (i / 7) * Math.PI * 2;
    const b = box(
      arm,
      2.5,
      0.12,
      3.6,
      std("#2b2e33", 0.35, 0.05, 0),
      0,
      0,
      3.5,
      0.05,
    );
    b.rotation.z = 0.5;
    spin.add(arm);
  }
  [6, 7.4].forEach((x) => {
    box(board, 0.6, 0.7, 14, plastic, x, 0.4, -3, 0.05);
    box(board, 0.22, 3, 13.3, std("#1d4a35", 0.45, 0.1, 0), x, 2, -3, 0);
    row(8, 1.5, (z) => box(board, 0.36, 1.1, 1.05, hole, x, 2.1, -3 + z, 0.03));
  });
  box(board, 0.8, 1, 5.4, plastic, 10.6, 0.5, -2, 0.05);
  box(board, 9, 0.9, 0.8, plastic, -5, 0.5, 4.8, 0.05);
  box(board, 3.4, 0.9, 0.8, plastic, -8, 0.5, 9, 0.05);
  box(board, 8, 0.18, 2.2, hole, -1, 0.5, 7, 0.05);
  [-3, -0.8, 1.4].forEach((x) =>
    box(board, 1.5, 0.1, 1.6, plastic, x, 0.62, 7, 0.03),
  );
  for (let i = 0; i < 12; i++)
    box(board, 0.16, 1.1, 3.8, silver, 5.6 + i * 0.34, 0.7, 7.2, 0);
  row(5, 3.1, (z) =>
    box(
      board,
      2.4,
      1.6 + (Math.abs(z) % 2) * 0.5,
      2.1,
      zinc,
      -11,
      1,
      z - 2.6,
      0.08,
    ),
  );
  const cap = new InstancedMesh(
    new CylinderGeometry(0.34, 0.34, 0.9, 18),
    silver,
    16,
  );
  {
    const m = new Matrix4();
    for (let i = 0; i < 16; i++)
      cap.setMatrixAt(
        i,
        m.makeTranslation(
          i < 6 ? -9 + i * 0.2 : i < 11 ? 9.2 : -4 + i,
          0.55,
          i < 6 ? -10 + i * 1.7 : i < 11 ? -9 + (i - 6) * 1.1 : 10,
        ),
      );
  }
  cap.castShadow = true;
  board.add(cap);
  // Four hard drives in a cage, power supply behind them.
  row(4, 3.9, (x) => {
    box(
      pve,
      2.6,
      10.2,
      14.7,
      std("#25272b", 0.42, 0.5),
      -12.6 + x,
      deck + 5.6,
      -12.4,
      0.2,
    );
    box(
      pve,
      0.18,
      9.2,
      13.6,
      silver,
      -12.6 + x + 1.36,
      deck + 5.6,
      -12.4,
      0.05,
    );
    box(pve, 2, 0.05, 5, white0, -12.6 + x, deck + 10.73, -9.6, 0);
    row(9, 0.42, (z, i) =>
      box(
        pve,
        1.2,
        0.06,
        i % 3 ? 0.14 : 0.26,
        hole,
        -12.6 + x,
        deck + 10.75,
        -9.6 + z,
        0,
      ),
    );
  });
  row(5, 3.9, (x) =>
    box(pve, 0.16, 8, 15.5, steel, -12.6 + x, deck + 4.2, -12.4, 0),
  );
  box(pve, 15, 8.6, 14.5, steel, -13.6, deck + 4.5, -32, 0.25);
  const grill = add(
    pve,
    new CylinderGeometry(6, 6, 0.1, 60),
    hole,
    -13.6,
    deck + 8.86,
    -32,
  );
  grill.castShadow = false;
  for (let i = 1; i < 7; i++) {
    const w = new CatmullRomCurve3(
      Array.from(
        { length: 40 },
        (_, k) =>
          new Vector3(
            -13.6 + Math.sin((k / 40) * 6.2832) * i,
            deck + 9,
            -32 + Math.cos((k / 40) * 6.2832) * i,
          ),
      ),
      true,
    );
    add(pve, new TubeGeometry(w, 60, 0.07, 6), zinc);
  }
  const sleeve = new MeshStandardMaterial({ color: "#1a1b1d", roughness: 0.6 });
  for (let i = 0; i < 7; i++)
    add(
      pve,
      new TubeGeometry(
        new CatmullRomCurve3([
          new Vector3(-6.2, deck + 3 + (i % 3) * 0.4, -27 - i * 0.35),
          new Vector3(1, deck + 5.5 + (i % 2) * 0.4, -20.5 + i * 0.25),
          new Vector3(14, deck + 5.5 + (i % 3) * 0.3, -19.6 + i * 0.25),
          new Vector3(20, deck + 3.6, -26 + i * 0.3),
          new Vector3(19.2, deck + 1.7, -32.6 + i * 0.6),
        ]),
        50,
        0.2,
        8,
      ),
      sleeve,
    );
  row(4, 3.9, (x, i) =>
    add(
      pve,
      new TubeGeometry(
        new CatmullRomCurve3([
          new Vector3(-12.6 + x, deck + 3, -19.6),
          new Vector3(-10 + x * 0.8, deck + 2.4, -21.5),
          new Vector3(4 + i, deck + 3 + i * 0.4, -17.6),
          new Vector3(10 + i * 1.4, deck + 1, -18.6),
        ]),
        40,
        0.24,
        8,
      ),
      new MeshStandardMaterial({
        color: i % 2 ? "#1a1b1d" : "#8f1d2a",
        roughness: 0.6,
      }),
    ),
  );

  // Fans, visible through the mesh.
  const fans: Group[] = [];
  [-13.4, 1.4].forEach((x) => {
    const fan = new Group();
    fan.position.set(x, 0, -1.9);
    pve.add(fan);
    fans.push(fan);
    const hub = add(
      fan,
      new CylinderGeometry(1.7, 1.7, 1, 32),
      std("#6a6f77", 0.4, 0.1),
      0,
      0,
      0,
    );
    hub.rotation.x = Math.PI / 2;
    for (let i = 0; i < 7; i++) {
      const arm = new Group();
      arm.rotation.z = (i / 7) * Math.PI * 2;
      const b = box(
        arm,
        3,
        4.8,
        0.14,
        std("#7a808a", 0.4, 0.1),
        0.4,
        3.9,
        0,
        0.05,
      );
      b.rotation.y = 0.55;
      fan.add(arm);
    }
  });
  [-1, 1].forEach((s) => {
    const x = s * (FACE / 2 - 2.6);
    const c = new CatmullRomCurve3(
      [
        new Vector3(x, -5, 0),
        new Vector3(x, -5, 2.6),
        new Vector3(x, 5, 2.6),
        new Vector3(x, 5, 0),
      ],
      false,
      "catmullrom",
      0.08,
    );
    add(pve, new TubeGeometry(c, 60, 0.42, 14), zinc);
  });
  ears(pve, ph);
  const button = add(
    pve,
    new CylinderGeometry(0.85, 0.85, 0.3, 40),
    zinc,
    16.4,
    5.4,
    0.12,
  );
  button.rotation.x = Math.PI / 2;
  light(pve, 15.6, 3.4, 0.08, green, 5);
  light(pve, 16.4, 3.4, 0.08, green, 7);
  light(pve, 17.2, 3.4, 0.08, led("#ffb02e"), 9);
  [-1.2, 0.2].forEach((y) => {
    box(pve, 0.62, 1.4, 0.2, zinc, 16.4, y * 1.2, 0.03, 0.04);
    box(pve, 0.4, 1.2, 0.24, usb, 16.4, y * 1.2, 0.04, 0);
  });
  const pt = print("pve", 1.35);
  pt.position.set(14.9, -5.6, 0.06);
  pve.add(pt);

  vent(8.5, 0.5);
  vent(7, 0.5);

  // ---- Patch cables: switch port, down the side gap, then into the machine
  const world = (name: string, x: number, y: number, z: number) =>
    drawers
      .get(name)!
      .group.position.clone()
      .add(new Vector3(x, y, z));
  // The Pi and the laptop have ports you can see; the others plug in at the back.
  const ends: Record<string, [number, number, number][]> = {
    iris: [
      [-24, -2.3, -7],
      [-20.5, -2.45, -2.4],
      [-14, -2.5, 0.6],
      [-10.4, -2.1, 0.9],
      [-9.7, -1.75, -1.2],
      [-10.05, -1.75, -2.7],
    ],
    hermes: [
      [-24.5, 0.6, -5],
      [-21, 0.1, -4.4],
      [-18.3, -0.05, -4.2],
    ],
  };
  const cableInfo = [
    { name: "zeus", y: -0.2, color: "#d9d9d6", side: -1 },
    { name: "hermes", y: 0.9, color: "#d9d9d6", side: -1 },
    { name: "iris", y: -1.4, color: "#d2a419", side: -1 },
    { name: "athena", y: -0.2, color: "#d9d9d6", side: 1 },
    { name: "pve", y: 6.9, color: "#d9d9d6", side: 1 },
  ];
  const cables = new Map<
    string,
    { curve: CatmullRomCurve3; material: MeshStandardMaterial }
  >();
  cableInfo.forEach((cable, i) => {
    const from = world("switch", ports[order[i]].x, ports[order[i]].y, 0.2);
    const home = drawers.get(cable.name)!.group.position;
    const y = home.y + cable.y;
    const lane = cable.side * (26.6 + (i % 2) * 0.6);
    const drop = 2.2 + (i % 3) * 0.75,
      reach = 2 + (i % 3) * 0.7;
    const end = ends[cable.name];
    const curve = new CatmullRomCurve3(
      [
        from,
        from.clone().add(new Vector3(0, 0, 1.7)),
        from.clone().add(new Vector3(cable.side * 2, -drop * 0.7, reach)),
        new Vector3(cable.side * 14, from.y - drop - 0.5, FRONT + reach),
        new Vector3(cable.side * 23, from.y - drop, FRONT + reach),
        new Vector3(lane, from.y - drop - 2.6, FRONT + 1.6),
        new Vector3(
          lane,
          MathUtils.lerp(from.y - drop - 2.6, y + 1.6, 0.6),
          FRONT + 1.4,
        ),
        new Vector3(lane, y + 1.6, FRONT + 1),
        new Vector3(lane, y, FRONT - 1.2),
        ...(end
          ? end.map(([ex, ey, ez]) => home.clone().add(new Vector3(ex, ey, ez)))
          : [
              new Vector3(lane, y - 0.2, FRONT - 12),
              new Vector3(lane - cable.side * 3, y - 0.2, FRONT - 34),
            ]),
      ],
      false,
      "centripetal",
    );
    const material = new MeshStandardMaterial({
      color: cable.color,
      roughness: 0.55,
      transparent: true,
    });
    cables.set(cable.name, { curve, material });
    add(root, new TubeGeometry(curve, 260, 0.27, 12), material);
    box(root, 1.12, 0.84, 0.7, clear, from.x, from.y, from.z + 0.28, 0.05);
    row(8, 0.11, (x) =>
      box(
        root,
        0.05,
        0.05,
        0.4,
        gold,
        from.x + x,
        from.y - 0.36,
        from.z + 0.35,
        0,
      ),
    );
    box(root, 0.98, 0.76, 0.85, material, from.x, from.y, from.z + 1, 0.16);
    const relief = add(
      root,
      new CylinderGeometry(0.29, 0.38, 0.8, 20),
      material,
      from.x,
      from.y,
      from.z + 1.75,
    );
    relief.rotation.x = Math.PI / 2;
    if (end) {
      const tip = curve.getPointAt(1),
        way = curve.getTangentAt(0.995);
      const plug = box(
        root,
        1.05,
        0.85,
        1.5,
        material,
        tip.x - way.x * 0.5,
        tip.y,
        tip.z - way.z * 0.5,
        0.12,
      );
      plug.rotation.y = Math.atan2(way.x, way.z);
    }
  });
  const packet = new Mesh(
    new CylinderGeometry(0.36, 0.36, 2.2, 14),
    new MeshBasicMaterial({ color: new Color("#5dff9b").multiplyScalar(1.6) }),
  );
  packet.visible = false;
  root.add(packet);

  // ---- Glass door, hinged on the left
  const door = new Group();
  door.position.set(-W / 2 + 0.6, mid, D / 2 + 0.7);
  root.add(door);
  const dw = W - 1.2,
    dh = H + 6.4;
  const glass = new MeshPhysicalMaterial({
    color: "#0c0e10",
    roughness: 0.03,
    metalness: 0,
    transparent: true,
    opacity: 0.3,
    clearcoat: 1,
    envMapIntensity: 1.1,
    depthWrite: false,
  });
  const pane = box(door, dw - 5, dh - 5, 0.4, glass, dw / 2, 0, 0, 0.05);
  pane.castShadow = pane.receiveShadow = false;
  // The same glass again, only where a light or a fan is seen through it.
  const tint = glass.clone();
  Object.assign(tint, {
    premultipliedAlpha: true,
    blending: CustomBlending,
    blendSrc: DstAlphaFactor,
    blendDst: OneMinusSrcAlphaFactor,
    blendSrcAlpha: ZeroFactor,
    blendDstAlpha: OneFactor,
  });
  const over = new Mesh(pane.geometry, tint);
  over.position.copy(pane.position);
  over.layers.set(2);
  over.userData.keep = true;
  door.add(over);
  for (const [w, h, x, y] of [
    [dw, 2.6, dw / 2, dh / 2 - 1.3],
    [dw, 2.6, dw / 2, -dh / 2 + 1.3],
    [2.6, dh - 5, 1.3, 0],
    [2.6, dh - 5, dw - 1.3, 0],
  ] as const)
    box(door, w, h, 1.1, steel, x, y, 0, 0.2);
  box(door, 0.9, 7, 0.9, zinc, dw - 1.3, 0, 0.8, 0.3);

  const floor = add(
    scene,
    new PlaneGeometry(900, 900),
    shade,
    0,
    BASE - 5.5,
    0,
  );
  floor.rotation.x = -Math.PI / 2;
  floor.castShadow = false;
  const cs = document.createElement("canvas");
  cs.width = cs.height = 256;
  const cg = cs.getContext("2d")!;
  cg.filter = "blur(18px)";
  cg.fillStyle = "#000";
  cg.fillRect(52, 52, 152, 152);
  const blob = new CanvasTexture(cs);
  const contact = new Mesh(
    new PlaneGeometry(W * 1.68, D * 1.68),
    new MeshBasicMaterial({
      map: blob,
      transparent: true,
      opacity: 0.22,
      depthWrite: false,
    }),
  );
  contact.rotation.x = -Math.PI / 2;
  contact.position.y = BASE - 5.45;
  scene.add(contact);
  // The strip itself, and the warm light it leaves on the floor.
  const bar = add(
    root,
    new BoxGeometry(FACE - 3, 0.5, 0.5),
    new MeshBasicMaterial({ color: new Color("#ffc37a").multiplyScalar(2.6) }),
    0,
    mid + H / 2 - 0.35,
    FRONT + 0.9,
  );
  bar.castShadow = bar.receiveShadow = false;
  const pool = document.createElement("canvas");
  pool.width = pool.height = 256;
  {
    const g = pool.getContext("2d")!,
      f = g.createRadialGradient(128, 128, 0, 128, 128, 128);
    f.addColorStop(0, "rgba(255,176,92,0.55)");
    f.addColorStop(0.45, "rgba(255,164,78,0.2)");
    f.addColorStop(1, "rgba(255,160,70,0)");
    g.fillStyle = f;
    g.fillRect(0, 0, 256, 256);
  }
  const lit = new Mesh(
    new PlaneGeometry(W * 2, D * 1.7),
    new MeshBasicMaterial({
      map: new CanvasTexture(pool),
      transparent: true,
      opacity: 0.8,
      depthWrite: false,
    }),
  );
  lit.rotation.x = -Math.PI / 2;
  lit.position.set(0, BASE - 5.42, D / 2 + 8);
  scene.add(lit);
  lit.visible = bar.visible = false;
  // A soft shadow for the machine that is out, on its own layer.
  const under = new Mesh(
    new PlaneGeometry(1, 1),
    new MeshBasicMaterial({
      map: blob,
      transparent: true,
      opacity: 0,
      depthWrite: false,
    }),
  );
  under.rotation.x = -Math.PI / 2;
  under.layers.set(1);
  scene.add(under);

  // ---- Live state
  const off = new Set<string>(),
    down = new Set<string>();
  const extras: string[] = [];
  function blank(slot: number, x: number) {
    const g = new Group();
    g.position.set(x, at(slot, 1), FRONT);
    add(
      g,
      sheet(FACE / 2 - 0.15, U - 0.1, 0.25, slots(18, 1.05, 0.5, 2.9)),
      panel,
    );
    screw(g, Math.sign(x) * (FACE / 4 - 0.93), 0);
    bake(g);
    root.add(g);
    return g;
  }
  const blanks = new Map<string, Group>();
  function setRack(rack: Rack, live: boolean) {
    const known = new Set(["zeus", "athena", "hermes", "iris", "pve"]);
    const hosts = new Set(
      rack.machines.filter((m) => m.kind === "host").map((m) => m.name),
    );
    const boxes = rack.machines.filter(
      (m) => !(m.kind !== "host" && m.host && hosts.has(m.host)),
    );
    const names = new Set(boxes.map((m) => shownName(m.name)));
    known.forEach((name) => (units.get(name)!.pivot.visible = names.has(name)));
    // Newcomers take the free slots: two above the mini PCs, two above Proxmox.
    for (const m of boxes) {
      const name = shownName(m.name);
      if (known.has(name) || units.has(name) || extras.length >= 4) continue;
      const slot = extras.length < 2 ? 10 : 4,
        x = (extras.length % 2 ? 1 : -1) * (FACE / 4),
        key = `${slot}${Math.sign(x)}`;
      spareVents[slot === 10 ? 0 : 1].visible = false;
      blanks.get(key)?.removeFromParent();
      bake(mini(name, x, slot, 6 + extras.length * 2));
      extras.push(name);
      if (extras.length % 2) blanks.set(`${slot}1`, blank(slot, FACE / 4));
    }
    extras.forEach(
      (name) => (units.get(name)!.pivot.visible = names.has(name)),
    );
    down.clear();
    boxes.forEach((m) => !m.up && down.add(shownName(m.name)));
    const nodes = rack.machines.filter((m) => m.kind === "node");
    nodeRows = nodes.map((m) => ({
      name: m.name,
      up: m.up,
      role: m.role === "Control plane" ? "control-plane" : "worker",
    }));
    status = {
      live,
      healthy: rack.state !== "degraded",
      total: nodes.length,
      up: nodes.filter((m) => m.up).length,
      pods: nodes.reduce((sum, m) => sum + (m.pods ?? 0), 0),
    };
    paintPhone();
    paintLaptop();
    shareLight();
  }

  root.children.forEach((child) => bake(child));
  bake(root);

  // ---- Movement
  const veilScene = new Scene(),
    veilCamera = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
  // Fades what is behind, by taking away its opacity, so the page shows through.
  const veil = new MeshBasicMaterial({
    color: "#000",
    transparent: true,
    opacity: 0,
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
    blending: CustomBlending,
    blendSrc: ZeroFactor,
    blendDst: SrcAlphaFactor,
    blendSrcAlpha: ZeroFactor,
    blendDstAlpha: SrcAlphaFactor,
  });
  veilScene.add(new Mesh(new PlaneGeometry(2, 2), veil));
  let isOpen = !!options.open,
    selected: string | null = null,
    hovered: string | null = null,
    peeked: string | null = null;
  let swing = isOpen ? 1 : 0,
    trip = -1,
    target = "",
    time = 0,
    first = true;
  const turn = {
    rack: 0,
    rackAt: 0,
    tip: 0,
    tipAt: 0,
    unit: 0,
    unitAt: 0,
    pitch: 0,
    pitchAt: 0,
  };
  const speed = { rackAt: 0, tipAt: 0, unitAt: 0, pitchAt: 0 };
  const lean = { x: 0, y: 0 },
    leanTo = { x: 0, y: 0 };
  const look = new Vector3(0, mid + 2, 0),
    eye = new Vector3(),
    goal = new Vector3(),
    goalEye = new Vector3(),
    stage = new Vector3(),
    v = new Vector3();
  // A slow computer gets fewer pixels and smaller shadows instead of a slideshow.
  let slow = false,
    pace = 0.016,
    counted = 0;
  function watch(gap: number) {
    if (slow || gap > 0.4 || ++counted < 30) return;
    pace += (gap - pace) * 0.05;
    if (pace < 0.03) return;
    slow = true;
    for (const { light } of [key, side, sky]) {
      light.shadow.mapSize.setScalar(1024);
      light.shadow.map?.dispose();
      light.shadow.map = null;
    }
    resize();
  }
  const sharp = new Vector3();
  let still = 0,
    ticks = 0,
    count = 0, // samples in the average
    ready = 0; // how much of the finished picture shows
  /** Something on a screen changed: work it in without starting over. */
  const refresh = () => (todo = 400);
  const settle = (at: number, to: number, share: number, close = 0.0004) =>
    Math.abs(to - at) < close ? to : at + (to - at) * share;
  // Lays down depth only, and wipes whatever lights it covers.
  const mask = new MeshBasicMaterial({
    color: "#000",
    opacity: 0,
    blending: NoBlending,
    side: DoubleSide,
  });
  /** The still parts: the rack, and the machine that is out in front of it. */
  function picture(focus: number, n: number) {
    renderer.setRenderTarget(developer.frame);
    renderer.clear();
    if (focus < 1) {
      camera.layers.set(0);
      light3(centre, 92, n);
      renderer.render(scene, camera);
    }
    if (focus > 0) {
      renderer.render(veilScene, veilCamera);
      renderer.clearDepth();
      camera.layers.set(1);
      light3(stage, radius * 1.7, n);
      renderer.render(scene, camera);
    }
  }
  /** Lights, fans and data on the move, hidden correctly by the still parts. */
  function lively(focus: number) {
    renderer.setRenderTarget(developer.frame);
    renderer.clear();
    light3(centre, 92, 0);
    renderer.shadowMap.needsUpdate = false;
    const pass = (layer: number) => {
      pane.visible = false;
      scene.overrideMaterial = mask;
      camera.layers.set(layer);
      renderer.render(scene, camera);
      scene.overrideMaterial = null;
      pane.visible = true;
      camera.layers.set(layer + 2);
      renderer.render(scene, camera);
    };
    if (focus < 1) pass(0);
    if (focus > 0) {
      renderer.render(veilScene, veilCamera);
      renderer.clearDepth();
      pass(1);
    }
  }
  const wasEye = new Vector3(),
    wasLook = new Vector3(),
    centre = new Vector3(0, mid, 0);
  let radius = 14,
    wide = isOpen ? 116 : 90;
  const smooth = (x: number) => {
    const c = MathUtils.clamp(x, 0, 1);
    return c * c * (3 - 2 * c);
  };
  const setLayer = (u: Unit, layer: number) =>
    u.pivot.traverse((o) => o.layers.set(layer + (o.userData.live ? 2 : 0)));
  function resize() {
    const { clientWidth: w, clientHeight: h } = canvas;
    if (!w || !h) return;
    renderer.setPixelRatio(Math.min(slow ? 1 : 2, devicePixelRatio));
    renderer.setSize(w, h, false);
    // A new size starts from an empty picture, so never fade from the old one.
    developer.resize(renderer.domElement.width, renderer.domElement.height);
    still = count = ready = 0;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }
  function step(dt: number) {
    time += dt;
    const snap = first || !!options.reduced;
    const ease = (rate: number) => (snap ? 1 : 1 - Math.exp(-dt * rate));
    const goalSwing = isOpen ? 1 : 0;
    if (Math.abs(goalSwing - swing) > 0.0005) {
      swing += (goalSwing - swing) * ease(3);
      still = 0;
    }
    door.rotation.y = -swing * 2.3;

    // Springs: they arrive a touch too far, then settle, as a real thing would.
    const spring = (
      at: "rackAt" | "tipAt" | "unitAt" | "pitchAt",
      to: number,
    ) => {
      if (snap) return void (turn[at] = to);
      const gap = to - turn[at];
      speed[at] += (gap * 85 - speed[at] * 13) * dt;
      if (Math.abs(gap) < 0.0004 && Math.abs(speed[at]) < 0.004) {
        turn[at] = to;
        speed[at] = 0;
      } else turn[at] += speed[at] * dt;
    };
    spring("rackAt", turn.rack);
    spring("tipAt", turn.tip);
    spring("unitAt", turn.unit);
    spring("pitchAt", turn.pitch);
    // It leans a little towards the pointer.
    lean.x = settle(lean.x, leanTo.x, ease(4), 0.0008);
    lean.y = settle(lean.y, leanTo.y, ease(4), 0.0008);
    const a = 0.42 + turn.rackAt + lean.x * 0.07;
    const chosen = selected ? units.get(selected) : null;
    if (chosen) radius = settle(radius, chosen.radius, ease(6), 0.004);
    stage
      .set(Math.sin(a), 0, Math.cos(a))
      .multiplyScalar(62 + radius)
      .add(v.set(0, mid, 0));

    let focus = 0;
    units.forEach((u, name) => {
      const before = u.p;
      const to = selected === name ? 1 : 0;
      u.p = snap
        ? to
        : MathUtils.clamp(
            u.p + (to > u.p ? 1 : -1) * (dt / 1.15),
            Math.min(u.p, to),
            Math.max(u.p, to),
          );
      const nudgeTo =
        !selected && (hovered === name || peeked === name) ? 1 : 0;
      const nudged = nudgeTo !== u.nudge;
      u.nudge = settle(u.nudge, nudgeTo, ease(9), 0.002);
      const slide = smooth(u.p / 0.45),
        lift = smooth((u.p - 0.28) / 0.72);
      const bay = drawers.get(name);
      if (bay)
        bay.group.position.z =
          FRONT +
          bay.reach * slide +
          (bay.reach ? u.nudge * (peeked === name ? 9 : 2.5) : 0);
      u.pivot.position.copy(u.rest);
      if (!bay?.reach) u.pivot.position.z += u.nudge * 1.2;
      u.pivot.position.lerp(v.copy(stage).sub(u.home.position), lift);
      u.pivot.rotation.set(
        MathUtils.lerp(
          u.tilt.x,
          u.pose[1] + turn.pitchAt - lean.y * 0.09,
          lift,
        ),
        MathUtils.lerp(
          u.tilt.y,
          a - u.pose[0] + turn.unitAt + lean.x * 0.13,
          lift,
        ),
        0,
      );
      if (lift > 0 !== u.lift > 0) setLayer(u, lift > 0 ? 1 : 0);
      u.lift = lift;
      focus = Math.max(focus, lift);
      if (u.p !== before || nudged) still = 0;
      if (name === "hermes") {
        lidHinge.rotation.x = -smooth((u.p - 0.55) / 0.45) * 1.92;
        lapGlow.emissiveIntensity = smooth((u.p - 0.8) / 0.2) * 0.9;
      }
      if (name === "iris") piLid.position.y = smooth((u.p - 0.65) / 0.35) * 2.6;
    });
    // Leads come unplugged from whatever is moving.
    const loose = (name: string) =>
      1 - MathUtils.clamp(units.get(name)!.p * 6, 0, 1);
    cables.forEach(({ material }, name) => {
      material.opacity = Math.min(
        loose("switch"),
        ends[name] ? loose(name) : 1,
      );
    });
    const charge = loose("phone");
    (phoneLead.material as MeshStandardMaterial).opacity = (
      phonePlug.material as MeshStandardMaterial
    ).opacity = charge;
    (piLead.material as MeshStandardMaterial).opacity = loose("iris");

    // Link lights flicker with traffic: on most of the time, never regular.
    leds.forEach(({ mesh, rate, name }, i) => {
      const on = !off.has(name) && !down.has(name),
        beat =
          Math.sin(Math.floor(time * rate + i * 0.37) * 78.233 + i * 12.9898) *
          43758.5453,
        lit = !rate || options.reduced || beat - Math.floor(beat) > 0.38;
      (mesh.material as MeshStandardMaterial).emissiveIntensity = !on
        ? 0
        : lit
          ? 2.2
          : 0.06;
    });
    if (!options.reduced && !down.has("pve")) {
      spin.rotation.y -= dt * 9;
      fans.forEach((f) => (f.rotation.z -= dt * 7));
    }
    if (trip >= 0) {
      trip += dt / 1.1;
      const c = cables.get(target)?.curve;
      if (trip >= 1 || !c) {
        trip = -1;
        packet.visible = false;
      } else {
        packet.visible = true;
        c.getPointAt(trip, packet.position);
        packet.quaternion.setFromUnitVectors(
          v.set(0, 1, 0),
          c.getTangentAt(trip),
        );
      }
    }
    if (minute !== clock()) paintPhone();

    // Camera: the whole rack, or the machine that is out.
    const tan = Math.tan(MathUtils.degToRad(camera.fov / 2));
    wide = settle(wide, isOpen ? 116 : 90, ease(3), 0.02);
    const spread = MathUtils.lerp(
      wide,
      88,
      smooth(Math.abs(turn.rackAt) / 1.2),
    );
    const far = Math.max(
      (isOpen ? 88 : 98) / (2 * tan),
      spread / (2 * tan * camera.aspect),
    );
    goal.set(
      (isOpen ? -8 : 0) * Math.max(0, Math.cos(turn.rackAt)),
      mid + 0.5,
      4 * Math.max(0, Math.cos(turn.rackAt)),
    );
    const e = 0.16 + turn.tipAt + lean.y * 0.035;
    goalEye
      .set(Math.sin(a) * Math.cos(e), Math.sin(e), Math.cos(a) * Math.cos(e))
      .multiplyScalar(far)
      .add(goal);
    const near = (radius * 2.35) / (2 * tan * Math.min(1, camera.aspect));
    v.set(Math.sin(a) * 0.985, 0.17, Math.cos(a) * 0.985)
      .multiplyScalar(near)
      .add(stage);
    goal.lerp(stage, focus);
    goalEye.lerp(v, focus);
    const m = ease(14);
    first = false;
    look.lerp(goal, m);
    eye.lerp(goalEye, m);
    if (look.distanceTo(goal) + eye.distanceTo(goalEye) < 0.03) {
      look.copy(goal);
      eye.copy(goalEye);
    }
    camera.position.copy(eye);
    camera.lookAt(look);

    if (
      Math.abs(turn.rack - turn.rackAt) +
        Math.abs(turn.tip - turn.tipAt) +
        Math.abs(turn.unit - turn.unitAt) +
        Math.abs(turn.pitch - turn.pitchAt) >
        0.0006 ||
      wasEye.distanceToSquared(eye) + wasLook.distanceToSquared(look) > 0.0001
    )
      still = 0;
    wasEye.copy(eye);
    wasLook.copy(look);
    still++;
    const moving = still < 5 || (ready > 0 && !count);
    if ((coarse || slow) && !moving && count > 256 && !todo && ++ticks % 2)
      return;
    if (focus > 0) {
      under.position.copy(stage).setY(stage.y - radius * 0.62);
      under.scale.setScalar(radius * 3.1);
      (under.material as MeshBasicMaterial).opacity =
        smooth(focus * 2 - 1) * 0.2;
      veil.opacity = 1 - smooth((focus - 0.2) / 0.7);
    }
    if (moving) {
      count = 0;
      ready = Math.max(0, ready - dt / 0.22);
      camera.clearViewOffset();
      picture(focus, 0);
      developer.keep();
    } else {
      if (count < 256 || todo > 0) {
        const n = ++count,
          { width: pw, height: ph } = developer.frame,
          [jx, jy] = sample(n + 13);
        camera.setViewOffset(pw, ph, jx - 0.5, jy - 0.5, pw, ph);
        // A real lens: only what is at the right distance is perfectly sharp.
        const [la, lr] = sample(n + 211);
        const open =
          Math.sqrt(lr) *
          eye.distanceTo(look) *
          MathUtils.lerp(0.0035, 0.003, focus);
        sharp.copy(look).lerp(eye, MathUtils.lerp(0.075, 0.09, focus));
        v.set(Math.cos(la * Math.PI * 2), Math.sin(la * Math.PI * 2), 0)
          .multiplyScalar(open)
          .applyQuaternion(camera.quaternion);
        camera.position.add(v);
        camera.lookAt(sharp);
        picture(focus, n);
        developer.add(Math.max(1 / n, todo > 0 ? 1 / 80 : 0));
        if (todo > 0) todo--;
        camera.position.copy(eye);
        camera.lookAt(look);
        camera.clearViewOffset();
      }
      if (count >= 48) ready = Math.min(1, ready + dt / 0.7);
    }
    lively(focus);
    developer.present(ready);
  }
  function shareLight() {
    scene.traverse((o) => {
      const m = (o as Mesh).material as MeshStandardMaterial | undefined;
      if (m?.isMeshStandardMaterial && !m.defines!.IBL_SHARE) {
        m.defines!.IBL_SHARE = SHARE;
        m.needsUpdate = true;
      }
    });
  }
  // Fans turn on their own layer, so they are always sharp and at one speed.
  [...fans, spin].forEach((g) =>
    g.traverse((o) => {
      o.userData.live = true;
      o.layers.set(2);
      o.castShadow = o.receiveShadow = false;
    }),
  );
  packet.layers.set(2);
  shareLight();
  resize();
  paintPhone();
  paintLaptop();
  void Promise.all([
    document.fonts.load('600 40px "Geist Variable"'),
    document.fonts.load('500 40px "Geist Mono Variable"'),
  ]).then(() => {
    paintPhone();
    paintLaptop();
  });
  let running = false,
    last = 0;
  const loop = (n: number) => {
    if (!running) return;
    watch((n - last) / 1000);
    step(Math.min(0.05, (n - last) / 1000 || 0));
    last = n;
    requestAnimationFrame(loop);
  };

  // ---- Pointer: drag to turn, click to take out
  const ray = new Raycaster(),
    spot = new Vector2();
  ray.layers.enableAll();
  function aim(e: PointerEvent) {
    const r = canvas.getBoundingClientRect();
    spot.set(
      ((e.clientX - r.left) / r.width) * 2 - 1,
      1 - ((e.clientY - r.top) / r.height) * 2,
    );
  }
  function hit(e: PointerEvent) {
    aim(e);
    ray.setFromCamera(spot, camera);
    const pool = selected ? [units.get(selected)!.pivot] : root.children;
    for (const { object } of ray.intersectObjects(pool, true)) {
      let o: Object3D | null = object,
        shown = true;
      let name: string | null = null;
      while (o) {
        shown &&= o.visible;
        if (o === door) name = "door";
        name ??= (o.userData.name as string) ?? null;
        o = o.parent;
      }
      if (!shown) continue;
      if (name === "door" && isOpen) continue;
      if (name && name !== "door" && !units.get(name)?.pivot.visible)
        return null;
      return name;
    }
    return null;
  }
  let press: {
    x: number;
    y: number;
    moved: boolean;
    vx: number;
    at: number;
  } | null = null;
  const hover = (name: string | null) => {
    if (name === hovered) return;
    hovered = name;
    canvas.style.cursor = name && !selected ? "pointer" : "grab";
    options.onHover?.(name);
  };
  canvas.style.cursor = "grab";
  canvas.addEventListener("pointerdown", (e) => {
    press = {
      x: e.clientX,
      y: e.clientY,
      moved: false,
      vx: 0,
      at: e.timeStamp,
    };
    canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener("pointermove", (e) => {
    if (!press) {
      if (e.pointerType !== "mouse") return;
      aim(e);
      hover(selected ? null : hit(e));
      leanTo.x = -spot.x;
      leanTo.y = spot.y;
      return;
    }
    const dx = e.clientX - press.x,
      dy = e.clientY - press.y;
    if (!press.moved && Math.hypot(dx, dy) < 6) return;
    if (!press.moved) {
      press.moved = true;
      hover(null);
      options.onTouch?.();
      canvas.style.cursor = "grabbing";
    }
    // Pixels per millisecond, smoothed.
    press.vx += (dx / Math.max(1, e.timeStamp - press.at) - press.vx) * 0.35;
    press.at = e.timeStamp;
    press.x = e.clientX;
    press.y = e.clientY;
    if (selected) {
      turn.unit += dx * 0.011;
      turn.pitch = MathUtils.clamp(turn.pitch + dy * 0.008, -1.1, 1.1);
    } else {
      turn.rack -= dx * 0.008;
      turn.tip = MathUtils.clamp(turn.tip + dy * 0.005, -0.12, 0.6);
    }
  });
  const release = (e: PointerEvent) => {
    const tap = press && !press.moved && e.type === "pointerup";
    // Let go while moving and it carries on for a moment.
    if (press?.moved && !options.reduced && e.timeStamp - press.at < 60) {
      if (selected) turn.unit += MathUtils.clamp(press.vx * 1.9, -2.4, 2.4);
      else turn.rack -= MathUtils.clamp(press.vx * 1.1, -1.2, 1.2);
    }
    press = null;
    canvas.style.cursor = "grab";
    if (!tap) return;
    options.onTouch?.();
    const name = hit(e);
    if (selected) {
      if (!name) options.onPick?.(null);
      return;
    }
    if (!isOpen) {
      isOpen = true;
      if (!name || name === "door") return;
    }
    if (name && name !== "door") options.onPick?.(name);
  };
  canvas.addEventListener("pointerup", release);
  canvas.addEventListener("pointercancel", release);
  canvas.addEventListener("pointerleave", () => {
    leanTo.x = leanTo.y = 0;
    if (!press) hover(null);
  });

  return {
    open(on) {
      isOpen = on;
    },
    select(name) {
      if (name && !units.get(name)?.pivot.visible) name = null;
      if (name === selected) return;
      selected = name;
      turn.unit = turn.pitch = 0;
      turn.unitAt = name && !options.reduced ? -0.9 : 0;
      turn.pitchAt = 0;
      speed.unitAt = speed.pitchAt = 0;
      hover(null);
      peeked = null;
      if (name) {
        isOpen = true;
        turn.rack -= Math.round(turn.rack / (Math.PI * 2)) * Math.PI * 2;
        turn.rackAt =
          MathUtils.euclideanModulo(turn.rackAt + Math.PI, Math.PI * 2) -
          Math.PI;
        turn.rack = 0;
        turn.tip = 0;
      }
    },
    setRack,
    night(on) {
      if (on === dark) return;
      dark = on;
      scene.environmentIntensity = on ? 0.42 : 1.3;
      contact.visible = !on;
      lit.visible = bar.visible = on;
      still = 0;
    },
    setOff(names) {
      refresh();
      off.clear();
      names.forEach((name) => off.add(name));
    },
    send(name) {
      target = name;
      trip = 0;
    },
    anchor(name) {
      const u = units.get(name);
      if (!u || !u.pivot.visible) return null;
      u.pivot.getWorldPosition(v);
      v.z += u.front ? Math.abs(u.rest.z) : 0;
      v.project(camera);
      return {
        x: ((v.x + 1) / 2) * canvas.clientWidth,
        y: ((1 - v.y) / 2) * canvas.clientHeight,
      };
    },
    peek(name) {
      peeked = name;
    },
    setRunning(on) {
      if (on === running) return;
      running = on;
      if (on) {
        last = performance.now();
        requestAnimationFrame(loop);
      }
    },
    resize() {
      resize();
      if (!running) step(0);
    },
    has: (name) => !!units.get(name)?.pivot.visible,
  };
}
