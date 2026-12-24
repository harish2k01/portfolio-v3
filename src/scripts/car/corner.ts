// The DeLorean in the corner: a small live 3D view that turns until it is picked.
import {
  ACESFilmicToneMapping,
  DirectionalLight,
  PerspectiveCamera,
  Scene,
  WebGLRenderer,
} from "three";
import { loadCar, groundShadow, roll, studio } from "./car";

export async function cornerCar(canvas: HTMLCanvasElement, reduced: boolean) {
  const renderer = new WebGLRenderer({ canvas, alpha: true, antialias: true });
  renderer.toneMapping = ACESFilmicToneMapping;
  const scene = new Scene();
  scene.environment = studio(renderer);
  scene.environmentIntensity = 1.1;
  const camera = new PerspectiveCamera(12.5, 1, 1, 60);
  camera.position.set(0, 3.3, 14.6);
  camera.lookAt(0, 0.5, 0);
  const sun = new DirectionalLight("#fff", 1.1);
  sun.position.set(-3, 6, 4);
  scene.add(sun);
  const car = await loadCar();
  scene.add(car.group);
  car.group.add(groundShadow(0.5));
  let angle = -2.45,
    speed = 0.45,
    goal = 0.45,
    running = false,
    last = 0;
  const size = () => {
    const { clientWidth: w, clientHeight: h } = canvas;
    if (!w) return;
    renderer.setPixelRatio(Math.min(2, devicePixelRatio));
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  };
  const draw = () => {
    car.group.rotation.y = angle;
    renderer.render(scene, camera);
  };
  const loop = (now: number) => {
    if (!running) return;
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    speed += (goal - speed) * Math.min(1, dt * 5);
    angle += speed * dt;
    roll(car, -speed * dt * 0.8);
    draw();
    requestAnimationFrame(loop);
  };
  size();
  draw();
  new ResizeObserver(() => {
    size();
    draw();
  }).observe(canvas);
  return {
    hurry(on: boolean) {
      goal = on ? 1.5 : 0.45;
      car.charge(on ? 0.5 : 0);
      car.beams(on ? 0.4 : 0);
    },
    run(on: boolean) {
      if (reduced || on === running) return;
      running = on;
      if (on) {
        last = performance.now();
        requestAnimationFrame(loop);
      }
    },
  };
}
