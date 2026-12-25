// The rack for phones and tablets, and for browsers without 3D. It looks and
// behaves like the 3D model, but shows pictures of it taken from all round, so
// it is sharp and cool on any device. Lights, screens and data are drawn on
// top with live readings. The pictures come from scripts/shoot.mjs.
import { Reel, type Shot } from "../reel";
import { shownName } from "../../lib/names";
import type { Rack } from "../../lib/rack";
import { clock, drawFace, type FaceStatus } from "./face";
import type { RackModel, RackOptions } from "./rack";
import { createTerminal } from "./terminal";

const files = import.meta.glob<string>("../../assets/spin/*.bin", {
  query: "?url",
  import: "default",
  eager: true,
});
const TURN = Math.PI * 2;
/** A machine by itself always fills this share of its picture. */
const ALONE = 0.398;

/** A soft dot of light, drawn once for each colour. */
const glows = new Map<string, HTMLCanvasElement>();
function glow(color: string) {
  let c = glows.get(color);
  if (c) return c;
  c = document.createElement("canvas");
  c.width = c.height = 64;
  const g = c.getContext("2d")!,
    f = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  f.addColorStop(0, "#fff");
  f.addColorStop(0.16, color);
  f.addColorStop(0.3, `${color}66`);
  f.addColorStop(1, `${color}00`);
  g.fillStyle = f;
  g.fillRect(0, 0, 64, 64);
  glows.set(color, c);
  return c;
}

export async function createSpin(
  canvas: HTMLCanvasElement,
  options: RackOptions & { night: boolean },
): Promise<RackModel> {
  const g = canvas.getContext("2d")!;
  let dark = options.night;
  const reels = new Map<string, Reel>();
  let stale = true;
  /** The rack stays; of the machines only the last one looked at does. */
  function reel(name: string) {
    const key = `${name}-${dark ? "night" : "day"}`;
    let it = reels.get(key);
    if (!it) {
      it = new Reel(files[`../../assets/spin/${key}.bin`], () => {
        stale = true;
      });
      it.ready.catch(() => reels.delete(key));
      reels.set(key, it);
    }
    return it;
  }
  function tidy(keep: string[]) {
    for (const [key, it] of reels)
      if (!keep.some((name) => key === `${name}-${dark ? "night" : "day"}`)) {
        it.close();
        reels.delete(key);
      }
  }
  let rack = reel("rack");
  await rack.ready;
  const { head } = rack;
  const names = head.names;

  const down = new Set<string>(),
    busy = new Map<string, number>();
  let present = new Set(names);
  let status: FaceStatus = {
    up: 0,
    total: 0,
    pods: 0,
    live: false,
    healthy: true,
  };
  const face = document.createElement("canvas");
  let minute = "";
  function paint() {
    minute = clock();
    drawFace(face, status, minute);
    stale = true;
  }
  const screen = document.createElement("canvas");
  const terminal = createTerminal(screen, !!options.reduced);

  // Springs, tuned like the ones of the 3D model.
  const spring = (at = 0) => ({ at, to: at, speed: 0 });
  type Spring = ReturnType<typeof spring>;
  const turned = spring(),
    held = spring();
  function move(s: Spring, dt: number, stiff = 85, soft = 13) {
    if (options.reduced) s.at = s.to;
    const gap = s.to - s.at;
    if (Math.abs(gap) < 0.0004 && Math.abs(s.speed) < 0.004) {
      s.speed = 0;
      if (!gap) return;
      s.at = s.to;
    } else {
      s.speed += (gap * stiff - s.speed * soft) * dt;
      s.at += s.speed * dt;
    }
    stale = true;
  }
  let scrolled = 0,
    hint = 0,
    selected: string | null = null,
    out: string | null = null, // the machine that is in the picture
    focus = 0, // how far it has come out
    opening = options.reduced ? 0 : 1, // 1 before the entrance, 2 during it
    time = 0,
    phase = 0;

  let width = 0,
    height = 0,
    scale = 1,
    left = 0,
    top = 0;
  function resize() {
    const { clientWidth: w, clientHeight: h } = canvas;
    if (!w || !h) return;
    const [pw, ph] = head.size,
      fit = Math.min(w / pw, h / ph);
    // No more pixels than the pictures have.
    const dense = Math.min(devicePixelRatio, 1 / fit);
    canvas.width = width = Math.round(w * dense);
    canvas.height = height = Math.round(h * dense);
    scale = fit * dense;
    left = (width - pw * scale) / 2;
    top = (height - ph * scale) / 2;
    g.imageSmoothingQuality = "high";
    stale = true;
  }

  const pulses = Object.keys(head.shots[0].cables ?? {}).map((name, i) => ({
    name,
    t: -0.4 * i,
    time: 1.8,
    back: false,
  }));
  const isLit = (i: number) => {
    const { name, rate, link } = head.lamps[i];
    if (down.has(name) || (link && down.has(link))) return false;
    if (!rate || options.reduced) return true;
    const beat =
      Math.sin(Math.floor(time * rate + i * 0.37) * 78.233 + i * 12.9898) *
      43758.5453;
    return beat - Math.floor(beat) > 0.38;
  };
  /** Fits a picture between four corners, as two flat halves. */
  function onto(image: HTMLCanvasElement, at: number[], w: number, h: number) {
    const [ax, ay, bx, by, cx, cy, dx, dy] = at.map((n, i) =>
      i % 2 ? n * h : n * w,
    );
    const { width: iw, height: ih } = image;
    const half = (
      m: [number, number, number, number, number, number],
      edge: [number, number][],
    ) => {
      g.save();
      g.beginPath();
      edge.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
      g.clip();
      g.transform(...m);
      g.drawImage(image, 0, 0);
      g.restore();
    };
    g.save();
    // Screens only add light, so whatever holds the phone stays in front.
    g.globalCompositeOperation = "lighter";
    const parallel = Math.hypot(bx + cx - ax - dx, by + cy - ay - dy) < 1.5;
    if (parallel)
      half(
        [
          (bx - ax) / iw,
          (by - ay) / iw,
          (cx - ax) / ih,
          (cy - ay) / ih,
          ax,
          ay,
        ],
        [
          [ax, ay],
          [bx, by],
          [dx, dy],
          [cx, cy],
        ],
      );
    else {
      // Slices follow the perspective closely enough at this size.
      const n = 24;
      for (let i = 0; i < n; i++) {
        const [p, q] = [i / n, (i + 1) / n];
        const mix = (a: number, b: number, t: number) => a + (b - a) * t;
        const x0 = mix(ax, cx, p),
          y0 = mix(ay, cy, p),
          x1 = mix(bx, dx, p),
          y1 = mix(by, dy, p),
          x2 = mix(ax, cx, q),
          y2 = mix(ay, cy, q);
        g.save();
        g.transform(
          (x1 - x0) / iw,
          (y1 - y0) / iw,
          ((x2 - x0) * n) / ih,
          ((y2 - y0) * n) / ih,
          x0,
          y0,
        );
        g.drawImage(image, 0, (ih * i) / n, iw, ih / n, 0, 0, iw, ih / n);
        g.restore();
      }
    }
    g.restore();
  }
  function lights(
    it: Reel,
    image: ImageBitmap,
    shot: Shot,
    w: number,
    h: number,
  ) {
    for (const [i, x, y, r] of shot.leds) {
      const { rate, color } = it.head.lamps[i],
        lit = isLit(i),
        size = Math.max(r * w, 0.7);
      if (lit && rate) {
        g.globalCompositeOperation = "lighter";
        const wide = size * 7;
        g.drawImage(
          glow(color),
          x * w - wide / 2,
          y * h - wide / 2,
          wide,
          wide,
        );
        g.globalCompositeOperation = "source-over";
      } else if (!lit && !rate) {
        // Steady lamps are in the picture. Put this one out by covering it with
        // what is right beside it.
        const half = r * 1.35;
        g.drawImage(
          image,
          (x + half) * image.width,
          y * image.height - half * image.width,
          half * 2 * image.width,
          half * 2 * image.width,
          (x - half) * w,
          y * h - half * w,
          half * 2 * w,
          half * 2 * w,
        );
      }
    }
  }
  function drawRack(alpha: number) {
    const now = rack.at(turned.at + scrolled + hint);
    if (!now) return;
    const [image, i] = now,
      shot = rack.head.shots[i];
    const w = head.size[0] * scale,
      h = head.size[1] * scale;
    g.save();
    g.globalAlpha = alpha;
    const back = 1 - 0.07 * focus;
    g.translate(width / 2, height / 2);
    g.scale(back, back);
    g.translate(left - width / 2, top - height / 2);
    g.drawImage(image, 0, 0, w, h);
    const { fans, phases } = rack.head;
    if (!i && fans && rack.fans.length === phases && !down.has("pve"))
      g.drawImage(
        rack.fans[Math.floor(phase) % phases],
        ...(fans.map((n) => n * scale) as [number, number, number, number]),
      );
    lights(rack, image, shot, w, h);
    if (shot.screen) onto(face, shot.screen, w, h);
    g.lineCap = "round";
    g.lineJoin = "round";
    g.strokeStyle = "#39e07c";
    g.lineWidth = w * 0.0062;
    for (const pulse of pulses) {
      const line = shot.cables?.[pulse.name];
      if (!line || pulse.t < 0 || pulse.t > 1) continue;
      const along = (pulse.back ? 1 - pulse.t : pulse.t) * 40;
      const point = (n: number) => {
        const k = Math.min(39, Math.max(0, Math.floor(n))),
          f = Math.min(1, Math.max(0, n - k));
        return [0, 1].map(
          (o) => line[k * 3 + o] * (1 - f) + line[k * 3 + 3 + o] * f,
        );
      };
      if (!line[Math.round(along) * 3 + 2]) continue;
      g.beginPath();
      for (const [n, step] of [-0.45, 0, 0.45].entries()) {
        const [x, y] = point(along + step);
        if (n) g.lineTo(x * w, y * h);
        else g.moveTo(x * w, y * h);
      }
      g.stroke();
    }
    g.restore();
  }
  const ease = (x: number) => x * x * (3 - 2 * x);
  function drawMachine(name: string) {
    const it = reel(name),
      now = it.at(held.at);
    if (!now) return;
    const [image, i] = now,
      shot = it.head.shots[i];
    const w = head.size[0] * scale,
      h = head.size[1] * scale;
    // It grows out of its own place in the rack.
    const place = rack.at(turned.at + scrolled + hint)?.[1] ?? 0,
      [px, py, pr] = rack.head.shots[place].places?.[name] ?? [0.5, 0.5, 0.2];
    const far = ease(focus),
      size = pr / ALONE + (1 - pr / ALONE) * far;
    g.save();
    g.globalAlpha = Math.min(1, focus * 2.6);
    g.translate(
      left + (px + (0.5 - px) * far) * w,
      top + (py + (0.5 - py) * far) * h,
    );
    g.scale(size, size);
    g.translate(-w / 2, -h / 2);
    g.drawImage(image, 0, 0, w, h);
    lights(it, image, shot, w, h);
    if (shot.screen) onto(name === "hermes" ? screen : face, shot.screen, w, h);
    g.restore();
  }
  function draw() {
    g.clearRect(0, 0, width, height);
    if (focus < 1) drawRack(1 - ease(Math.min(1, focus * 1.25)));
    if (focus > 0 && out) drawMachine(out);
  }

  let last = 0,
    running = false,
    drawn = 0,
    beats = "";
  function step(dt: number) {
    time += dt;
    // The entrance: once all the pictures are here, it turns round once.
    if (opening === 1 && rack.complete) {
      opening = 2;
      turned.to = TURN;
    }
    move(turned, dt, opening ? 7 : 85, opening ? 5.2 : 13);
    if (opening === 2 && turned.at === turned.to) opening = 0;
    move(held, dt);
    if (selected && selected !== out && focus === 0) out = selected;
    const here = !!out && !!reel(out).at(held.at);
    const goal = selected && selected === out && here ? 1 : 0;
    if (focus !== goal) {
      const by = options.reduced ? 1 : dt / (goal ? 0.62 : 0.42);
      focus =
        goal > focus ? Math.min(goal, focus + by) : Math.max(goal, focus - by);
      stale = true;
      if (!focus && !selected) {
        out = null;
        tidy(["rack"]);
      }
    }
    if (minute !== clock()) paint();
    if (out === "hermes" && focus > 0.6 && terminal.step(dt)) stale = true;
    if (options.reduced) return;
    for (const pulse of pulses) {
      const load = Math.sqrt(busy.get(pulse.name) ?? 0.15);
      pulse.t += dt / pulse.time;
      if (pulse.t > 1.03 || down.has(pulse.name)) {
        pulse.time = 2 - load * 0.7 + Math.random() * 0.6;
        pulse.t = -((0.2 + Math.random() * 4) * (1.15 - load)) / pulse.time;
        pulse.back = Math.random() < 0.4;
      }
      if (focus < 1 && pulse.t > 0 && pulse.t < 1) stale = true;
    }
    const before = Math.floor(phase);
    phase += dt * (14 + (busy.get("pve") ?? 0.15) * 16);
    if (Math.floor(phase) !== before && focus < 1 && rack.fans.length)
      stale = true;
    const now = head.lamps.map((_, i) => Number(isLit(i))).join("");
    if (now !== beats) stale = true;
    beats = now;
  }
  const loop = (n: number) => {
    if (!running) return;
    requestAnimationFrame(loop);
    step(Math.min(0.05, (n - last) / 1000 || 0));
    last = n;
    // At rest 30 pictures a second are plenty; none if nothing changed.
    const calm =
      turned.at === turned.to && held.at === held.to && focus % 1 === 0;
    if (!stale || (calm && n - drawn < 30)) return;
    stale = false;
    drawn = n;
    draw();
  };

  // ---- Fingers: drag to turn, tap to take out
  type Spot = Pick<PointerEvent, "clientX" | "clientY">;
  function find(e: Spot, reach: number) {
    const now = rack.at(turned.at + scrolled + hint);
    const map = now && rack.head.shots[now[1]].map;
    if (!map) return null;
    const r = canvas.getBoundingClientRect(),
      dense = width / r.width,
      [cols, rows] = head.grid,
      w = head.size[0] * scale,
      h = head.size[1] * scale;
    const x = (((e.clientX - r.left) * dense - left) / w) * cols - 0.5,
      y = (((e.clientY - r.top) * dense - top) / h) * rows - 0.5;
    let best = (reach * dense * cols) / w,
      name: string | null = null;
    for (let i = 0; i < map.length; i++) {
      const it = names[map.charCodeAt(i) - 97];
      if (!it || !present.has(it)) continue;
      const far = Math.max(
        0,
        Math.hypot((i % cols) - x, Math.floor(i / cols) - y) - 0.5,
      );
      if (far < best) {
        best = far;
        name = it;
      }
    }
    return name;
  }
  let press: {
    x: number;
    y: number;
    moved: boolean;
    speed: number;
    at: number;
  } | null = null;
  let hovered: string | null = null;
  const hover = (name: string | null) => {
    if (name === hovered) return;
    hovered = name;
    canvas.style.cursor = name ? "pointer" : "grab";
    options.onHover?.(name);
  };
  canvas.style.cursor = "grab";
  canvas.addEventListener("pointerdown", (e) => {
    press = {
      x: e.clientX,
      y: e.clientY,
      moved: false,
      speed: 0,
      at: e.timeStamp,
    };
    canvas.setPointerCapture(e.pointerId);
    // Start fetching at once: the finger is still down for a moment.
    const name = !selected && find(e, 14);
    if (name) reel(name);
  });
  canvas.addEventListener("pointermove", (e) => {
    if (!press) {
      if (e.pointerType === "mouse") hover(selected ? null : find(e, 2));
      return;
    }
    const dx = e.clientX - press.x;
    if (!press.moved && Math.hypot(dx, e.clientY - press.y) < 6) return;
    if (!press.moved) {
      press.moved = true;
      opening = 0;
      hover(null);
      options.onTouch?.();
    }
    press.speed +=
      (dx / Math.max(1, e.timeStamp - press.at) - press.speed) * 0.35;
    press.at = e.timeStamp;
    press.x = e.clientX;
    if (selected) held.to += dx * 0.011;
    else turned.to -= dx * 0.0095;
  });
  canvas.addEventListener("pointerup", (e) => {
    const was = press;
    press = null;
    if (was?.moved) {
      if (options.reduced || e.timeStamp - was.at > 60) return;
      const on = Math.min(1.6, Math.max(-1.6, was.speed * 1.5));
      if (selected) held.to += on;
      else turned.to -= on;
      return;
    }
    options.onTouch?.();
    if (selected) return options.onPick?.(null);
    const name = find(e, e.pointerType === "mouse" ? 4 : 24);
    if (name) options.onPick?.(name);
    else turned.to = Math.round(turned.to / TURN) * TURN; // Back to the front.
  });
  canvas.addEventListener("pointercancel", () => (press = null));
  canvas.addEventListener("pointerleave", () => !press && hover(null));

  resize();
  paint();
  draw();

  return {
    open() {},
    shelf() {},
    async prepare() {},
    select(name) {
      if (name === selected) return;
      selected = name;
      if (!name) return;
      hover(null);
      reel(name);
      tidy(["rack", name, ...(out ? [out] : [])]);
      held.to = 0;
      held.at = options.reduced ? 0 : -0.9;
      held.speed = 0;
      opening = 0;
      // Seen from the front, so it comes out of the right place.
      turned.to = Math.round(turned.at / TURN) * TURN;
      if (name === "hermes") terminal.restart();
    },
    setRack(next: Rack, live: boolean) {
      down.clear();
      for (const machine of next.machines) {
        const name = shownName(machine.name);
        if (!machine.up) down.add(name);
        busy.set(name, (machine.cpuPercent ?? 15) / 100);
      }
      const reported = new Set(next.machines.map((m) => shownName(m.name)));
      present = new Set(
        names.filter((n) => reported.has(n) || n === "phone" || n === "switch"),
      );
      const nodes = next.machines.filter((m) => m.kind === "node");
      const now: FaceStatus = {
        live,
        healthy: next.state !== "degraded",
        total: nodes.length,
        up: nodes.filter((m) => m.up).length,
        pods: nodes.reduce((sum, m) => sum + (m.pods ?? 0), 0),
      };
      terminal.update(next, live);
      if (JSON.stringify(now) === JSON.stringify(status)) return;
      status = now;
      paint();
    },
    async night(on) {
      if (on === dark) return;
      dark = on;
      const next = reel("rack");
      await next.ready.catch(() => {});
      if (dark !== on || !next.head) return;
      rack = next;
      if (out) await reel(out).ready.catch(() => {});
      tidy(["rack", ...(out ? [out] : [])]);
      stale = true;
    },
    turn(by) {
      scrolled = by;
      stale = true;
    },
    anchor(name) {
      const now = rack.at(turned.at + scrolled + hint);
      const place = now && rack.head.shots[now[1]].places?.[name];
      if (!place) return null;
      const dense = width / canvas.clientWidth;
      return {
        x: (left + place[0] * head.size[0] * scale) / dense,
        y: (top + place[1] * head.size[1] * scale) / dense,
      };
    },
    /** Pictures cannot slide a machine out, so the rack turns a little. */
    peek(name) {
      if (press || selected || options.reduced) return;
      const rest = Math.round(turned.to / TURN) * TURN;
      if (Math.abs(turned.to - rest) < 0.5) turned.to = rest + (name ? 0.4 : 0);
    },
    setRunning(on) {
      if (on === running) return;
      running = on;
      if (!on) return;
      last = performance.now();
      requestAnimationFrame(loop);
    },
    resize() {
      resize();
      draw();
    },
    has: (name) => present.has(name),
  };
}
