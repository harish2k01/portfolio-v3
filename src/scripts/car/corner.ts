// The DeLorean in the corner: a small live 3D view that turns until it is picked.
import { softly } from "../soft";
import { breathe } from "../breathe";
import { programsReady } from "../again";
import { sendTextures } from "../warm";
import { loadRoom } from "../room";
import dayUrl from "../../assets/models/car-day.room?url";
import nightUrl from "../../assets/models/car-night.room?url";
import {
  ACESFilmicToneMapping,
  AdditiveBlending,
  CanvasTexture,
  Mesh,
  MeshBasicMaterial,
  PlaneGeometry,
  Sprite,
  SpriteMaterial,
  type Texture,
  DirectionalLight,
  PerspectiveCamera,
  Scene,
  WebGLRenderer,
} from "three";
import { loadCar, groundShadow, roll, studio } from "./car";

/** Where it starts turning. The still picture in the page shows it like this. */
export const START = -2.45;

export async function cornerCar(
  canvas: HTMLCanvasElement,
  reduced: boolean,
  from = START,
) {
  const renderer = new WebGLRenderer({ canvas, alpha: true, antialias: true });
  renderer.toneMapping = ACESFilmicToneMapping;
  const scene = new Scene();
  let day: Texture | null = null,
    dusk: Texture | null = null,
    dark = document.documentElement.dataset.theme === "night";
  // Phones and tablets get what it reflects ready made.
  const handheld = matchMedia("(pointer: coarse)").matches;
  const make = async (night: boolean) =>
    handheld ? loadRoom(night ? nightUrl : dayUrl) : studio(renderer, night);
  const room = async () =>
    dark ? (dusk ??= await make(true)) : (day ??= await make(false));
  scene.environment = await room();
  await breathe();
  scene.environmentIntensity = 1.1;
  const camera = new PerspectiveCamera(12.5, 1, 1, 60);
  camera.position.set(0, 3.3, 14.6);
  camera.lookAt(0, 0.5, 0);
  const sun = new DirectionalLight("#fff", 1.1);
  sun.position.set(-3, 6, 4);
  scene.add(sun);
  const car = await loadCar();
  await breathe();
  scene.add(car.group);
  car.group.add(groundShadow(0.5));
  // Headlights: a glow at each lamp and the light they throw on the ground.
  const paint = (draw: (g: CanvasRenderingContext2D) => void) => {
    const c = document.createElement("canvas");
    c.width = c.height = 256;
    draw(c.getContext("2d")!);
    return new CanvasTexture(c);
  };
  const halo = paint((g) => {
    const f = g.createRadialGradient(128, 128, 0, 128, 128, 128);
    f.addColorStop(0, "rgba(255,240,208,1)");
    f.addColorStop(0.12, "rgba(255,236,200,0.45)");
    f.addColorStop(0.4, "rgba(255,226,180,0.1)");
    f.addColorStop(1, "rgba(255,226,180,0)");
    g.fillStyle = f;
    g.fillRect(0, 0, 256, 256);
  });
  const throwMap = paint((g) => {
    softly(g, 14, "rgb(255,232,188)", () => {
      for (const x of [98, 158]) {
        const f = g.createLinearGradient(0, 250, 0, 20);
        f.addColorStop(0, "rgba(0,0,0,0.95)");
        f.addColorStop(0.35, "rgba(0,0,0,0.4)");
        f.addColorStop(1, "rgba(0,0,0,0)");
        g.fillStyle = f;
        g.beginPath();
        g.moveTo(x - 12, 236);
        g.lineTo(x - 62, 24);
        g.lineTo(x + 62, 24);
        g.lineTo(x + 12, 236);
        g.fill();
      }
    });
  });
  const glow = {
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
  };
  const heads = [-0.62, 0.62].map((x) => {
    const s = new Sprite(new SpriteMaterial({ map: halo, ...glow }));
    s.position.set(x, 0.6, -2.12);
    s.scale.setScalar(0.95);
    return s;
  });
  const beam = new Mesh(
    new PlaneGeometry(3.6, 3.4),
    new MeshBasicMaterial({ map: throwMap, opacity: 1, ...glow }),
  );
  beam.rotation.x = -Math.PI / 2;
  beam.position.set(0, 0.02, -3.65);
  [...heads, beam].forEach((o) => {
    o.visible = false;
    car.group.add(o);
  });
  // It is small and turns slowly, so it needs few pictures: that saves battery.
  const gap = matchMedia("(hover: none)").matches ? 30 : 15.5;
  let angle = from,
    speed = 0.45,
    hurried = false,
    resting = false,
    running = false,
    last = 0;
  const goal = () => (resting ? 0 : hurried ? 1.5 : 0.45);
  const size = () => {
    const { clientWidth: w, clientHeight: h } = canvas;
    if (!w) return;
    renderer.setPixelRatio(Math.max(2, Math.min(3, devicePixelRatio * 1.5)));
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  };
  const draw = () => {
    car.group.rotation.y = angle;
    // Lamps only dazzle when they point at you.
    const facing = Math.max(0, -Math.cos(angle));
    heads.forEach((s) => (s.material.opacity = facing ** 0.7));
    renderer.render(scene, camera);
  };
  const loop = (now: number) => {
    if (!running) return;
    requestAnimationFrame(loop);
    if (now - last < gap) return;
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    speed += (goal() - speed) * Math.min(1, dt * 5);
    angle += speed * dt;
    roll(car, -speed * dt * 0.8);
    draw();
    if (resting && speed < 0.01) running = false; // Rolled to a stop.
  };
  if (import.meta.env.DEV)
    Object.assign(canvas, { studio: { scene, camera, car: car.group } });
  size();
  renderer.compile(scene, camera);
  await programsReady(renderer);
  await sendTextures(renderer, scene);
  await breathe();
  draw();
  // The other theme's room, before anybody asks for it.
  setTimeout(async () => {
    await breathe();
    try {
      day ??= await make(false);
      await breathe();
      dusk ??= await make(true);
    } catch {} // It is tried again when it is needed.
  }, 1500);
  new ResizeObserver(() => {
    size();
    draw();
  }).observe(canvas);
  return {
    /** The car as it stands now, for the next page to start from. */
    still(type = "image/webp", at = angle) {
      angle = at;
      draw();
      return { angle, src: canvas.toDataURL(type, 0.9) };
    },
    async night(on: boolean) {
      dark = on;
      const next = await room().catch(() => scene.environment);
      if (dark !== on) return;
      scene.environment = next;
      scene.environmentIntensity = on ? 1.7 : 1.1;
      sun.intensity = on ? 0.5 : 1.1;
      sun.color.set(on ? "#ffc987" : "#fff");
      [...heads, beam].forEach((o) => (o.visible = on));
      car.beams(on ? 0.7 : 0);
      draw();
    },
    hurry(on: boolean) {
      hurried = on;
      car.charge(on ? 0.5 : 0);
      car.beams(dark ? 0.7 : on ? 0.4 : 0);
      if (!running) draw();
    },
    /** Rolls to a stop and stays there, or may turn again. */
    rest(on: boolean) {
      resting = on;
      if (on && !running) speed = 0;
    },
    run(on: boolean) {
      if (resting && speed < 0.01) on = false;
      if (reduced || on === running) return;
      running = on;
      if (on) {
        last = performance.now();
        requestAnimationFrame(loop);
      }
    },
  };
}
