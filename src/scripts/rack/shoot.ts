// Development tool, never shipped. Photographs the finished rack, and every
// machine on its own, from all round. Phones and tablets show these pictures
// instead of drawing the 3D model themselves. scripts/shoot.mjs runs it.
import {
  Color,
  InstancedMesh,
  Mesh,
  Raycaster,
  Vector2,
  Vector3,
  type MeshStandardMaterial,
  type Intersection,
  type Object3D,
} from "three";
import { lastKnown } from "../../lib/rack";
import { loadModels } from "./models";
import { createRack } from "./rack";
import { reliefOf } from "../relief";
import type { Shot } from "../turntable";

const WIDTH = 620,
  HEIGHT = 580,
  COLS = 40,
  ROWS = 38;

export async function openStudio(night: boolean) {
  const canvas = document.createElement("canvas");
  canvas.style.cssText = `position:fixed;inset:0 auto auto 0;z-index:999;width:${WIDTH}px;height:${HEIGHT}px;background:${night ? "#0e0f11" : "#f3f4f4"}`;
  document.body.replaceChildren(canvas);
  await document.fonts.load('600 40px "Geist Variable"');
  const model = await createRack(canvas, await loadModels(), {
    open: true,
    reduced: true,
  });
  const studio = (canvas as unknown as { studio: any }).studio;
  studio.foldDoor(4.5);
  model.setRack(lastKnown, true);
  await model.prepare();
  await model.night(night);

  // Lamps and screens are left dark: the page lights them, with live readings.
  type Led = { mesh: Mesh; rate: number; name: string; link?: string };
  const leds: Led[] = studio.leds.splice(0);
  const paint = (m: Mesh) => m.material as MeshStandardMaterial;
  const lamps = leds.map(({ mesh, rate, name, link }) => ({
    name,
    rate,
    link,
    color: `#${new Color().copy(paint(mesh).emissive).getHexString()}`,
  }));
  // Steady lamps are part of the picture; the page covers one if its machine
  // is down. The ones that flicker are lit by the page.
  leds.forEach(
    ({ mesh, rate }) => (paint(mesh).emissiveIntensity = rate ? 0.06 : 1.25),
  );
  for (const m of [paint(studio.glow), studio.lapGlow]) m.emissive.set(0);

  const ray = new Raycaster(),
    at = new Vector3(),
    spot = new Vector2();
  ray.layers.enableAll();
  const camera = studio.camera;
  const seen = (o: Object3D | null) => {
    for (; o; o = o.parent) if (!o.visible) return false;
    return true;
  };
  let pool: Object3D[] = studio.root.children;
  const first = (own?: Object3D) =>
    ray
      .intersectObjects(pool, true)
      .find(
        ({ object: o }) =>
          o !== own && o !== studio.pane && o !== studio.over && seen(o),
      );
  /** Where a point is in the picture, and whether anything is in front of it. */
  function look(point: Vector3, own?: Object3D, slack = 0.35) {
    const far = point.distanceTo(camera.position);
    at.copy(point).project(camera);
    const x = (at.x + 1) / 2,
      y = (1 - at.y) / 2;
    ray.setFromCamera(spot.set(at.x, at.y), camera);
    const hit = first(own);
    return { x, y, clear: !hit || hit.distance > far - slack };
  }
  /** Whether a lamp can be seen past the real shapes. Machines answer to a
      finger as plain boxes, and lamps on the back would shine through those. */
  function shines(lamp: Mesh, centre: Vector3) {
    const far = centre.distanceTo(camera.position) - 0.35,
      hits: Intersection[] = [];
    at.copy(centre).project(camera);
    ray.setFromCamera(spot.set(at.x, at.y), camera);
    for (const part of pool)
      part.traverse((o) => {
        if (!(o instanceof Mesh) || o === lamp || o.userData.reach) return;
        if (o === studio.pane || o === studio.over || !seen(o)) return;
        const kind = o instanceof InstancedMesh ? InstancedMesh : Mesh;
        kind.prototype.raycast.call(o, ray, hits);
      });
    return !hits.some(({ distance }) => distance < far);
  }
  const round = (n: number) => Math.round(n * 1e4) / 1e4;
  function develop() {
    studio.restart();
    for (let i = 0; i < 4000 && !(i > 8 && studio.done()); i++)
      studio.step(0.1);
  }
  const names = [...studio.units.keys()] as string[];

  function describe(alone: boolean, screen: Mesh, face: [number, number]) {
    const shot: Shot = { leds: [] };
    leds.forEach(({ mesh }, i) => {
      if (!seen(mesh) || !pool.some((p) => p.getObjectById(mesh.id))) return;
      mesh.geometry.computeBoundingSphere();
      const ball = mesh.geometry.boundingSphere!,
        centre = mesh.localToWorld(ball.center.clone());
      if (!shines(mesh, centre)) return;
      const p = look(centre, mesh);
      const edge = centre
        .clone()
        .add(new Vector3(ball.radius, 0, 0).applyQuaternion(camera.quaternion))
        .project(camera);
      shot.leds.push([
        i,
        round(p.x),
        round(p.y),
        round((edge.x + 1) / 2 - p.x),
      ]);
    });
    const [w, h] = face;
    if (pool.some((p) => p.getObjectById(screen.id)) && seen(screen)) {
      const spots = [
        [-1, 1],
        [1, 1],
        [-1, -1],
        [1, -1],
        [0, 0],
      ].map(([x, y]) =>
        look(
          screen.localToWorld(new Vector3((x * w) / 2, (y * h) / 2, 0)),
          screen,
          6, // Its stand counts as a box as well.
        ),
      );
      const facing = new Vector3(0, 0, 1)
        .transformDirection(screen.matrixWorld)
        .dot(
          at
            .copy(camera.position)
            .sub(screen.getWorldPosition(new Vector3()))
            .normalize(),
        );
      if (
        facing > 0.08 &&
        spots[4].clear &&
        spots.filter((s) => s.clear).length >= 3
      )
        shot.screen = spots
          .slice(0, 4)
          .flatMap((s) => [round(s.x), round(s.y)]);
    }
    if (alone) return shot;
    shot.cables = Object.fromEntries(
      [...studio.cables].map(([name, cable]: [string, any]) => [
        name,
        Array.from({ length: 41 }, (_, i) => {
          const p = look(cable.line().getPointAt(i / 40), undefined, 1.4);
          return [round(p.x), round(p.y), Number(p.clear)];
        }).flat(),
      ]),
    );
    // What a finger finds where: one letter for each small square.
    shot.map = "";
    for (let r = 0; r < ROWS; r++)
      for (let c = 0; c < COLS; c++) {
        if (Math.cos(studio.turn.rackAt + 0.42) < 0) break; // Seen from the back.
        ray.setFromCamera(
          spot.set(((c + 0.5) / COLS) * 2 - 1, 1 - ((r + 0.5) / ROWS) * 2),
          camera,
        );
        let o: Object3D | null = first()?.object ?? null,
          name = "";
        for (; o; o = o.parent) name ||= (o.userData.name as string) ?? "";
        const i = names.indexOf(name);
        shot.map += i < 0 ? "." : String.fromCharCode(97 + i);
      }
    shot.places = Object.fromEntries(
      names.map((name) => {
        const u = studio.units.get(name);
        u.pivot.getWorldPosition(at);
        const p = at.clone().project(camera),
          e = at
            .clone()
            .add(new Vector3(u.radius, 0, 0).applyQuaternion(camera.quaternion))
            .project(camera);
        return [
          name,
          [round((p.x + 1) / 2), round((1 - p.y) / 2), round((e.x - p.x) / 2)],
        ];
      }),
    );
    return shot;
  }
  const picture = () => canvas.toDataURL("image/png");
  const relief = reliefOf(studio.scene, camera);
  const settle = () => {
    for (let i = 0; i < 40; i++) studio.step(0.1);
  };
  /** The distances in one picture, and where it was taken from. */
  function measure(what: string, angle: number, grid: [number, number]) {
    if (what === "rack") {
      model.select(null);
      studio.turn.rack = studio.turn.rackAt = angle;
      settle();
      return {
        ...relief(grid, studio.ground, null),
        pivot: [0, studio.mid, 0],
      };
    }
    model.select(what);
    const unit = studio.units.get(what);
    studio.turn.unit = studio.turn.unitAt = angle;
    settle();
    const floor = studio.stage.y - unit.radius * 0.6;
    return { ...relief(grid, floor, 1, unit.pivot), pivot: [0, 0, 0] };
  }
  return {
    lamps,
    names,
    grid: [COLS, ROWS],
    size: [canvas.width, canvas.height],
    measure,
    /** The rack turned by `angle`; `phase` moves the fans a little. */
    rack(angle: number, phase = 0) {
      model.select(null);
      pool = studio.root.children;
      studio.turn.rack = studio.turn.rackAt = angle;
      for (const fan of studio.fans) fan.rotation.z = -phase;
      develop();
      studio.step(0);
      return {
        src: picture(),
        shot: describe(false, studio.glow, [15.3, 7.09]),
      };
    },
    /** Only which lamps can be seen, and where. */
    lamp(what: string, angle: number) {
      const whole = what === "rack";
      model.select(whole ? null : what);
      pool = whole ? studio.root.children : [studio.units.get(what).pivot];
      if (whole) studio.turn.rack = studio.turn.rackAt = angle;
      else studio.turn.unit = studio.turn.unitAt = angle;
      settle();
      return describe(true, studio.glow, [15.3, 7.09]).leds;
    },
    /** One machine by itself, turned by `angle`. */
    machine(name: string, angle: number) {
      model.select(name);
      pool = [studio.units.get(name).pivot];
      studio.turn.unit = studio.turn.unitAt = angle;
      develop();
      return {
        src: picture(),
        shot:
          name === "hermes"
            ? describe(true, studio.lapScreen, [33.9, 19.05])
            : describe(true, studio.glow, [15.3, 7.09]),
      };
    },
  };
}
