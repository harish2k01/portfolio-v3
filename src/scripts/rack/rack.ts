// The homelab rack. Units are centimetres; one rack unit is 4.445.
import {
  ACESFilmicToneMapping,
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  CatmullRomCurve3,
  Color,
  CylinderGeometry,
  DirectionalLight,
  ExtrudeGeometry,
  Group,
  HemisphereLight,
  LatheGeometry,
  SphereGeometry,
  SplineCurve,
  SpotLight,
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
  Scene,
  ShaderMaterial,
  ShadowMaterial,
  ShaderChunk,
  ShapeGeometry,
  Shape,
  SrcAlphaFactor,
  SRGBColorSpace,
  TubeGeometry,
  Vector2,
  Vector3,
  WebGLRenderer,
  ZeroFactor,
  type Light,
  type Material,
} from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { breathe, steps } from "../breathe";
import { programsReady } from "../again";
import { sendTextures } from "../warm";
import { createDeveloper, sample } from "./develop";
import type { Machine3D, Models } from "./models";
import { clock, drawFace, type FaceStatus } from "./face";
import { MASK, outline } from "./outline";
import { pointQuickly } from "./pointing";
import { realSize, tape } from "./surfaces";
import { createTerminal } from "./terminal";
import { softly } from "../soft";
import { shownName } from "../../lib/names";
import type { Rack } from "../../lib/rack";

// Most soft light comes from the lamps below, which cast shadows. Only a share
// of it comes from the surroundings, which cannot.
const SHARE = "0.3";
ShaderChunk.lights_fragment_maps = ShaderChunk.lights_fragment_maps.replace(
  "irradiance += getIBLIrradiance( geometryNormal );",
  "#ifndef IBL_SHARE\n#define IBL_SHARE 1.0\n#endif\nirradiance += getIBLIrradiance( geometryNormal ) * IBL_SHARE;",
);
// Shadows are too coarse for the gaps between keys or fins, so the baked shade
// also dims the lamps there.
ShaderChunk.aomap_fragment = ShaderChunk.aomap_fragment.replace(
  "#if defined( USE_CLEARCOAT )",
  "float crevice = mix( 1.0, ambientOcclusion, 0.6 );\n\treflectedLight.directDiffuse *= crevice;\n\treflectedLight.directSpecular *= crevice;\n\t#if defined( USE_CLEARCOAT )",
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
  /** For phones and tablets: every picture is drawn once, straight to the
      screen, instead of being developed out of many. */
  plain?: boolean;
  onPick?: (name: string | null) => void;
  onHover?: (name: string | null) => void;
  /** The shelf with the Pi and the phone went out or in. */
  onShelf?: (out: boolean) => void;
  onTouch?: () => void;
}
export interface RackModel {
  select(name: string | null): void;
  open(on: boolean): void;
  setRack(rack: Rack, live: boolean): void;
  night(on: boolean): Promise<void>;
  /** Where a machine is on the canvas, in CSS pixels. */
  anchor(name: string): { x: number; y: number } | null;
  peek(name: string | null): void;
  shelf(out: boolean): void;
  prepare(): Promise<void>;
  /** Turns the rack a little further, in radians, as the page scrolls. */
  turn(by: number): void;
  /** Skips the rest of the assembly. */
  finish(): void;
  setRunning(on: boolean): void;
  resize(): void;
  has(name: string): boolean;
  /** How it is doing on this device, for the meter. */
  stats(): Record<string, string | number>;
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

/** Builds in stages, so the page keeps moving meanwhile. */
export async function createRack(
  canvas: HTMLCanvasElement,
  models: Models,
  options: RackOptions,
): Promise<RackModel> {
  const renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(2, devicePixelRatio));
  renderer.autoClear = false;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.autoUpdate = false;
  renderer.shadowMap.type = PCFShadowMap;
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;
  renderer.info.autoReset = !options.plain; // A frame is several drawings.
  const scene = new Scene();
  const camera = new PerspectiveCamera(20, 1, 10, 1600);

  // The surroundings: a real photo studio, seen in every reflection.
  const plain = !!options.plain;
  if (plain) scene.environment = models.studio;
  else {
    const pmrem = new PMREMGenerator(renderer);
    scene.environment = pmrem.fromEquirectangular(models.studio).texture;
    pmrem.dispose();
  }
  const DAY = 1.0,
    NIGHT = 0.3;
  scene.environmentIntensity = DAY;
  // Two large soft boxes and the room itself. Their positions wander over the
  // whole box while the picture develops.
  const coarse = matchMedia("(pointer: coarse)").matches;
  type Rig = Record<"key" | "side" | "sky", ReturnType<typeof lamp>> & {
    bulb: SpotLight;
    /** What the shadows were last drawn for, and which are still to come. */
    drawn: string;
    due: Set<DirectionalLight | SpotLight>;
  };
  const lamp = (
    layer: number | null,
    color: string,
    power: number,
    home: [number, number, number],
    size: number,
  ) => {
    const light = new DirectionalLight(color, power);
    light.castShadow = true;
    light.shadow.mapSize.setScalar(coarse || plain ? 1024 : 2048);
    light.shadow.radius = 5;
    light.shadow.bias = -0.0005;
    light.shadow.normalBias = 0.1;
    light.shadow.camera.near = 10;
    light.shadow.camera.far = 440;
    reach(light, layer);
    scene.add(light, light.target);
    return { light, home: new Vector3(...home), size, power };
  };
  const SKY = 3.1;
  const shade = new ShadowMaterial({ opacity: 0.36 });
  const hemi = new HemisphereLight("#f7faff", "#c9c7c2", SKY * 0.36);
  hemi.layers.enableAll();
  scene.add(hemi);
  // Night: the lamp over the rack is nearly the only light.
  let dark = false;
  const LAMP = { y: BASE + H + 13, z: FRONT + 22, power: 25000 };
  function hang(layer: number | null) {
    const bulb = new SpotLight("#ffb566", 0, 0, 0.95, 1, 1.9);
    bulb.castShadow = true;
    bulb.shadow.mapSize.setScalar(coarse || plain ? 1024 : 2048);
    bulb.shadow.radius = 5;
    bulb.shadow.bias = -0.0004;
    bulb.shadow.normalBias = 0.1;
    bulb.shadow.camera.near = 6;
    bulb.shadow.camera.far = 220;
    bulb.visible = false;
    reach(bulb, layer);
    scene.add(bulb, bulb.target);
    return bulb;
  }
  const rig = (layer: number | null): Rig => ({
    key: lamp(layer, "#fff6ea", 1.75, [-70, 125, 165], 46),
    side: lamp(layer, "#eef4ff", 0.95, [130, 95, 135], 40),
    sky: lamp(layer, "#f7faff", 0, [0, 200, 0], 0),
    bulb: hang(layer),
    drawn: "",
    due: new Set(),
  });
  // Without developing, the rack and the machine in front of it have lamps of
  // their own, so the shadows of one can stay while the other moves.
  const rigs = plain ? [rig(0), rig(1)] : [rig(null)];
  let { key, side, sky, bulb } = rigs[0];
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
    const wide = extent > 60;
    bulb.visible = dark;
    bulb.intensity = wide ? LAMP.power : extent ** 2 * 44;
    bulb.angle = wide ? 0.95 : 0.6;
    bulb.position.set(
      0,
      wide ? LAMP.y + 3 : extent * 2.6,
      wide ? LAMP.z : extent * 1.7,
    );
    if (n)
      bulb.position.add(
        shift.set((a - 0.5) * extent * 0.07, 0, (d - 0.5) * extent * 0.07),
      );
    if (wide) bulb.target.position.set(0, 12, FRONT);
    else {
      bulb.position.applyAxisAngle(UP, camera.rotation.y).add(centre);
      bulb.target.position.copy(centre);
    }
    bulb.target.updateMatrixWorld();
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
    // The rack's shadows only change with its pose, not with the camera.
    const now = wide && !n ? `${pose} ${dark}` : "";
    if (plain) return;
    renderer.shadowMap.needsUpdate = !now || now !== shaded;
    shaded = now;
  }
  // The plain version draws a shadow only when what casts it has moved.
  const blind = new PerspectiveCamera(1, 1, 0.1, 0.2);
  blind.position.y = 1e5;
  /** Draws the shadows, and nothing else, for what is on this layer. */
  function castShadows(layer: number, now: string, all: boolean) {
    const mine = rigs[layer];
    if (now !== mine.drawn) {
      // The first time, and by another light, nothing old may be seen.
      if (!mine.drawn) all = true;
      mine.drawn = now;
      for (const { light } of [key, side, sky]) mine.due.add(light);
      if (dark) mine.due.add(bulb);
    }
    if (!mine.due.size) return;
    // One lamp at a time is enough for the large rack: nobody sees the others
    // follow a moment later.
    for (const light of mine.due) {
      light.shadow.needsUpdate = true;
      mine.due.delete(light);
      if (!all) break;
    }
    renderer.shadowMap.needsUpdate = true;
    blind.layers.set(MASK + layer);
    renderer.render(scene, blind);
  }
  /** From here on, the lamps are those of the rack or those of the machine. */
  const use = (layer: number) => ({ key, side, sky, bulb } = rigs[layer]);
  /** Which layers a lamp shines on. */
  function reach(light: DirectionalLight | SpotLight, layer: number | null) {
    light.layers.enableAll();
    if (layer === null) return;
    light.layers.set(layer);
    light.layers.enable(MASK + layer);
    light.shadow.autoUpdate = false;
  }
  let pose = 0, // changes whenever anything in the rack moves
    shaded = ""; // the pose the shadows were last drawn for
  const shift = new Vector3(),
    UP = new Vector3(0, 1, 0);
  const developer = plain ? null! : createDeveloper(renderer);

  const { grain, worn: wear } = models;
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
  const hole = new MeshStandardMaterial({ color: "#020203", roughness: 1 });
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

  /** Called between the large pieces, so none of them holds up the page. */
  const pause = steps();
  await breathe();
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

  await breathe();
  // ---- Equipment
  const drawers = new Map<string, { group: Group; reach: number }>();
  const SHELF_REACH = 15;
  const bayOf = (name: string) =>
    drawers.get(name === "iris" ? "shelf" : name)!;
  const leds: { mesh: Mesh; rate: number; name: string; link?: string }[] = [];
  let building = "";
  /** Turns on one of a machine's lamps; with a rate, it flickers. */
  function lamp2(from: Machine3D, key: string, rate: number, link?: string) {
    const mesh = from.lamps[key];
    if (!mesh) return;
    const m = mesh.material as MeshStandardMaterial;
    if (!m.emissive.getHex()) m.emissive.set("#1fdc5c");
    m.color.set("#050505");
    mesh.userData.live = true;
    mesh.layers.set(2);
    leds.push({ mesh, rate, name: building, link });
  }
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
    /** How far it stands out of its place, in centimetres (or a share). */
    out: number;
    /** How far it has come out because its name is pointed at. */
    pop: number;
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
      out: 0,
      pop: 0,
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
  const ears = (p: Object3D) =>
    [-1, 1].forEach((s) => screw(p, s * (FACE / 2 - 0.85), 0));
  function vent(unit: number, size: number) {
    const g = new Group();
    g.position.set(0, at(unit, size), FRONT);
    const h = size * U - 0.1;
    add(g, sheet(FACE, h, 0.25, slots(38, 1.05, 0.5, h - 1.5)), panel);
    ears(g);
    g.userData.vent = true;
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
        p.moveTo(-8.05, -1.42);
        p.lineTo(-8.05, 1.4);
        p.lineTo(8.05, 1.4);
        p.lineTo(8.05, -1.42);
        p.closePath();
        return p;
      })(),
      ...slots(9, 1.1, 0.5, 2.6, -15.6),
      ...slots(9, 1.1, 0.5, 2.6, 15.6),
    ]),
    panel,
  );
  ears(sw);
  const swu = unit("switch", sw, new Vector3(0, 0, -4.8), 10, [0.5, 0.3], 0.3);
  const hub = models.take("switch");
  swu.add(hub.root);
  const order = [1, 0, 2, 5, 6]; // the port each cable goes into
  const PLUGGED = ["zeus", "hermes", "iris", "athena", "pve"];
  const ports = Array.from(
    { length: 8 },
    (_, i) => new Vector3((i - 3.5) * 1.66 + 0.9, -0.12, 0.2),
  );
  // Every port has two lamps. Only a cable lights them: one steady, one busy.
  ports.forEach((_, i) => {
    if (!order.includes(i)) return;
    const link = PLUGGED[order.indexOf(i)];
    lamp2(hub, `led_p${i}_l`, 0, link);
    lamp2(hub, `led_p${i}_r`, 6 + (i % 3) * 1.7, link);
  });
  lamp2(hub, "led_power", 0);

  /** A name on a strip from a label maker. */
  function label(
    p: Object3D,
    text: string,
    x: number,
    y: number,
    z: number,
    h = 0.8,
  ) {
    const m = decal(tape(text), h * 3.82, h);
    m.position.set(x, y, z);
    p.add(m);
  }
  // HP mini PCs, each in its own half-width tray. New nodes get the same body.
  function mini(name: string, x: number, slot: number, rate: number) {
    const w = FACE / 2 - 0.15;
    const g = drawer(name, slot, 1, 17, x);
    const p = new Path();
    p.moveTo(-9.05, -1.85);
    p.lineTo(-9.05, 1.8);
    p.lineTo(9.05, 1.8);
    p.lineTo(9.05, -1.85);
    p.closePath();
    add(g, sheet(w, U - 0.1, 0.25, [p]), panel);
    box(g, w - 1.6, 0.16, 20, panel, 0, -2.02, -10, 0.05);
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
    const desk = models.take("mini");
    u.add(desk.root);
    desk.parts[name === "zeus" ? "pro" : "elite"].visible = false;
    lamp2(desk, "led_power", 0);
    lamp2(desk, "led_work", rate);
    lamp2(desk, "led_back_l", 0);
    lamp2(desk, "led_back_r", rate * 0.8);
    return g;
  }
  await pause();
  mini("zeus", -FACE / 4, 9, 7);
  await pause();
  mini("athena", FACE / 4, 9, 8.5);

  // Laptop, closed, on a sliding shelf.
  const lap = drawer("hermes", 7.5, 1, 19);
  add(lap, sheet(FACE, 1.5, 0.25, []), panel, 0, -1.35, 0);
  [-1, 1].forEach((s) => screw(lap, s * (FACE / 2 - 0.85), -1.35));
  box(lap, 43, 0.25, 30, panel, 0, -0.85, -15, 0.05);
  const lu = unit(
    "hermes",
    lap,
    new Vector3(-2, 0.2, -11.5),
    25,
    [0.5, 0.16],
    0.4,
  );
  const pavilion = models.take("laptop");
  lu.add(pavilion.root);
  lamp2(pavilion, "led_disk", 6);
  lamp2(pavilion, "led_charge", 0);
  lamp2(pavilion, "led_work", 0);
  const tag = decal(tape("hermes"), 3.4, 0.9);
  tag.rotation.x = -Math.PI / 2;
  tag.position.set(-16.6, 0.43, -1.7);
  lu.add(tag);
  const lapLid = pavilion.parts.lid;
  const lapFace = document.createElement("canvas");
  const terminal = createTerminal(lapFace, !!options.reduced);
  const lapMap = new CanvasTexture(lapFace);
  lapMap.colorSpace = SRGBColorSpace;
  lapMap.anisotropy = 8;
  const lapGlow = new MeshStandardMaterial({
    color: "#000",
    roughness: 0.12,
    emissive: "#fff",
    emissiveMap: lapMap,
    emissiveIntensity: 0,
  });
  /** Screens are drawn with the lights: fresh in every frame. */
  const onScreen = (m: Mesh) => {
    m.userData.keep = m.userData.live = true;
    m.layers.set(2);
    m.raycast = () => {};
  };
  const lapScreen = new Mesh(new PlaneGeometry(33.9, 19.05), lapGlow);
  lapScreen.rotation.x = Math.PI / 2;
  lapScreen.position.set(0, -0.052, 12.7);
  onScreen(lapScreen);
  lapLid.add(lapScreen);
  const ht = print("hermes", 0.9);
  ht.position.set(-22.2, -1.36, 0.05);
  lap.add(ht);

  // Raspberry Pi in its red and white case.
  // It shares a sliding shelf with the phone, so that comes out first.
  const pi = drawer("shelf", 5, 2, SHELF_REACH);
  building = "iris";
  add(pi, sheet(FACE, 1.5, 0.25, []), panel, 0, -3.6, 0);
  [-1, 1].forEach((s) => screw(pi, s * (FACE / 2 - 0.85), -3.6));
  box(pi, 43, 0.25, 26, panel, 0, -2.95, -13, 0.05);
  const pic = unit(
    "iris",
    pi,
    new Vector3(-12.5, -1.2, -6),
    6.8,
    [0.62, 0.42],
    0.6,
    new Vector3(0, 0.22, 0),
    new Vector3(0, -1.6, 0),
  );
  const berry = models.take("pi");
  pic.add(berry.root);
  const piLid = berry.parts.lid;
  lamp2(berry, "led_pwr", 0);
  lamp2(berry, "led_act", 4);
  lamp2(berry, "led_card_pwr", 0);
  lamp2(berry, "led_card_act", 4);
  lamp2(berry, "led_eth_l", 0);
  lamp2(berry, "led_eth_r", 6);
  const it = print("iris", 0.9);
  it.position.set(-22.2, -3.61, 0.05);
  pi.add(it);

  // A Redmi Note 7 showing the cluster's health, on charge on its stand.
  const stand = models.take("stand");
  stand.root.position.set(8, 0.95, -5.5);
  stand.root.rotation.y = -0.16;
  stand.root.userData.name = "phone"; // Easier to hit than the thin phone.
  pi.add(stand.root);
  const phone = unit(
    "phone",
    pi,
    new Vector3(8, 0.95, -5.5),
    9.4,
    [0.16, 0.02],
    0.5,
    // Turned by -0.16, then leaning back by 0.2.
    new Vector3(-0.2025, -0.1563, 0.0315),
    new Vector3(),
  );
  phone.add(models.take("phone").root);
  let status: FaceStatus = {
    up: 0,
    total: 0,
    pods: 0,
    live: false,
    healthy: true,
  };
  const face = document.createElement("canvas");
  drawFace(face, status, "");
  const faceMap = new CanvasTexture(face);
  faceMap.colorSpace = SRGBColorSpace;
  faceMap.anisotropy = 8;
  let stale = false; // something small changed: the picture needs a new one
  let minute = "";
  function paintPhone() {
    minute = clock();
    drawFace(face, status, minute);
    faceMap.needsUpdate = true;
    stale = true;
  }
  /** A flat screen with rounded corners, and the picture across all of it. */
  function screenShape(w: number, h: number, r: number) {
    const s = new Shape(),
      [x, y] = [w / 2 - r, h / 2 - r];
    s.absarc(x, y, r, 0, Math.PI / 2);
    s.absarc(-x, y, r, Math.PI / 2, Math.PI);
    s.absarc(-x, -y, r, Math.PI, Math.PI * 1.5);
    s.absarc(x, -y, r, Math.PI * 1.5, Math.PI * 2);
    const g = new ShapeGeometry(s, 10),
      { position, uv } = g.attributes;
    for (let i = 0; i < position.count; i++)
      uv.setXY(i, position.getX(i) / w + 0.5, position.getY(i) / h + 0.5);
    return g;
  }
  const glow = new Mesh(
    screenShape(15.3, 7.09, 0.78),
    new MeshStandardMaterial({
      color: "#000",
      roughness: 0.08,
      emissive: "#fff",
      emissiveMap: faceMap,
      emissiveIntensity: 1,
    }),
  );
  glow.position.set(0.02, 0, 0.495);
  onScreen(glow);
  phone.add(glow);
  // Charger with a lead each for the phone and the Pi.
  const leads = new Group();
  leads.userData.soft = true;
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
      [-16.9, -1.72, -8.1],
      [-18.6, -1.78, -7.7],
      [-20.2, -2.2, -8.8],
      [-19.8, -2.6, -12.4],
      [-14, -2.6, -16],
      [0, -2.6, -16.6],
      [13, -2.6, -15.4],
      [16.8, -1.5, -13.4],
    ],
    "#1b1c1e",
    0.17,
  );
  const piPlug = box(
    leads,
    1.5,
    0.5,
    0.85,
    piLead.material as Material,
    -17.5,
    -1.75,
    -7.95,
    0.16,
  );
  piPlug.rotation.y = 0.22;
  piPlug.userData.keep = true;
  /** The plug end of a charging lead goes where its machine goes. */
  const follow = (cord: Mesh, plug: Mesh, u: Unit) => {
    const up = u.nudge * 0.35;
    if ((cord.userData.up ?? 0) === up) return;
    const place = cord.geometry.attributes.position;
    const rest = (cord.userData.rest ??= Float32Array.from(place.array));
    plug.position.y += up - (cord.userData.up ?? 0);
    cord.userData.up = up;
    // 91 rings of 11 points; the first ones move fully, the rest less and less.
    for (let i = 0; i < place.count; i++) {
      const t = Math.min(1, Math.floor(i / 11) / 34);
      place.setY(i, rest[i * 3 + 1] + up * (1 - t * t * (3 - 2 * t)));
    }
    place.needsUpdate = true;
  };

  await pause();
  const spareVents = [vent(10, 1)];
  await pause();
  spareVents.push(vent(4, 1));
  await pause();

  // Proxmox host: a four-unit case. Its lid stays behind when it slides out.
  const pveBay = drawer("pve", 0, 4, 38);
  const pve = unit("pve", pveBay, new Vector3(0, 0, -20), 33, [0.5, 0.62], 1);
  const tower = models.take("pve");
  pve.add(tower.root);
  const { spin, fan1, fan2 } = tower.parts;
  const fans = [fan1, fan2];
  const ph = 4 * U - 0.1;
  const lid = new Group();
  lid.position.copy(pveBay.position);
  root.add(lid);
  box(lid, 44, 0.3, 40, steel, 0, ph / 2 - 0.25, -20.6, 0.05);
  lamp2(tower, "led_power", 0);
  lamp2(tower, "led_disk", 5);
  lamp2(tower, "led_net", 7);
  lamp2(tower, "led_disk2", 9);
  lamp2(tower, "led_back_l", 0);
  lamp2(tower, "led_back_r", 8);
  label(pve, "pve", 16.4, -5.6, 0.18, 1.15);

  await pause();
  vent(8.5, 0.5);
  await pause();
  vent(7, 0.5);

  await breathe();
  // ---- Patch cables: switch port, down the side gap, then into the machine
  const world = (name: string, x: number, y: number, z: number) =>
    drawers
      .get(name)!
      .group.position.clone()
      .add(new Vector3(x, y, z));
  // The Pi and the laptop have ports you can see; the others plug in at the back.
  const ends: Record<string, [number, number, number][]> = {
    iris: [
      [-24.4, -2.2, -5],
      [-21.8, -2.45, -0.6],
      [-17, -2.4, 2.4],
      [-13.6, -1.9, 3.1],
      [-12.7, -1.35, 1.7],
      [-13.2, -1.27, -0.7],
    ],
    hermes: [
      [-25.4, 0.5, -8],
      [-24.2, 0.05, -15.4],
      [-22.2, 0, -17.1],
      [-19.7, 0, -17.2],
    ],
  };
  const cableInfo = [
    { name: "zeus", y: -0.2, color: "#d9d9d6", side: -1 },
    { name: "hermes", y: 0.9, color: "#d9d9d6", side: -1 },
    { name: "iris", y: -1.4, color: "#d2a419", side: -1 },
    { name: "athena", y: -0.2, color: "#d9d9d6", side: 1 },
    { name: "pve", y: 6.9, color: "#d9d9d6", side: 1 },
  ];
  interface Cable {
    shape(head: number, tail: number, lift: number): void;
    grow(share: number): void;
    material: MeshStandardMaterial;
    /** The line it follows right now. */
    line(): CatmullRomCurve3;
  }
  const cables = new Map<string, Cable>();
  cableInfo.forEach((cable, i) => {
    const from = world("switch", ports[order[i]].x, ports[order[i]].y, 0.2);
    const home = bayOf(cable.name).group.position.clone();
    const y = home.y + cable.y;
    const lane = cable.side * (26.6 + (i % 2) * 0.6);
    const drop = 2.2 + (i % 3) * 0.75,
      reach = 2 + (i % 3) * 0.7;
    const end = ends[cable.name];
    /** Both ends move with what they are plugged into; the middle hangs. */
    const route = (head: number, tail: number, lift: number) => {
      const z = (n: number, share = 1) => new Vector3(0, 0, n * share);
      return new CatmullRomCurve3(
        [
          from.clone().add(z(head)),
          from.clone().add(z(1.7 + head)),
          from
            .clone()
            .add(new Vector3(cable.side * 2, -drop * 0.7, reach + head)),
          new Vector3(
            cable.side * 14,
            from.y - drop - 0.5,
            FRONT + reach + head * 0.5,
          ),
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
            ? end.map(([ex, ey, ez], k) =>
                home
                  .clone()
                  .add(
                    new Vector3(
                      ex,
                      ey + (k > 2 ? lift : 0),
                      ez + tail * ([0.35, 0.8][k] ?? 1),
                    ),
                  ),
              )
            : [
                new Vector3(lane, y - 0.2, FRONT - 12),
                new Vector3(lane - cable.side * 3, y - 0.2, FRONT - 34),
              ]),
        ],
        false,
        "centripetal",
      );
    };
    const material = new MeshStandardMaterial({
      color: cable.color,
      roughness: 0.55,
      transparent: true,
    });
    const tube = (head = 0, tail = 0, lift = 0) =>
      new TubeGeometry(route(head, tail, lift), 220, 0.27, 12);
    const line = add(root, tube(), material);
    line.userData.keep = true;
    line.raycast = () => {};
    const plugIn = new Group(),
      plugOut = new Group();
    root.add(plugIn, plugOut);
    box(plugIn, 1.12, 0.84, 0.7, clear, from.x, from.y, from.z + 0.28, 0.05);
    row(8, 0.11, (x) =>
      box(
        plugIn,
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
    box(plugIn, 0.98, 0.76, 0.85, material, from.x, from.y, from.z + 1, 0.16);
    const relief = add(
      plugIn,
      new CylinderGeometry(0.29, 0.38, 0.8, 20),
      material,
      from.x,
      from.y,
      from.z + 1.75,
    );
    relief.rotation.x = Math.PI / 2;
    if (end) {
      const curve = route(0, 0, 0),
        tip = curve.getPointAt(1),
        way = curve.getTangentAt(0.995);
      const plug = box(
        plugOut,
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
    let was = "",
      share = 1,
      curve = route(0, 0, 0);
    const trim = () => {
      const { index } = line.geometry;
      // Whole rings only, so the end is cut straight.
      line.geometry.setDrawRange(0, Math.floor(220 * share) * 72);
      line.visible = share > 0 && !!index;
      plugIn.visible = share > 0 && material.opacity > 0.02;
      plugOut.visible = share >= 1 && material.opacity > 0.02;
    };
    cables.set(cable.name, {
      material,
      line: () => curve,
      grow(to) {
        share = to;
        trim();
      },
      shape(head, tail, lift) {
        const now = [head, tail, lift].map((n) => n.toFixed(2)).join();
        if (now === was) return;
        was = now;
        line.geometry.dispose();
        curve = route(head, tail, lift);
        line.geometry = tube(head, tail, lift);
        plugIn.position.z = head;
        plugOut.position.set(0, lift, tail);
        trim();
      },
    });
  });

  await breathe();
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

  // What catches the shadow is only seen by a camera looking straight down.
  const FLOOR = 112,
    ground = BASE - 5.5;
  const catcher = add(
    scene,
    new PlaneGeometry(FLOOR * 2, FLOOR * 2),
    shade,
    0,
    ground,
    0,
  );
  catcher.rotation.x = -Math.PI / 2;
  catcher.castShadow = false;
  catcher.layers.set(5);
  const above = new OrthographicCamera(
    -FLOOR,
    FLOOR,
    FLOOR,
    -FLOOR,
    49.97, // Just over the floor, so the rack itself stays out of the picture.
    51,
  );
  above.position.set(0, ground + 50, 0);
  above.up.set(0, 0, -1);
  above.lookAt(0, ground, 0);
  above.layers.enable(5);
  // And this shows it to the visitor, fading out before the picture ends.
  const floorPaint = new ShaderMaterial({
    defines: plain ? { READY_MADE: "" } : {},
    transparent: true,
    depthWrite: false,
    uniforms: { map: { value: null }, size: { value: new Vector2(1, 1) } },
    vertexShader:
      "varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
    fragmentShader: `varying vec2 vUv; uniform sampler2D map; uniform vec2 size;
      void main() {
        // Gone well before the floor ends, and before the picture does.
        vec2 at = gl_FragCoord.xy / size;
        vec2 rim = smoothstep(vec2(0.0), vec2(0.2, 0.16), min(at, 1.0 - at));
        float near = 1.0 - smoothstep(0.26, 0.66, length(vUv * 2.0 - 1.0));
        #ifdef READY_MADE
          float dark = texture2D(map, vUv).g * 0.4;
        #else
          float dark = texture2D(map, vUv).a;
        #endif
        gl_FragColor = vec4(0.0, 0.0, 0.0, dark * near * rim.x * rim.y);
      }`,
  });
  const floor = new Mesh(catcher.geometry, floorPaint);
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = ground;
  floor.raycast = () => {};
  scene.add(floor);
  if (models.floor) floorPaint.uniforms.map.value = models.floor;
  let floorTaken = 0, // samples in the shadow
    floorAt = 0,
    floorIndex = 0,
    floorWas = NaN;
  /** One more sample of the floor's shadow; `fresh` if the lights just moved. */
  function shadeFloor(n: number, lit = false) {
    if (dark || plain) return;
    if (!lit) light3(centre, 92, n);
    else renderer.shadowMap.needsUpdate = false;
    floor.visible = false;
    renderer.setRenderTarget(developer.floorFrame);
    renderer.clear();
    renderer.render(scene, above);
    floor.visible = true;
    floorTaken++;
    floorPaint.uniforms.map.value = developer.addFloor(
      1 / Math.max(1, floorTaken),
    );
  }
  const cs = document.createElement("canvas");
  cs.width = cs.height = 256;
  const cg = cs.getContext("2d")!;
  softly(cg, 18, "#000", () => cg.fillRect(52, 52, 152, 152));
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
  // Data on the move: a bead of light that slips along each cable.
  const pulses = cableInfo.map(({ name }, i) => {
    const mesh = new Mesh(
      new SphereGeometry(0.36, 16, 12),
      new MeshBasicMaterial({ color: "#39e07c", toneMapped: false }),
    );
    mesh.scale.z = 3.2;
    mesh.visible = false;
    mesh.userData.live = true;
    mesh.layers.set(2);
    mesh.raycast = () => {};
    scene.add(mesh);
    return { name, mesh, t: -0.4 * i, time: 1.8, back: false };
  });
  // At night a lamp hangs over the rack, on a cord from somewhere above.
  const pendant = new Group();
  pendant.position.set(0, LAMP.y, LAMP.z);
  root.add(pendant);
  {
    const curve = (points: [number, number][]) =>
      new LatheGeometry(
        new SplineCurve(points.map(([x, y]) => new Vector2(x, y))).getPoints(
          points.length * 8,
        ),
        96,
      );
    const enamel = new MeshPhysicalMaterial({
      color: "#1a1b1d",
      roughness: 0.32,
      metalness: 0.2,
      clearcoat: 0.6,
      clearcoatRoughness: 0.25,
    });
    const hang = (m: Mesh) => {
      m.castShadow = m.receiveShadow = false;
      m.userData.keep = true;
      m.raycast = () => {};
      return m;
    };
    const parts = (g: BufferGeometry, m: Material, y = 0) =>
      hang(add(pendant, g, m, 0, y));
    // Shade: a spun dome with a rolled rim, warm white inside.
    parts(
      curve([
        [13.1, 0],
        [13.35, 0.12],
        [13.35, 0.4],
        [13.05, 0.5],
        [12.5, 2],
        [11.2, 4.3],
        [9, 6.4],
        [6.2, 7.8],
        [3.4, 8.5],
        [2.5, 9],
        [2.4, 11.6],
        [2.1, 12.2],
        [0.9, 12.5],
        [0.8, 13.4],
        [0, 13.5],
      ]),
      enamel,
    );
    parts(
      curve([
        [0, 8.2],
        [3.2, 8.1],
        [6, 7.4],
        [8.7, 6],
        [10.9, 4],
        [12.2, 1.9],
        [13.1, 0],
      ]),
      new MeshBasicMaterial({
        color: new Color("#ffb469").multiplyScalar(1.5),
        side: DoubleSide,
      }),
    );
    parts(
      new SphereGeometry(2.7, 40, 28),
      new MeshBasicMaterial({ color: new Color("#ffd9a0").multiplyScalar(5) }),
      3.4,
    );
    parts(
      new CylinderGeometry(0.22, 0.22, 90, 14),
      new MeshStandardMaterial({ color: "#0f1011", roughness: 0.8 }),
      58,
    );
  }
  const pool = document.createElement("canvas");
  pool.width = pool.height = 256;
  {
    const g = pool.getContext("2d")!,
      f = g.createRadialGradient(128, 128, 0, 128, 128, 128);
    // A bell curve, so that the light has no visible outline.
    for (let r = 0; r <= 1.001; r += 0.05) {
      const a = 0.6 * Math.exp(-5 * r * r) * (1 - r ** 4);
      f.addColorStop(Math.min(1, r), `rgba(255,150,60,${a.toFixed(4)})`);
    }
    g.fillStyle = f;
    g.fillRect(0, 0, 256, 256);
  }
  const poolMap = new CanvasTexture(pool);
  poolMap.colorSpace = SRGBColorSpace;
  const lit = new Mesh(
    new PlaneGeometry(W * 2.3, D * 1.8),
    new MeshBasicMaterial({
      map: poolMap,
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
    }),
  );
  lit.rotation.x = -Math.PI / 2;
  lit.position.set(0, BASE - 5.42, LAMP.z);
  // Light catching the air around the bulb.
  const halo = new Mesh(
    new PlaneGeometry(64, 64),
    new MeshBasicMaterial({
      map: poolMap,
      transparent: true,
      opacity: 0.55,
      depthWrite: false,
    }),
  );
  halo.position.set(0, LAMP.y + 2, LAMP.z);
  halo.raycast = () => {};
  scene.add(lit, halo);
  const nightOnly = [lit, halo, pendant];
  nightOnly.forEach((o) => (o.visible = false));
  // A soft shadow for the machine that is out, on its own layer.
  const round = document.createElement("canvas");
  round.width = round.height = 256;
  const rg = round.getContext("2d")!;
  softly(rg, 26, "#000", () => {
    rg.beginPath();
    rg.ellipse(128, 128, 62, 50, 0, 0, 7);
    rg.fill();
  });
  const under = new Mesh(
    new PlaneGeometry(1, 1),
    new MeshBasicMaterial({
      map: new CanvasTexture(round),
      transparent: true,
      opacity: 0,
      depthWrite: false,
    }),
  );
  under.rotation.x = -Math.PI / 2;
  under.layers.set(1);
  scene.add(under);

  await breathe();
  // ---- Live state
  const down = new Set<string>();
  /** How hard each machine is working right now, 0 to 1. */
  const busy = new Map<string, number>();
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
  let shownRack = "";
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
      const vent = spareVents[slot === 10 ? 0 : 1];
      vent.visible = false;
      vent.userData.gone = true;
      blanks.get(key)?.removeFromParent();
      bake(mini(name, x, slot, 6 + extras.length * 2));
      extras.push(name);
      if (extras.length % 2) blanks.set(`${slot}1`, blank(slot, FACE / 4));
    }
    extras.forEach(
      (name) => (units.get(name)!.pivot.visible = names.has(name)),
    );
    down.clear();
    boxes.forEach((m) => {
      if (!m.up) down.add(shownName(m.name));
      busy.set(shownName(m.name), (m.cpuPercent ?? 15) / 100);
    });
    const nodes = rack.machines.filter((m) => m.kind === "node");
    status = {
      live,
      healthy: rack.state !== "degraded",
      total: nodes.length,
      up: nodes.filter((m) => m.up).length,
      pods: nodes.reduce((sum, m) => sum + (m.pods ?? 0), 0),
    };
    terminal.update(rack, live);
    // Most readings change nothing that can be seen in the picture itself.
    const now = JSON.stringify([[...names], status]);
    if (now === shownRack) return;
    shownRack = now;
    paintPhone();
    shareLight();
    outline(root, plain);
  }

  for (const child of [...root.children]) {
    await pause();
    bake(child);
  }
  await pointQuickly(root, pause);
  bake(root);

  await breathe();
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
  // Where there is no room for the door, it is folded right back.
  let isOpen = plain || !!options.open,
    selected: string | null = null,
    hovered: string | null = null,
    peeked: string | null = null;
  // The shelf with the Pi and the phone: out or in, and how far.
  let shelf = false,
    shelfAt = 0,
    shelfNudge = 0;
  const onShelf = (name: string | null) => name === "iris" || name === "phone";
  await breathe();
  // ---- Coming together: the machines arrive from the bottom up, then the
  // cables, then the power, and at last the door closes.
  const STAGGER = 0.14,
    ARRIVE = 1.5;
  let built = options.reduced ? Infinity : 0,
    power = options.reduced ? 1 : 0,
    blow = 0,
    shown = 0,
    passed = 0, // real seconds since the last frame
    turnBy = 0,
    turnByAt = 0;
  const arrivals = [
    pveBay,
    ...root.children.filter((o) => o.userData.vent),
    pi,
    lap,
    drawers.get("zeus")!.group,
    drawers.get("athena")!.group,
    sw,
  ]
    .sort((a, b) => a.position.y - b.position.y || a.position.x - b.position.x)
    .map((o, i) => ({ o, y: o.position.y, z: o.position.z, at: i * STAGGER }));
  const LANDED = (arrivals.length - 1) * STAGGER + ARRIVE * 0.86,
    WIRED = LANDED + 0.75,
    DONE = WIRED + 0.45;
  const arriving = () => built < DONE;
  const push = new Map<Object3D, number>(); // how far each piece is still out
  function assemble(dt: number) {
    if (built === Infinity) return;
    // By the clock, so a slow phone does not get it in slow motion. The very
    // first frames are often late, and should not swallow the start.
    built += ++shown < 4 ? Math.min(dt, 0.017) : Math.min(0.1, passed);
    const over = !arriving();
    if (over) built = Infinity;
    for (const { o, y, z, at } of arrivals) {
      const t = over ? 1 : MathUtils.clamp((built - at) / ARRIVE, 0, 1);
      // One long curve: it floats down in front of the cabinet, and is
      // already on its way in before it stops falling.
      const fall = 1 - (1 - Math.min(1, t / 0.8)) ** 4,
        home = glide((t - 0.22) / 0.78);
      o.visible = t > 0 && !o.userData.gone;
      o.position.y = y + (1 - fall) * 96;
      push.set(o, (1 - home) * 34);
      o.position.z = z + (1 - home) * 34;
    }
    let k = 0;
    cables.forEach((cable) =>
      cable.grow(over ? 1 : glide((built - LANDED + 0.45 - k++ * 0.09) / 0.95)),
    );
    leads.visible = over || built > LANDED;
    power = over ? 1 : MathUtils.clamp((built - WIRED) / 0.4, 0, 1);
    still = 0;
  }
  let swing = isOpen || !options.reduced ? 1 : 0,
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
  const look = new Vector3(0, mid + 2, 0),
    eye = new Vector3(),
    goal = new Vector3(),
    goalEye = new Vector3(),
    stage = new Vector3(),
    aside = new Vector3(),
    v = new Vector3();
  // A slow computer gets fewer pixels and smaller shadows instead of a slideshow.
  let slow = false,
    pace = 0.016,
    counted = 0;
  // The plain version starts out as sharp as it can, and gives some of that up
  // if the device cannot keep up. If that does not help, something else is
  // holding it back, such as a phone saving its battery: then it stays sharp.
  let share = 1,
    before = 0,
    worst = 0;
  function pacePlain(gap: number) {
    if (built !== Infinity || gap > 0.2) return;
    pace += (gap - pace) * 0.04;
    worst = Math.max(worst * 0.995, gap);
    if (slow || ++counted < 90 || pace < 0.022) return;
    counted = 0;
    if (before && pace > before * 0.88) {
      share = Math.min(1, share / 0.8);
      slow = true;
    } else if (share < 0.6) slow = true;
    else {
      before = pace;
      share *= 0.8;
    }
    resize();
  }
  /** As sharp as the screen, but never more than a phone can fill in time. */
  const density = (w: number, h: number) =>
    share *
    Math.min(devicePixelRatio, Math.max(1.5, Math.sqrt(2.2e6 / (w * h))));
  function watch(gap: number) {
    if (plain) return pacePlain(gap);
    if (slow || gap > 0.4 || ++counted < 30) return;
    pace += (gap - pace) * 0.05;
    if (pace < 0.03) return;
    slow = true;
    for (const { light } of [key, side, sky]) {
      light.shadow.mapSize.setScalar(1024);
      light.shadow.map?.dispose();
      light.shadow.map = null;
    }
    shaded = "";
    resize();
  }
  // How many pictures the finished one is made of.
  const SAMPLES = coarse ? 144 : 256;
  const sharp = new Vector3();
  let still = 0,
    rested = 0,
    count = 0, // samples in the average
    ready = 0, // how much of the finished picture shows
    fresh = 1, // how much of it is the new one, not the one set aside
    renewing = false, // a new one is developing out of sight
    leaving = false; // it is on its way out, because something starts to move
  const settle = (at: number, to: number, share: number, close = 0.0004) =>
    Math.abs(to - at) < close ? to : at + (to - at) * share;
  // Lays down depth only, and wipes whatever lights it covers.
  const mask = new MeshBasicMaterial({
    color: "#000",
    opacity: 0,
    blending: NoBlending,
    side: DoubleSide,
  });
  // Fades the picture out before its edge, so that light on the floor has no
  // frame. The page does this for computers, but over something that moves
  // that costs a phone too much.
  const rim = new Mesh(
    new BufferGeometry(),
    new ShaderMaterial({
      transparent: true,
      depthTest: false,
      depthWrite: false,
      blending: CustomBlending,
      blendSrc: ZeroFactor,
      blendDst: SrcAlphaFactor,
      blendSrcAlpha: ZeroFactor,
      blendDstAlpha: SrcAlphaFactor,
      vertexShader:
        "varying float at; void main() { at = position.z; gl_Position = vec4(position.xy, 0.0, 1.0); }",
      fragmentShader:
        "varying float at; void main() { gl_FragColor = vec4(0.0, 0.0, 0.0, smoothstep(0.0, 1.0, at)); }",
    }),
  );
  rim.frustumCulled = false;
  {
    const points: number[] = [];
    // One strip along each edge: clear on the outside, untouched inside.
    for (const [across, end, deep] of [
      [0, -1, 0.12],
      [0, 1, 0.12],
      [1, -1, 0.14],
      [1, 1, 0.1],
    ]) {
      const inner = end * (1 - deep);
      for (const [a, b, z] of [
        [end, -1, 0],
        [inner, -1, 1],
        [end, 1, 0],
        [end, 1, 0],
        [inner, -1, 1],
        [inner, 1, 1],
      ])
        points.push(...(across ? [b, a] : [a, b]), z);
    }
    rim.geometry.setAttribute(
      "position",
      new BufferAttribute(new Float32Array(points), 3),
    );
    (rim.material as ShaderMaterial).side = DoubleSide;
  }
  const rimScene = new Scene().add(rim);
  let onStage = "",
    wasDark = false;
  /** Shown off like a product: brighter boxes, and more of them reflected, so
      black plastic and steel keep their shape. */
  function flatter() {
    const room = scene.environmentIntensity;
    if (dark) {
      scene.environmentIntensity = room * 3.2;
      side.light.intensity *= 3.4;
    } else {
      // The silver laptop and the white Pi need far less than the black ones.
      const extra = onStage === "hermes" ? 0.05 : onStage === "iris" ? 0.2 : 1;
      scene.environmentIntensity = room * (1 + 1.1 * extra);
      key.light.intensity *= 1 + 0.35 * extra;
      side.light.intensity *= 1 + 0.9 * extra;
    }
    return () => (scene.environmentIntensity = room);
  }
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
      const undo = flatter();
      renderer.render(scene, camera);
      undo();
    }
  }
  /** Everything at once, straight to the screen. */
  function draw(focus: number) {
    use(0);
    renderer.info.reset();
    renderer.clear();
    if (focus < 1) {
      camera.layers.set(0);
      camera.layers.enable(2);
      light3(centre, 92, 0);
      // While a machine leaves, the shadow in its place fades with the rack.
      if (!focus || !rigs[0].drawn)
        castShadows(0, `${pose} ${dark}`, dark !== wasDark);
      wasDark = dark;
      renderer.render(scene, camera);
    }
    if (focus > 0) {
      renderer.render(veilScene, veilCamera);
      renderer.clearDepth();
      camera.layers.set(1);
      camera.layers.enable(3);
      use(1);
      light3(stage, radius * 1.7, 0);
      const { pivot } = units.get(onStage)!;
      castShadows(
        1,
        [
          ...pivot.position.toArray(),
          ...pivot.rotation.toArray(),
          ...[dark, stage.x, radius, lapLid.rotation.x, piLid.position.y],
        ].join(),
        true,
      );
      const undo = flatter();
      renderer.render(scene, camera);
      undo();
    }
    renderer.render(rimScene, veilCamera);
  }
  /** Lights, fans and data on the move, hidden correctly by the still parts. */
  function lively(focus: number) {
    renderer.setRenderTarget(developer.frame);
    renderer.clear();
    const drawn = shaded;
    light3(centre, 92, 0);
    renderer.shadowMap.needsUpdate = false;
    shaded = drawn;
    const pass = (layer: number) => {
      pane.visible = false;
      scene.overrideMaterial = mask;
      camera.layers.set(MASK + layer);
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
    wide = isOpen ? 116 : 90,
    openAt = isOpen ? 1 : 0, // the view makes room for the door
    swingPace = 0,
    fold = plain ? 4.5 : 2.3; // how far the door opens, in radians
  const smooth = (x: number) => {
    const c = MathUtils.clamp(x, 0, 1);
    return c * c * (3 - 2 * c);
  };
  /** Like smooth, but without a jolt at either end. */
  const glide = (x: number) => {
    const c = MathUtils.clamp(x, 0, 1);
    return c * c * c * (c * (c * 6 - 15) + 10);
  };
  const setLayer = (u: Unit, layer: number) =>
    u.pivot.traverse((o) => {
      if (o.userData.reach) return;
      if (o.userData.apart) return o.layers.set(MASK + layer);
      o.layers.set(layer + (o.userData.live ? 2 : 0));
      if (o.userData.mask) o.layers.enable(MASK + layer);
    });
  function resize() {
    const { clientWidth: w, clientHeight: h } = canvas;
    if (!w || !h) return;
    renderer.setPixelRatio(
      plain ? density(w, h) : Math.min(slow ? 1 : 2, devicePixelRatio),
    );
    renderer.setSize(w, h, false);
    // A new size starts from an empty picture, so never fade from the old one.
    const { width, height } = renderer.domElement;
    developer?.resize(width, height);
    floorPaint.uniforms.size.value.set(width, height);
    still = count = ready = 0;
    fresh = 1;
    renewing = false;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }
  /** How far back everything still fits, seen from this angle. */
  function room(a: number, e: number, tan: number) {
    const fit = (px: number, pz: number) => {
      let back = 0;
      for (const top of [-1, 1]) {
        const x = px - goal.x,
          y = mid + top * (H / 2 + 4) - goal.y,
          z = pz - goal.z;
        const flat = x * Math.sin(a) + z * Math.cos(a);
        const across = Math.abs(x * Math.cos(a) - z * Math.sin(a)),
          up = Math.abs(y * Math.cos(e) - flat * Math.sin(e)),
          toward = y * Math.sin(e) + flat * Math.cos(e);
        // The lower edge of the picture belongs to the hint.
        back = Math.max(
          back,
          toward + (up * 1.17) / tan,
          toward + (across * 1.08) / (tan * camera.aspect),
        );
      }
      return back;
    };
    let cabinet = 0;
    for (const x of [-W / 2, W / 2])
      for (const z of [-D / 2, D / 2]) cabinet = Math.max(cabinet, fit(x, z));
    // From the front the open door may leave the picture; once somebody
    // turns the rack, it is kept in view as well.
    const open = swing * fold;
    const leaf = fit(W * (Math.cos(open) - 0.5), D / 2 + W * Math.sin(open));
    const turned = smooth(
      (Math.abs(Math.sin(turn.rackAt / 2)) * 2 + Math.abs(turn.tipAt) * 2) /
        0.6,
    );
    return Math.max(
      cabinet,
      MathUtils.lerp(cabinet, Math.min(leaf, cabinet * 1.18), turned),
    );
  }
  function step(real: number) {
    time += real;
    // The finished picture is a still. Let it fade before anything really
    // moves, or the rack is seen twice: where it was and where it is now.
    const dt = leaving ? real * 0.08 : real;
    const snap = first || !!options.reduced;
    const ease = (rate: number) => (snap ? 1 : 1 - Math.exp(-dt * rate));
    assemble(dt);
    const goalSwing = isOpen || arriving() ? 1 : 0;
    if (Math.abs(goalSwing - swing) > 0.0005) {
      // A door has weight: it takes a moment to get going.
      swingPace = Math.min(3.4, swingPace + dt * 14);
      swing += (goalSwing - swing) * ease(swingPace);
      still = 0;
    } else swingPace = 0;
    openAt = settle(
      openAt,
      isOpen && fold < 3 ? 1 : 0,
      ease(swingPace || 3),
      0.002,
    );
    door.rotation.y = -swing * fold;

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
    turnByAt = settle(turnByAt, turnBy, ease(9), 0.0004);
    // While it comes together, the view drifts to one side and back.
    const drift =
      built === Infinity ? 0 : 0.17 * Math.sin(Math.PI * (built / DONE)) ** 2;
    const a = 0.42 + turn.rackAt + turnByAt - drift;
    const chosen = selected ? units.get(selected) : null;
    if (chosen) radius = settle(radius, chosen.radius, ease(6), 0.004);
    stage
      .set(Math.sin(a), 0, Math.cos(a))
      .multiplyScalar(62 + radius)
      .add(v.set(0, mid, 0));

    let focus = 0;
    const coming = built !== Infinity;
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
      const nudgeTo = !selected && !coming && hovered === name ? 1 : 0;
      const popTo = !selected && peeked === name ? 1 : 0;
      const nudged = nudgeTo !== u.nudge || popTo !== u.pop;
      u.pop = settle(u.pop, popTo, ease(6), 0.002);
      u.nudge = settle(u.nudge, nudgeTo, ease(9), 0.002);
      const slide = smooth(u.p / 0.45),
        lift = smooth((u.p - 0.28) / 0.72);
      const bay = drawers.get(name);
      u.out = !bay
        ? slide
        : bay.reach
          ? bay.reach * slide + u.nudge * 2.5 + u.pop * (dark ? 4 : 11)
          : u.nudge * 1.2 + u.pop * 8;
      if (bay)
        bay.group.position.z =
          FRONT + (push.get(bay.group) ?? 0) + (bay.reach ? u.out : 0);
      u.pivot.position.copy(u.rest);
      if (bay && !bay.reach) u.pivot.position.z += u.out;
      if (!bay) u.pivot.position.y += u.nudge * 0.35;
      u.pivot.position.lerp(v.copy(stage).sub(u.home.position), lift);
      u.pivot.rotation.set(
        MathUtils.lerp(u.tilt.x, u.pose[1] + turn.pitchAt, lift),
        MathUtils.lerp(u.tilt.y, a - u.pose[0] + turn.unitAt, lift),
        MathUtils.lerp(u.tilt.z, 0, lift),
      );
      if (lift > 0) onStage = name;
      if (lift > 0 !== u.lift > 0) setLayer(u, lift > 0 ? 1 : 0);
      u.lift = lift;
      focus = Math.max(focus, lift);
      if (u.p !== before || nudged) still = 0;
      if (name === "hermes") {
        lapLid.rotation.x = -smooth((u.p - 0.55) / 0.45) * 1.92;
        lapGlow.emissiveIntensity = down.has("hermes")
          ? 0
          : smooth((u.p - 0.8) / 0.2);
        if (u.p > 0.6 && before <= 0.6) terminal.restart();
        if (u.p > 0.6 && terminal.step(dt)) lapMap.needsUpdate = true;
      }
      if (name === "iris") piLid.position.y = smooth((u.p - 0.65) / 0.35) * 2.6;
    });
    // The shelf comes out for either of the two things on it.
    const irisU = units.get("iris")!,
      phoneU = units.get("phone")!;
    const shelfWas = shelfAt + shelfNudge;
    shelfAt = settle(shelfAt, shelf ? 1 : 0, ease(5), 0.001);
    shelfNudge = settle(
      shelfNudge,
      !selected && !shelf && !coming && hovered === "shelf" ? 1 : 0,
      ease(9),
      0.002,
    );
    if (shelfAt + shelfNudge !== shelfWas) still = 0;
    const shelfOut = Math.max(
      SHELF_REACH * Math.max(shelfAt, irisU.out, phoneU.out),
      shelfNudge * 2.5,
      Math.max(irisU.pop, phoneU.pop) * 10,
    );
    pi.position.z = FRONT + (push.get(pi) ?? 0) + shelfOut;
    // A cable stays plugged in while its machine slides, and is unplugged
    // when the machine leaves the rack.
    const loose = (name: string) =>
      1 - MathUtils.clamp(units.get(name)!.lift * 9, 0, 1);
    cables.forEach((cable, name) => {
      const was = cable.material.opacity;
      cable.material.opacity = Math.min(
        loose("switch"),
        ends[name] ? loose(name) : 1,
      );
      if (!coming && was !== cable.material.opacity) cable.grow(1);
      cable.shape(
        units.get("switch")!.out,
        name === "iris" ? shelfOut : ends[name] ? units.get(name)!.out : 0,
        name === "iris" ? irisU.nudge * 0.35 : 0,
      );
    });
    follow(phoneLead, phonePlug, phoneU);
    follow(piLead, piPlug, irisU);
    const charge = loose("phone");
    (phoneLead.material as MeshStandardMaterial).opacity = (
      phonePlug.material as MeshStandardMaterial
    ).opacity = charge;
    (piLead.material as MeshStandardMaterial).opacity = loose("iris");

    // Link lights flicker with traffic: on most of the time, never regular.
    leds.forEach(({ mesh, rate, name, link }, i) => {
      // A machine without power also goes quiet at its port on the switch.
      const on =
          !down.has(name) && !(link && down.has(link)) && power > (i % 12) / 12,
        beat =
          Math.sin(Math.floor(time * rate + i * 0.37) * 78.233 + i * 12.9898) *
          43758.5453,
        lit = !rate || options.reduced || beat - Math.floor(beat) > 0.38;
      (mesh.material as MeshStandardMaterial).emissiveIntensity = !on
        ? 0
        : lit
          ? 1.25
          : 0.06;
    });
    // Now and then something travels along a cable, in either direction.
    pulses.forEach((pulse) => {
      const cable = cables.get(pulse.name)!;
      pulse.t += dt / pulse.time;
      const quiet =
        options.reduced ||
        power < 1 ||
        down.has(pulse.name) ||
        cable.material.opacity < 1;
      if (pulse.t > 1.03 || quiet) {
        // The busier the machine, the more its cable has to carry.
        const load = Math.sqrt(busy.get(pulse.name) ?? 0.15);
        pulse.time = 2 - load * 0.7 + Math.random() * 0.6;
        pulse.t = -((0.2 + Math.random() * 4) * (1.15 - load)) / pulse.time;
        pulse.back = Math.random() < 0.4;
      }
      pulse.mesh.visible = !quiet && pulse.t > 0 && pulse.t < 1;
      if (!pulse.mesh.visible) return;
      const along = pulse.back ? 1 - pulse.t : pulse.t,
        line = cable.line();
      line.getPointAt(along, pulse.mesh.position);
      pulse.mesh.lookAt(
        v.copy(pulse.mesh.position).add(line.getTangentAt(along, aside)),
      );
    });
    // Fans run down slowly when the power goes, as real ones do.
    blow = settle(
      blow,
      options.reduced || down.has("pve") || power < 1 ? 0 : 1,
      ease(1.4),
      0.003,
    );
    // They also work harder when the machine does.
    const heat = 0.75 + (busy.get("pve") ?? 0.15) * 1.6;
    spin.rotation.y -= real * 9 * blow * heat;
    fans.forEach((f) => (f.rotation.z -= real * 7 * blow * heat));
    (glow.material as MeshStandardMaterial).emissiveIntensity = power;
    if (minute !== clock()) paintPhone();

    // Camera: the whole rack, or the machine that is out.
    const tan = Math.tan(MathUtils.degToRad(camera.fov / 2));
    wide = settle(wide, isOpen && fold < 3 ? 116 : 90, ease(3), 0.02);
    const spread = MathUtils.lerp(
      wide,
      88,
      smooth(Math.abs(turn.rackAt) / 1.2),
    );
    const close = smooth(shelfAt) * (1 - focus);
    const far = MathUtils.lerp(
      Math.max(
        (dark ? 104 : fold > 3 ? 78 : 98 - 10 * openAt) / (2 * tan),
        spread / (2 * tan * camera.aspect),
      ),
      // Close enough to see, and to tap, the two things on the shelf.
      Math.max(46 / (2 * tan), 58 / (2 * tan * camera.aspect)),
      close,
    );
    goal.set(
      -8 * openAt * Math.max(0, Math.cos(turn.rackAt)),
      mid + (dark ? 7 : 0.5),
      4 * Math.max(0, Math.cos(turn.rackAt)),
    );
    if (close > 0)
      goal.lerp(v.copy(pi.position).add(aside.set(-1, -0.5, -4)), close);
    const e = (dark ? 0.045 : 0.16) + turn.tipAt + close * 0.16;
    goalEye
      .set(Math.sin(a) * Math.cos(e), Math.sin(e), Math.cos(a) * Math.cos(e))
      .multiplyScalar(
        MathUtils.lerp(Math.max(far, room(a, e, tan)), far, close),
      )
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
    halo.quaternion.copy(camera.quaternion);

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
    if (still < 5) renewing = false;
    if (rigs[0].due.size) still = Math.min(still, 1);
    const moving = still < 5 || (ready > 0 && !count);
    // At rest only lights and fans move, and 60 pictures a second is plenty.
    rested += real;
    if (!moving && (plain || (count >= SAMPLES && !stale && fresh === 1))) {
      if (rested < (coarse || slow ? 0.03 : 0.0155)) return;
    }
    rested = 0;
    if (focus > 0) {
      under.position.copy(stage).setY(stage.y - radius * 0.6);
      under.rotation.z = a;
      under.scale.setScalar(radius * 3.3);
      (under.material as MeshBasicMaterial).opacity =
        smooth(focus * 2 - 1) * 0.34;
      veil.opacity = 1 - smooth((focus - 0.2) / 0.7);
    }
    // Something in the rack moved, and its shadow with it: let old samples go.
    pose = swing * 40 + shelfOut + (built === Infinity ? 0 : built * 40);
    let k = 1;
    units.forEach((u) => {
      pose +=
        (u.out + u.nudge) * ++k +
        (u.lift > 0 ? 97 * k : 0) +
        (u.pivot.visible ? k : 0);
    });
    const stirred = Math.abs(pose - floorWas) > 0.004;
    if (stirred) floorTaken = Math.min(floorTaken, 26);
    floorWas = pose;
    floor.visible = !dark && (!plain || !!models.floor);
    if (plain) return draw(focus);
    if (
      floorTaken < (focus > 0 ? 256 : 64) &&
      (moving || focus > 0) &&
      !((coarse || slow) && ++floorAt % 3)
    )
      shadeFloor((floorIndex = (floorIndex % 256) + 1));
    if (moving) {
      count = 0;
      ready = Math.max(0, ready - real / 0.13);
      leaving = ready > 0;
      if (!ready) fresh = 1;
      stale = false;
      camera.clearViewOffset();
      picture(focus, 0);
      developer.keep();
    } else {
      leaving = false;
      // The finished picture stays up until the next one is just as good. They
      // are made of the same samples, so only what really changed is different.
      if (stale && count >= SAMPLES && ready === 1 && fresh === 1) {
        stale = false;
        renewing = true;
        developer.putAside();
        count = fresh = 0;
      }
      if (count < SAMPLES) {
        const n = ++count,
          { width: pw, height: ph } = developer.frame,
          [jx, jy] = sample(n + 13);
        camera.setViewOffset(pw, ph, jx - 0.5, jy - 0.5, pw, ph);
        // A real lens: only what is at the right distance is perfectly sharp.
        const [la, lr] = sample(n + 211);
        const open =
          Math.sqrt(lr) *
          eye.distanceTo(look) *
          MathUtils.lerp(0.0016, 0.0024, focus);
        sharp.copy(look).lerp(eye, MathUtils.lerp(0.075, 0.09, focus));
        v.set(Math.cos(la * Math.PI * 2), Math.sin(la * Math.PI * 2), 0)
          .multiplyScalar(open)
          .applyQuaternion(camera.quaternion);
        camera.position.add(v);
        camera.lookAt(sharp);
        picture(focus, n);
        developer.add(1 / n);
        if (!focus && floorTaken < 256) shadeFloor(n, true);
        camera.position.copy(eye);
        camera.lookAt(look);
        camera.clearViewOffset();
      }
      if (count >= SAMPLES && fresh < 1) {
        fresh = Math.min(1, fresh + dt / 0.7);
        if (fresh === 1) renewing = false;
      }
      if (count >= 48 && !renewing) ready = Math.min(1, ready + dt / 0.7);
    }
    lively(focus);
    developer.present(ready, fresh);
  }
  let prepared = false,
    wanted = false;
  /** Builds every program for day or night, without holding up the page. */
  async function programs(night: boolean) {
    // The page goes on in between, so everything is put back every time.
    const compile = (o: Object3D) => {
      const layers = camera.layers.mask;
      // Programs depend on the lights and on where they draw to.
      rigs.forEach(({ bulb }) => (bulb.visible = night));
      if (plain)
        camera.layers.set(0); // Everything is built, for one set of lamps.
      else {
        camera.layers.enableAll();
        renderer.setRenderTarget(developer.frame);
      }
      renderer.compile(o, camera, scene);
      renderer.setRenderTarget(null);
      camera.layers.mask = layers;
      rigs.forEach(({ bulb }) => (bulb.visible = dark));
    };
    const all = [
      ...scene.children.filter((o) => o !== root && !(o as Light).isLight),
      ...root.children,
    ];
    if (!plain)
      all.push(
        new Mesh(catcher.geometry, mask),
        new InstancedMesh(catcher.geometry, mask, 1),
      );
    for (const o of all) {
      await pause();
      compile(o);
    }
    await programsReady(renderer);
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
      if (o.userData.reach) return;
      // Nothing shades this layer, and these sit deep inside: so darker paint.
      if (o instanceof Mesh) {
        o.material = (o.material as MeshStandardMaterial).clone();
        (o.material as MeshStandardMaterial).color.multiplyScalar(
          g === spin ? 0.6 : 0.3,
        );
        (o.material as MeshStandardMaterial).envMapIntensity =
          g === spin ? 0.6 : 0.25;
      }
      o.userData.live = true;
      o.layers.set(2);
      o.castShadow = o.receiveShadow = false;
    }),
  );
  shareLight();
  resize();
  paintPhone();
  void Promise.all([
    document.fonts.load('600 40px "Geist Variable"'),
    document.fonts.load('500 40px "Geist Mono Variable"'),
  ]).then(paintPhone, () => {});
  let running = false,
    last = 0;
  const loop = (n: number) => {
    if (!running) return;
    passed = (n - last) / 1000;
    watch(passed);
    step(Math.min(0.05, (n - last) / 1000 || 0));
    last = n;
    requestAnimationFrame(loop);
  };

  await breathe();
  // ---- Pointer: drag to turn, click to take out
  const ray = new Raycaster(),
    spot = new Vector2();
  ray.layers.enableAll();
  type Spot = Pick<PointerEvent, "clientX" | "clientY">;
  function aim(e: Spot) {
    const r = canvas.getBoundingClientRect();
    spot.set(
      ((e.clientX - r.left) / r.width) * 2 - 1,
      1 - ((e.clientY - r.top) / r.height) * 2,
    );
  }
  function hit(e: Spot) {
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
      if (!shelf && !selected && onShelf(name)) name = "shelf";
      if (name && units.has(name) && !units.get(name)!.pivot.visible)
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
    if (name === "shelf" && shelf) name = null;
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
    still = 0; // A drag may follow: be ready to move.
    if (built !== Infinity) built = DONE; // Nobody has to wait for the show.
  });
  canvas.addEventListener("pointermove", (e) => {
    if (!press) {
      if (e.pointerType !== "mouse") return;
      aim(e);
      hover(selected ? null : hit(e));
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
    let name = hit(e);
    // A finger is less precise than a mouse, so look right around it as well.
    if (!name && !selected && e.pointerType === "touch")
      for (let i = 0; i < 16 && !name; i++) {
        const far = i < 8 ? 9 : 18,
          turned = (i * Math.PI) / 4;
        name = hit({
          clientX: e.clientX + Math.cos(turned) * far,
          clientY: e.clientY + Math.sin(turned) * far,
        });
      }
    // A tap on the shelf itself means whichever of the two is closest.
    if (shelf && !selected && name === "shelf") {
      const box = canvas.getBoundingClientRect();
      const gap = (who: string) => {
        units.get(who)!.pivot.getWorldPosition(v).project(camera);
        return Math.hypot(
          box.left + ((v.x + 1) / 2) * box.width - e.clientX,
          box.top + ((1 - v.y) / 2) * box.height - e.clientY,
        );
      };
      const near = gap("iris") < gap("phone") ? "iris" : "phone";
      if (gap(near) < 90) name = near;
    }
    if (selected) {
      if (!name) options.onPick?.(null);
      return;
    }
    if (!isOpen) {
      isOpen = true;
      if (!name || name === "door") return;
    }
    if (name === "shelf") return shelf ? undefined : slideShelf(true);
    if (shelf && !onShelf(name)) slideShelf(false);
    if (name && name !== "door") options.onPick?.(name);
  };
  function slideShelf(on: boolean) {
    if (on === shelf) return;
    shelf = on;
    if (on) {
      isOpen = true;
      turn.rack = turn.tip = 0;
    }
    hover(null);
    options.onShelf?.(on);
  }
  canvas.addEventListener("pointerup", release);
  canvas.addEventListener("pointercancel", release);
  canvas.addEventListener("pointerleave", () => {
    if (!press) hover(null);
  });

  // For rooms.bake.ts and for measuring. Never shipped.
  if (import.meta.env.DEV)
    Object.assign(canvas, {
      studio: {
        ...{ step, turn, units, leds, glow, lapGlow, lapScreen, cables, fans },
        ...{
          renderer,
          floorPaint,
          camera,
          root,
          pane,
          over,
          hover,
          spin,
          scene,
          stage,
          mid,
          ground,
        },
        foldDoor(to: number) {
          fold = to;
        },
        shaded: () => floorTaken,
        done: () => count >= SAMPLES && ready === 1 && fresh === 1,
      },
    });

  return {
    open(on) {
      isOpen = on;
    },
    select(name) {
      if (name && !units.get(name)?.pivot.visible) name = null;
      if (name === selected) return;
      if (name && built !== Infinity) built = DONE;
      if (name && !onShelf(name)) slideShelf(false);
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
    async night(on) {
      wanted = on;
      if (on === dark) return;
      // The lamp changes every program: have them ready before it goes on.
      if (prepared) {
        await programs(on);
        if (wanted !== on || dark === on) return;
      }
      dark = on;
      scene.environmentIntensity = on ? NIGHT : DAY;
      contact.visible = floor.visible = !on;
      nightOnly.forEach((o) => (o.visible = on));
      still = 0;
    },
    /** Has the graphics card get ready without holding up the page. */
    async prepare() {
      await Promise.all([
        programs(dark),
        developer?.prepare(),
        sendTextures(renderer, scene),
      ]);
      await breathe();
      step(0);
      await breathe();
      // Send every part over now, not at the moment it first shows up.
      const hidden: Object3D[] = [],
        whole: Object3D[] = [];
      scene.traverse((o) => {
        if (o.frustumCulled) whole.push(o);
        o.frustumCulled = false;
        // Not the lamp: one more light would mean other programs for everything.
        if (o.visible || o instanceof SpotLight) return;
        hidden.push(o);
        o.visible = !(nightOnly as Object3D[]).includes(o);
      });
      camera.layers.enableAll();
      if (plain) [1, MASK, MASK + 1].forEach((n) => camera.layers.disable(n));
      if (!plain) renderer.setRenderTarget(developer.frame);
      renderer.render(scene, camera);
      if (plain) renderer.clear();
      hidden.forEach((o) => (o.visible = false));
      whole.forEach((o) => (o.frustumCulled = true));
      for (let i = 0; i < 6; i++) {
        await breathe();
        shadeFloor(++floorIndex);
      }
      prepared = true;
    },
    shelf: slideShelf,
    turn(by) {
      turnBy = by;
    },
    anchor(name) {
      if (name === "shelf") name = "phone";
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
    finish() {
      if (built !== Infinity) built = DONE;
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
    stats: () => ({
      "frames a second": Math.round(1 / pace),
      "longest frame": `${Math.round(worst * 1000)} ms`,
      picture: `${renderer.domElement.width} × ${renderer.domElement.height}`,
      sharpness: `${renderer.getPixelRatio().toFixed(2)} of ${devicePixelRatio}`,
      triangles: renderer.info.render.triangles,
      draws: renderer.info.render.calls,
      errors: renderer.getContext().getError(),
    }),
    has: (name) => !!units.get(name)?.pivot.visible,
  };
}
