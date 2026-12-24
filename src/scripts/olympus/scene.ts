import {
  ACESFilmicToneMapping,
  BoxGeometry,
  CanvasTexture,
  CatmullRomCurve3,
  Color,
  CylinderGeometry,
  DirectionalLight,
  ExtrudeGeometry,
  Group,
  HemisphereLight,
  MathUtils,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PerspectiveCamera,
  PlaneGeometry,
  PMREMGenerator,
  PointLight,
  Raycaster,
  Scene,
  Shape,
  SphereGeometry,
  SRGBColorSpace,
  TubeGeometry,
  Vector2,
  Vector3,
  WebGLRenderer,
  type BufferGeometry,
  type Material,
  type Object3D,
} from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { networkSwitch, noteFor } from "../../data/machines";
import { layout, type Machine, type Rack } from "../../lib/rack";
import type { Pod } from "../../lib/cluster";
import { createFigure, type Figure } from "./characters";

const BAY = 2.75;
const ROW = 2.78;
const UNIT_H = 0.62;
const DEPTH = 1.45;

export interface OlympusScene {
  setRack(rack: Rack, live: boolean): void;
  setPods(pods: Pod[], image: number): void;
  setDown(names: Set<string>): void;
  select(name: string | null): void;
  showFigures(visible: boolean): void;
  send(name: string): void;
  wave(name: string): void;
  setRunning(running: boolean): void;
  resize(): void;
}

interface Unit {
  machine: Machine;
  group: Group;
  home: Vector3;
  size: Vector2;
  figure?: Figure;
  figureGroup?: Group;
  face?: Face;
  slots: Vector3[];
}
interface Face {
  canvas: HTMLCanvasElement;
  texture: CanvasTexture;
}
interface Cable {
  curve: CatmullRomCurve3;
  material: MeshStandardMaterial;
  packets: Mesh[];
  name: string;
}

const standard = (color: string, roughness = 0.6, metalness = 0) =>
  new MeshStandardMaterial({ color, roughness, metalness });
function box(
  w: number,
  h: number,
  d: number,
  material: Material,
  radius = 0.05,
) {
  const mesh = new Mesh(new RoundedBoxGeometry(w, h, d, 3, radius), material);
  mesh.castShadow = mesh.receiveShadow = true;
  return mesh;
}

/** The front panel: name, one light per real pod, and load bars. */
function paintFace(
  face: Face,
  unit: Unit,
  live: boolean,
  down: boolean,
  tick: number,
) {
  const { canvas, texture } = face;
  const c = canvas.getContext("2d")!;
  const { width: w, height: h } = canvas;
  const m = unit.machine;
  const note = noteFor(m.name);
  const on = m.up && !down;
  const s = h / 144;
  c.fillStyle = "#11152c";
  c.fillRect(0, 0, w, h);
  c.fillStyle = on ? note.colour : "#59607a";
  c.fillRect(0, 0, 12 * s, h);
  c.font = `800 ${50 * s}px "Bricolage Grotesque Variable", system-ui, sans-serif`;
  c.textBaseline = "alphabetic";
  c.fillText(m.name, 34 * s, 62 * s);
  const nameWidth = c.measureText(m.name).width;
  c.font = `600 ${21 * s}px "JetBrains Mono Variable", monospace`;
  c.fillStyle = "#a9b2dc";
  const size = [m.cores && `${m.cores} CPU`, m.memoryGiB && `${m.memoryGiB} GB`]
    .filter(Boolean)
    .join("  ");
  c.fillText(on ? size : "NO POWER", 34 * s, 104 * s);
  // Status light
  c.beginPath();
  c.arc(w - 26 * s, 28 * s, 8 * s, 0, 7);
  c.fillStyle = !on ? "#ff5d5d" : live ? "#9df06b" : "#f7cf52";
  c.fill();
  const left = Math.max(250 * s, 34 * s + nameWidth + 32 * s);
  if (m.pods && live) {
    const perRow = Math.max(1, Math.floor((w - left - 56 * s) / (15.5 * s)));
    for (let i = 0; i < Math.min(m.pods, perRow * 4); i++) {
      const busy = (Math.sin(i * 12.9898 + tick * 1.7) * 43758.5453) % 1;
      c.fillStyle = !on
        ? "#2b3157"
        : Math.abs(busy) < 0.12
          ? "#ffffff"
          : note.colour;
      c.globalAlpha = on ? 0.95 : 1;
      c.fillRect(
        left + (i % perRow) * 15.5 * s,
        19 * s + Math.floor(i / perRow) * 15.5 * s,
        10 * s,
        10 * s,
      );
    }
    c.globalAlpha = 1;
  }
  if (live)
    [m.cpuPercent, m.memoryPercent].forEach((value, i) => {
      if (value === undefined) return;
      const y = 93 * s + i * 21 * s;
      const barX = left + 52 * s;
      const barW = w - barX - 22 * s;
      c.font = `600 ${17 * s}px "JetBrains Mono Variable", monospace`;
      c.fillStyle = "#a9b2dc";
      c.fillText(i ? "MEM" : "CPU", left, y + 11 * s);
      c.fillStyle = "#2b3157";
      c.fillRect(barX, y, barW, 11 * s);
      c.fillStyle = note.colour;
      if (on) c.fillRect(barX, y, (barW * value) / 100, 11 * s);
    });
  texture.needsUpdate = true;
}

function plate(
  text: string,
  w: number,
  h: number,
  colour: string,
  background?: string,
) {
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(w * 220);
  canvas.height = Math.round(h * 220);
  const c = canvas.getContext("2d")!;
  if (background) {
    c.fillStyle = background;
    c.fillRect(0, 0, canvas.width, canvas.height);
  }
  c.fillStyle = colour;
  c.textAlign = "center";
  c.textBaseline = "middle";
  let size = canvas.height * 0.74;
  const font = () =>
    `800 ${size}px "Bricolage Grotesque Variable", system-ui, sans-serif`;
  c.font = font();
  const wide = c.measureText(text).width;
  if (wide > canvas.width * 0.94) size *= (canvas.width * 0.94) / wide;
  c.font = font();
  c.fillText(text, canvas.width / 2, canvas.height * 0.54);
  const map = new CanvasTexture(canvas);
  map.colorSpace = SRGBColorSpace;
  map.anisotropy = 8;
  return new Mesh(
    new PlaneGeometry(w, h),
    new MeshBasicMaterial({ map, transparent: true, toneMapped: false }),
  );
}

export function createOlympus(
  canvas: HTMLCanvasElement,
  options: { reduced: boolean; onPick(name: string | null): void },
): OlympusScene {
  const renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.92;
  renderer.shadowMap.enabled = true;
  const scene = new Scene();
  const pmrem = new PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.32;
  const camera = new PerspectiveCamera(26, 1, 1, 90);
  scene.add(new HemisphereLight("#dfe4ff", "#43307a", 0.85));
  const key = new DirectionalLight("#fff1d8", 2.6);
  key.position.set(-5, 10, 12);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  key.shadow.bias = -0.0006;
  key.shadow.normalBias = 0.03;
  scene.add(key, key.target);
  const warm = new PointLight("#ff8a6b", 46, 22);
  const cool = new PointLight("#6fa8ff", 60, 24);
  scene.add(warm, cool);

  let world = new Group();
  scene.add(world);
  let units = new Map<string, Unit>();
  let cables: Cable[] = [];
  let couriers: { mesh: Mesh; cable: Cable; t: number }[] = [];
  let podMeshes = new Map<number, { mesh: Mesh; pod: Pod; slot: number }>();
  let down = new Set<string>();
  let rack: Rack | null = null;
  let live = false;
  let columns = 3;
  let signature = "";
  let selected: string | null = null;
  let hovered: string | null = null;
  let figures = true;
  let bounds = { width: 9, height: 9, centre: new Vector3() };

  const dispose = (root: Object3D) =>
    root.traverse((item) => {
      const mesh = item as Mesh;
      (mesh.geometry as BufferGeometry | undefined)?.dispose();
      for (const material of [mesh.material].flat())
        if (material) {
          (material as MeshBasicMaterial).map?.dispose();
          material.dispose();
        }
    });

  function buildUnit(
    machine: Machine,
    w: number,
    h: number,
    d: number,
    home: Vector3,
    scale: number,
  ) {
    const group = new Group();
    group.position.copy(home);
    const note = noteFor(machine.name);
    const virtual = !!machine.host;
    const shell = standard(
      virtual ? "#4b57a8" : "#e9ebf7",
      0.42,
      virtual ? 0.1 : 0.25,
    );
    if (virtual) Object.assign(shell, { transparent: true, opacity: 0.72 });
    const chassis = box(w, h, d, shell, 0.06);
    chassis.position.y = h / 2;
    group.add(chassis);
    const faceCanvas = document.createElement("canvas");
    faceCanvas.width = 1024;
    faceCanvas.height = Math.round((1024 * (h - 0.09)) / (w - 0.09));
    const texture = new CanvasTexture(faceCanvas);
    texture.colorSpace = SRGBColorSpace;
    texture.anisotropy = 8;
    const front = new Mesh(
      new PlaneGeometry(w - 0.09, h - 0.09),
      new MeshBasicMaterial({ map: texture, toneMapped: false }),
    );
    front.position.set(0, h / 2, d / 2 + 0.004);
    group.add(front);
    const top = box(
      w - 0.16,
      0.03,
      d - 0.16,
      standard(note.colour, 0.5),
      0.014,
    );
    top.position.y = h + 0.012;
    group.add(top);
    const unit: Unit = {
      machine,
      group,
      home,
      size: new Vector2(w, h),
      face: { canvas: faceCanvas, texture },
      slots: [],
    };
    if (machine.kind !== "host") {
      const figure = createFigure(note.character, note.colour);
      const holder = new Group();
      holder.scale.setScalar(scale);
      holder.position.set(
        machine.kind === "node" ? -w * 0.13 : 0,
        h + 0.03,
        -0.05,
      );
      holder.rotation.y = 0.06;
      holder.add(figure.group);
      group.add(holder);
      unit.figure = figure;
      unit.figureGroup = holder;
      for (let i = 0; i < 4; i++)
        unit.slots.push(
          new Vector3(
            w * 0.5 - 0.24 - (i % 2) * 0.33,
            h + 0.17 + Math.floor(i / 2) * 0.33,
            d / 2 - 0.24,
          ),
        );
    }
    group.userData.name = machine.name;
    units.set(machine.name, unit);
    return group;
  }

  function buildGuest(machine: Machine, home: Vector3) {
    const group = new Group();
    group.position.copy(home);
    group.userData.name = machine.name;
    const note = noteFor(machine.name);
    const dark = standard("#262d5c", 0.5, 0.2);
    if (machine.name === "truenas") {
      for (let i = 0; i < 4; i++) {
        const tray = box(0.82, 0.24, 0.8, dark, 0.04);
        tray.position.y = 0.16 + i * 0.28;
        const lip = box(0.6, 0.07, 0.03, standard(note.colour, 0.4), 0.012);
        lip.position.set(-0.04, tray.position.y, 0.41);
        const led = new Mesh(
          new SphereGeometry(0.028, 10, 8),
          new MeshBasicMaterial({ color: "#9df06b" }),
        );
        led.position.set(0.33, tray.position.y, 0.405);
        group.add(tray, lip, led);
      }
    } else {
      const screen = box(0.92, 0.66, 0.12, dark, 0.05);
      screen.position.y = 0.72;
      const stand = box(0.12, 0.36, 0.1, dark, 0.03);
      stand.position.y = 0.22;
      const foot = box(0.5, 0.06, 0.34, dark, 0.02);
      foot.position.y = 0.05;
      const triangle = new Shape([
        new Vector2(-0.1, -0.13),
        new Vector2(0.14, 0),
        new Vector2(-0.1, 0.13),
      ]);
      const play = new Mesh(
        new ExtrudeGeometry(triangle, { depth: 0.03, bevelEnabled: false }),
        new MeshBasicMaterial({ color: note.colour }),
      );
      play.position.set(0, 0.72, 0.06);
      group.add(screen, stand, foot, play);
    }
    const label = plate(note.title, 0.96, 0.18, "#dfe4ff");
    label.position.set(0, machine.name === "truenas" ? 1.42 : 1.2, 0.2);
    group.add(label);
    units.set(machine.name, {
      machine,
      group,
      home,
      size: new Vector2(0.95, 1.3),
      slots: [],
    });
    return group;
  }

  function build() {
    if (!rack) return;
    scene.remove(world);
    dispose(world);
    world = new Group();
    scene.add(world);
    units = new Map();
    cables = [];
    couriers = [];
    podMeshes = new Map();
    const { bays, rows } = layout(rack.machines, columns);
    const width = columns * BAY;
    const height = rows * ROW;
    const marble = standard("#f1edfb", 0.55);
    const shade = standard("#cfc6ee", 0.6);

    // Steps, columns and shelves: a rack that is also a temple.
    [0, 1].forEach((step) => {
      const slab = box(
        width + 1.5 + step * 0.7,
        0.24,
        DEPTH + 1.1 + step * 0.7,
        step ? shade : marble,
        0.04,
      );
      slab.position.y = -0.12 - step * 0.24;
      world.add(slab);
    });
    for (const side of [-1, 1]) {
      const x = side * (width / 2 + 0.36);
      const post = new Group();
      post.position.set(x, 0, 0.12);
      const shaft = new CylinderGeometry(0.25, 0.29, height, 64, 1);
      const at = shaft.attributes.position;
      for (let i = 0; i < at.count; i++) {
        const angle = Math.atan2(at.getZ(i), at.getX(i));
        const flute = 1 - Math.abs(Math.sin(angle * 8)) ** 0.6 * 0.09;
        at.setX(i, at.getX(i) * flute);
        at.setZ(i, at.getZ(i) * flute);
      }
      shaft.computeVertexNormals();
      const mesh = new Mesh(shaft, marble);
      mesh.position.y = height / 2;
      mesh.castShadow = mesh.receiveShadow = true;
      post.add(mesh);
      for (const [y, size] of [
        [0.1, 0.78],
        [height - 0.1, 0.8],
      ]) {
        const cap = box(size, 0.2, size, shade, 0.05);
        cap.position.y = y;
        post.add(cap);
      }
      world.add(post);
    }
    for (let row = 1; row < rows; row++) {
      const shelf = box(width + 0.3, 0.12, DEPTH + 0.25, marble, 0.03);
      shelf.position.set(0, row * ROW - 0.06, 0);
      world.add(shelf);
    }
    const back = new Mesh(
      new BoxGeometry(width + 0.3, height, 0.08),
      standard("#2a3168", 0.9),
    );
    back.position.set(0, height / 2, -DEPTH / 2 - 0.14);
    back.receiveShadow = true;
    world.add(back);
    const beam = box(width + 1.6, 0.5, DEPTH + 0.6, marble, 0.04);
    beam.position.set(0, height + 0.25, 0.05);
    world.add(beam);
    const name = plate("OLYMPUS", 2.1, 0.36, "#4b3a8f");
    name.position.set(0, height + 0.22, DEPTH / 2 + 0.36);
    world.add(name);
    const half = width / 2 + 0.95;
    const rise = 1.5;
    const gable = new Shape([
      new Vector2(-half, 0),
      new Vector2(half, 0),
      new Vector2(0, rise),
    ]);
    const pediment = new Mesh(
      new ExtrudeGeometry(gable, {
        depth: DEPTH + 0.2,
        bevelEnabled: true,
        bevelSize: 0.06,
        bevelThickness: 0.06,
        bevelSegments: 2,
      }),
      shade,
    );
    pediment.position.set(0, height + 0.56, -DEPTH / 2 - 0.02);
    pediment.castShadow = true;
    world.add(pediment);
    const inset = new Shape([
      new Vector2(-half * 0.84, 0.1),
      new Vector2(half * 0.84, 0.1),
      new Vector2(0, rise * 0.88),
    ]);
    const tympanum = new Mesh(
      new ExtrudeGeometry(inset, { depth: 0.05, bevelEnabled: false }),
      standard("#6d55c9", 0.7),
    );
    tympanum.position.set(0, height + 0.56, DEPTH / 2 + 0.215);
    world.add(tympanum);

    // The switch sits in the gable, where every cable starts.
    const hub = new Group();
    const hubHome = new Vector3(0, height + 0.72, DEPTH / 2 + 0.2);
    hub.position.copy(hubHome);
    hub.userData.name = networkSwitch.name;
    const shell = box(2.5, 0.42, 0.62, standard("#23284d", 0.45, 0.35), 0.04);
    shell.position.y = 0.21;
    hub.add(shell);
    const brand = plate(
      networkSwitch.model.replace("TP-Link ", ""),
      0.56,
      0.17,
      "#dfe4ff",
    );
    brand.position.set(-0.9, 0.22, 0.316);
    hub.add(brand);
    const ports: Vector3[] = [];
    for (let i = 0; i < networkSwitch.ports; i++) {
      const socket = new Mesh(
        new BoxGeometry(0.15, 0.14, 0.02),
        new MeshBasicMaterial({ color: "#07091a" }),
      );
      socket.position.set(-0.42 + i * 0.205, 0.19, 0.312);
      hub.add(socket);
      ports.push(socket.position.clone().add(hubHome));
    }
    world.add(hub);
    units.set(networkSwitch.name, {
      machine: {
        name: networkSwitch.name,
        kind: "board",
        role: "Network",
        up: true,
      },
      group: hub,
      home: hubHome,
      size: new Vector2(2.5, 0.42),
      slots: [],
    });

    const targets: { name: string; to: Vector3; edge: number }[] = [];
    for (const bay of bays) {
      const x = (bay.column + bay.span / 2) * BAY - width / 2;
      const y = (rows - 1 - bay.row) * ROW;
      const w = bay.span * BAY - 0.42;
      const home = new Vector3(x, y, 0);
      const isBoard = bay.machine.kind === "board";
      const unitWidth = isBoard ? 1.75 : w;
      world.add(
        buildUnit(
          bay.machine,
          unitWidth,
          UNIT_H,
          isBoard ? 1.1 : DEPTH,
          home,
          0.98,
        ),
      );
      targets.push({
        name: bay.machine.name,
        to: new Vector3(x - unitWidth / 2, y + UNIT_H * 0.55, 0.45),
        edge: x - (bay.span * BAY) / 2 + 0.02,
      });
      if (bay.machine.kind === "host") {
        const glass = new MeshStandardMaterial({
          color: "#8fb2ff",
          transparent: true,
          opacity: 0.11,
          roughness: 0.08,
          metalness: 0.1,
          depthWrite: false,
        });
        const roomH = ROW - UNIT_H - 0.24;
        const room = new Mesh(
          new RoundedBoxGeometry(w, roomH, DEPTH, 3, 0.06),
          glass,
        );
        room.position.set(x, y + UNIT_H + roomH / 2 + 0.03, 0);
        room.renderOrder = 2;
        world.add(room);
        const nodes = bay.guests.filter((g) => g.kind === "node");
        const others = bay.guests.filter((g) => g.kind !== "node");
        const total = nodes.length * 2.1 + others.length * 1.12;
        const squeeze = Math.min(1, (w - 0.3) / total);
        let edge = x - (total * squeeze) / 2;
        for (const guest of nodes) {
          const guestWidth = 1.95 * squeeze;
          world.add(
            buildUnit(
              guest,
              guestWidth,
              0.44,
              DEPTH - 0.35,
              new Vector3(edge + 1.05 * squeeze, y + UNIT_H + 0.04, 0.02),
              0.76,
            ),
          );
          edge += 2.1 * squeeze;
        }
        for (const guest of others) {
          const item = buildGuest(
            guest,
            new Vector3(edge + 0.56 * squeeze, y + UNIT_H + 0.04, 0),
          );
          item.scale.setScalar(squeeze);
          world.add(item);
          edge += 1.12 * squeeze;
        }
      }
    }
    targets.forEach(({ name: target, to, edge }, i) => {
      const from = ports[i % ports.length];
      const front = DEPTH / 2 + 0.52;
      const curve = new CatmullRomCurve3(
        [
          from,
          from.clone().add(new Vector3(0, -0.12, 0.22)),
          new Vector3(from.x, height + 0.54, front - 0.08),
          new Vector3(edge, height + 0.4 - i * 0.02, front - 0.1),
          new Vector3(
            edge,
            Math.min(height - 0.5, to.y + 0.9),
            DEPTH / 2 + 0.2,
          ),
          new Vector3(edge, to.y + 0.2, 0.62),
          to,
        ],
        false,
        "catmullrom",
        0.35,
      );
      const colour = noteFor(target).colour;
      const material = standard(colour, 0.5);
      material.emissive = new Color(colour);
      material.emissiveIntensity = 0.22;
      const tube = new Mesh(new TubeGeometry(curve, 90, 0.032, 8), material);
      tube.castShadow = true;
      world.add(tube);
      const packets = [0, 1].map(() => {
        const mesh = new Mesh(
          new SphereGeometry(0.06, 12, 8),
          new MeshBasicMaterial({ color: "#ffffff" }),
        );
        world.add(mesh);
        return mesh;
      });
      cables.push({ curve, material, packets, name: target });
    });
    bounds = {
      width: width + 2.6,
      height: height + 3.0,
      centre: new Vector3(0, (height + 1.6) / 2, 0),
    };
    key.target.position.copy(bounds.centre);
    const reach = Math.max(bounds.width, bounds.height) / 2 + 1;
    Object.assign(key.shadow.camera, {
      left: -reach,
      right: reach,
      top: reach,
      bottom: -reach,
      near: 1,
      far: 40,
    });
    key.shadow.camera.updateProjectionMatrix();
    warm.position.set(-width / 2 - 1.5, height * 0.35, 4);
    cool.position.set(width / 2 + 1.5, height * 0.8, 4);
    showFigures(figures);
    applyDown();
  }

  const isDown = (unit: Unit) =>
    !unit.machine.up ||
    down.has(unit.machine.name) ||
    (!!unit.machine.host && down.has(unit.machine.host));
  function applyDown() {
    units.forEach((unit) => unit.figure?.setAwake(!isDown(unit)));
    paintAll();
  }
  let blink = 0;
  function paintAll() {
    units.forEach(
      (unit) =>
        unit.face && paintFace(unit.face, unit, live, isDown(unit), blink),
    );
  }
  function showFigures(visible: boolean) {
    figures = visible;
    units.forEach((unit) => {
      if (unit.figureGroup) unit.figureGroup.visible = visible;
    });
    needsFrame = true;
  }

  // Pods of the simulated app: small glowing cubes beside the figure.
  const podColour = {
    pending: "#f7cf52",
    ready: "#9df06b",
    failing: "#ff5d5d",
    terminating: "#8b93bd",
  };
  function setPods(pods: Pod[], image: number) {
    const present = new Map(pods.map((pod) => [pod.id, pod.node]));
    podMeshes.forEach((entry, id) => {
      // A restarted simulation reuses ids, so the node has to match as well.
      if (present.has(id) && present.get(id) === entry.mesh.userData.name)
        return;
      entry.mesh.parent?.remove(entry.mesh);
      dispose(entry.mesh);
      podMeshes.delete(id);
    });
    for (const pod of pods) {
      let entry = podMeshes.get(pod.id);
      const unit = pod.node ? units.get(pod.node) : undefined;
      if (!entry) {
        if (!unit) continue;
        const taken = [...podMeshes.values()]
          .filter((e) => e.pod.node === pod.node)
          .map((e) => e.slot);
        const slot = [0, 1, 2, 3].find((n) => !taken.includes(n)) ?? 0;
        const material = standard("#ffffff", 0.35);
        const mesh = new Mesh(
          new RoundedBoxGeometry(0.28, 0.28, 0.28, 3, 0.05),
          material,
        );
        mesh.castShadow = true;
        mesh.position.copy(unit.slots[slot] ?? new Vector3());
        mesh.scale.setScalar(0.01);
        mesh.userData = { name: pod.node, pod: pod.id };
        unit.group.add(mesh);
        entry = { mesh, pod, slot };
        podMeshes.set(pod.id, entry);
      }
      entry.pod = pod;
      const material = entry.mesh.material as MeshStandardMaterial;
      const colour =
        pod.phase === "ready" && pod.image !== image
          ? "#7cc9ff"
          : podColour[pod.phase];
      material.color.set(colour);
      material.emissive.set(colour);
      material.emissiveIntensity = pod.phase === "terminating" ? 0.1 : 0.55;
    }
    needsFrame = true;
  }

  // Camera: a gentle look around, and a closer view of the chosen machine.
  const look = new Vector3();
  const eye = new Vector3(0, 6, 26);
  let yaw = 0;
  let pitch = 0;
  let dragYaw = 0;
  let firstFrame = true;
  function aim(dt: number) {
    const aspect = camera.aspect;
    const tan = Math.tan(MathUtils.degToRad(camera.fov / 2));
    let distance =
      Math.max(bounds.height / (2 * tan), bounds.width / (2 * tan * aspect)) +
      1.2;
    const goal = bounds.centre.clone();
    const unit = selected ? units.get(selected) : undefined;
    if (unit) {
      goal
        .copy(unit.home)
        .add(new Vector3(0, unit.figure ? 1.0 : unit.size.y / 2 + 0.25, 0));
      distance = Math.max(9.5, (unit.size.x + 1.5) / (2 * tan * aspect));
    }
    const angle = dragYaw + yaw * 0.1;
    const lift = 0.09 + pitch * 0.05;
    const to = new Vector3(
      goal.x + Math.sin(angle) * distance,
      goal.y + Math.sin(lift) * distance,
      goal.z + Math.cos(angle) * Math.cos(lift) * distance,
    );
    const ease = firstFrame || options.reduced ? 1 : 1 - Math.exp(-dt * 4.2);
    look.lerp(goal, ease);
    eye.lerp(to, ease);
    firstFrame = false;
    camera.position.copy(eye);
    camera.lookAt(look);
  }

  let running = false;
  let needsFrame = true;
  let last = 0;
  let clock = 0;
  let sincePaint = 0;
  function frame(now: number) {
    if (!running) return;
    requestAnimationFrame(frame);
    const dt = Math.min(0.05, (now - last) / 1000 || 0);
    last = now;
    if (options.reduced && !needsFrame) return;
    needsFrame = false;
    step(options.reduced ? 0.05 : dt);
  }
  function step(dt: number) {
    if (!options.reduced) clock += dt;
    sincePaint += dt;
    if (sincePaint > 0.42 && !options.reduced) {
      sincePaint = 0;
      blink++;
      paintAll();
    }
    units.forEach((unit) => {
      const energy = live ? (unit.machine.cpuPercent ?? 10) / 100 : 0.05;
      unit.figure?.animate(clock, energy);
      const active = selected === unit.machine.name;
      const out =
        unit.home.z +
        (active ? 0.42 : hovered === unit.machine.name ? 0.16 : 0);
      unit.group.position.z +=
        (out - unit.group.position.z) *
        (options.reduced ? 1 : Math.min(1, dt * 9));
    });
    cables.forEach((cable, i) => {
      const unit = units.get(cable.name);
      const off = !unit || isDown(unit);
      cable.material.emissiveIntensity = off ? 0 : 0.22;
      const speed = 0.05 + ((unit?.machine.cpuPercent ?? 10) / 100) * 0.35;
      cable.packets.forEach((packet, n) => {
        packet.visible = !off && live && !options.reduced;
        cable.curve.getPoint(
          (clock * speed + n * 0.5 + i * 0.17) % 1,
          packet.position,
        );
      });
    });
    couriers = couriers.filter((courier) => {
      courier.t += dt / 0.95;
      if (courier.t >= 1 || options.reduced) {
        world.remove(courier.mesh);
        dispose(courier.mesh);
        return false;
      }
      courier.cable.curve.getPoint(courier.t, courier.mesh.position);
      courier.mesh.scale.setScalar(1 + Math.sin(courier.t * 30) * 0.15);
      return true;
    });
    podMeshes.forEach(({ mesh, pod }) => {
      const goal =
        pod.phase === "terminating"
          ? 0.01
          : pod.phase === "pending"
            ? 0.62 + Math.sin(clock * 9) * 0.1
            : 1;
      mesh.scale.setScalar(
        MathUtils.lerp(
          mesh.scale.x,
          goal,
          options.reduced ? 1 : Math.min(1, dt * 9),
        ),
      );
      mesh.rotation.y = pod.phase === "pending" ? clock * 3 : 0;
      mesh.rotation.z =
        pod.phase === "failing" && !options.reduced
          ? Math.sin(clock * 26) * 0.09
          : 0;
    });
    aim(dt);
    renderer.render(scene, camera);
  }

  const caster = new Raycaster();
  function pick(event: PointerEvent | MouseEvent) {
    const area = canvas.getBoundingClientRect();
    caster.setFromCamera(
      new Vector2(
        ((event.clientX - area.left) / area.width) * 2 - 1,
        1 - ((event.clientY - area.top) / area.height) * 2,
      ),
      camera,
    );
    for (const hit of caster.intersectObject(world, true)) {
      if ((hit.object as Mesh).renderOrder === 2) continue;
      let item: Object3D | null = hit.object;
      while (item && !item.userData.name) item = item.parent;
      if (item) return item.userData.name as string;
      return null;
    }
    return null;
  }
  let pressed: { x: number; yaw: number } | null = null;
  let dragged = false;
  canvas.addEventListener("pointerdown", (event) => {
    pressed = { x: event.clientX, yaw: dragYaw };
    dragged = false;
  });
  canvas.addEventListener("pointermove", (event) => {
    if (pressed) {
      const move = event.clientX - pressed.x;
      if (Math.abs(move) > 6) dragged = true;
      if (dragged)
        dragYaw = MathUtils.clamp(pressed.yaw - move * 0.004, -0.62, 0.62);
      needsFrame = true;
      return;
    }
    if (event.pointerType !== "mouse") return;
    const area = canvas.getBoundingClientRect();
    if (!options.reduced) {
      yaw = ((event.clientX - area.left) / area.width) * 2 - 1;
      pitch = ((event.clientY - area.top) / area.height) * 2 - 1;
    }
    const over = pick(event);
    if (over !== hovered) needsFrame = true;
    hovered = over;
    canvas.style.cursor = over ? "pointer" : "grab";
  });
  const release = () => (pressed = null);
  addEventListener("pointerup", release);
  canvas.addEventListener("pointercancel", release);
  canvas.addEventListener("pointerleave", () => {
    hovered = null;
    needsFrame = true;
  });
  canvas.addEventListener("click", (event) => {
    if (!dragged) options.onPick(pick(event));
  });

  function resize() {
    const { clientWidth: w, clientHeight: h } = canvas;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    const wanted = w / h < 0.95 ? 2 : 3;
    if (wanted !== columns) {
      columns = wanted;
      build();
    }
    firstFrame = true;
    needsFrame = true;
  }
  resize();

  return {
    setRack(next, isLive) {
      const shape = next.machines
        .map((m) => `${m.name}:${m.kind}:${m.host ?? ""}:${m.role}`)
        .sort()
        .join("|");
      rack = next;
      live = isLive;
      if (shape !== signature) {
        signature = shape;
        build();
      } else {
        for (const machine of next.machines) {
          const unit = units.get(machine.name);
          if (unit) unit.machine = machine;
        }
        applyDown();
      }
      needsFrame = true;
    },
    setPods,
    setDown(names) {
      down = new Set(names);
      applyDown();
      needsFrame = true;
    },
    select(name) {
      selected = name && units.has(name) ? name : null;
      dragYaw = 0;
      needsFrame = true;
    },
    showFigures,
    send(name) {
      const unit = units.get(name);
      const cable = cables.find(
        (item) => item.name === (unit?.machine.host ?? name),
      );
      if (!cable || options.reduced) return;
      const mesh = new Mesh(
        new SphereGeometry(0.13, 16, 12),
        new MeshBasicMaterial({ color: "#ffe27a", toneMapped: false }),
      );
      world.add(mesh);
      couriers.push({ mesh, cable, t: 0 });
    },
    wave(name) {
      units.get(name)?.figure?.wave();
    },
    setRunning(next) {
      if (next === running) return;
      running = next;
      needsFrame = true;
      if (running)
        requestAnimationFrame((now) => {
          last = now;
          frame(now);
        });
    },
    resize,
  };
}
