// The DeLorean for phones and tablets, in pictures instead of live 3D. It turns
// as the page scrolls past, and once in a while all the way round by itself.
import day from "../../assets/spin/car-day.bin?url";
import night from "../../assets/spin/car-night.bin?url";
import { Reel } from "../reel";

/** The pictures start from here, just as the 3D version does. */
const START = -2.45;

export async function carPictures(
  canvas: HTMLCanvasElement,
  reduced: boolean,
  from = START,
) {
  const g = canvas.getContext("2d")!;
  let stale = true,
    dark = document.documentElement.dataset.theme === "night";
  const open = () =>
    new Reel(dark ? night : day, () => {
      stale = true;
    });
  let reel = open();
  await reel.ready;
  [canvas.width, canvas.height] = reel.head.size;
  let angle = from,
    goal = from,
    rush = false,
    running = false,
    seen = true,
    last = 0,
    next = performance.now() + 2500,
    scrolled = scrollY;
  const draw = () => {
    const now = reel.at(angle - START);
    if (!now) return;
    g.clearRect(0, 0, canvas.width, canvas.height);
    g.drawImage(now[0], 0, 0, canvas.width, canvas.height);
  };
  const loop = (n: number) => {
    if (!running || !seen) return void (last = 0);
    requestAnimationFrame(loop);
    const dt = last ? Math.min(0.05, (n - last) / 1000) : 0;
    last = n;
    goal += (scrollY - scrolled) * 0.006 + (rush ? dt * 2.6 : 0);
    scrolled = scrollY;
    if (n > next && reel.complete) {
      goal += Math.PI * 2;
      next = n + 11000;
    }
    const before = angle;
    angle += (goal - angle) * (1 - Math.exp(-dt * 1.9));
    if (Math.abs(angle - before) > 0.0005) stale = true;
    if (!stale) return;
    stale = false;
    draw();
  };
  const go = () => {
    if (running && seen && !last) requestAnimationFrame(loop);
  };
  new IntersectionObserver(([entry]) => {
    seen = entry.isIntersecting;
    scrolled = scrollY;
    go();
  }).observe(canvas);
  draw();
  return {
    still() {
      draw();
      return { angle, src: canvas.toDataURL("image/webp", 0.9) };
    },
    async night(on: boolean) {
      if (on === dark) return draw();
      dark = on;
      const other = open();
      await other.ready.catch(() => {});
      if (dark !== on || !other.head) return other.close();
      reel.close();
      reel = other;
      draw();
    },
    hurry(on: boolean) {
      rush = on;
    },
    run(on: boolean) {
      if (reduced || on === running) return;
      running = on;
      scrolled = scrollY;
      go();
    },
  };
}
