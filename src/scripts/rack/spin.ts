// The rack for phones and tablets, and for browsers without 3D. It looks and
// behaves like the 3D model, but shows pictures of it taken from all round, so
// it is sharp and cool on any device. Lights, screens and data are drawn on
// top with live readings. The pictures come from scripts/shoot.mjs, and
// turntable.ts turns them.
import { Easel, Turntable, TURN, type Place } from "../turntable";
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
/** A machine by itself always fills this share of its picture. */
const ALONE = 0.398;
/** The whole of an image: its corners, and how deep they are. */
const WHOLE = [
  [0, 0, 1],
  [1, 0, 1],
  [0, 1, 1],
  [1, 1, 1],
];

/** A colour as three shares of light. */
const mixed = (color: string) =>
  [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16) / 255);

export async function createSpin(
  canvas: HTMLCanvasElement,
  options: RackOptions & { night: boolean },
): Promise<RackModel> {
  const easel = new Easel(canvas);
  await easel.learn();
  let dark = options.night;
  const reels = new Map<string, Turntable>();
  let stale = true;
  /** The rack stays; of the machines only the last one looked at does. */
  function reel(name: string) {
    const key = `${name}-${dark ? "night" : "day"}`;
    let it = reels.get(key);
    if (!it) {
      const file = `../../assets/spin/${key}`;
      it = new Turntable(
        easel,
        files[`${file}.turn.bin`],
        files[`${file}.bin`],
        () => (stale = true),
      );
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
  const face = document.createElement("canvas"),
    faceImage = easel.texture(undefined, true, true);
  let minute = "";
  function paint() {
    minute = clock();
    drawFace(face, status, minute);
    easel.fill(faceImage, face, true);
    stale = true;
  }
  const screen = document.createElement("canvas"),
    screenImage = easel.texture(undefined, true, true);
  let typed = true, // the terminal has something new
    sent = 0;
  const terminal = createTerminal(screen, !!options.reduced);

  // Springs, tuned like the ones of the 3D model.
  const spring = (at = 0) => ({ at, to: at, speed: 0, glide: false });
  type Spring = ReturnType<typeof spring>;
  const turned = spring(),
    held = spring();
  function move(s: Spring, dt: number, stiff = 85, soft = 13) {
    if (options.reduced) s.at = s.to;
    // Let go in the middle of a drag, it runs on and slows down by itself.
    if (s.glide) {
      const left = (s.to - s.at) * Math.exp(-3.4 * dt);
      s.speed = left * 3.4;
      s.at = s.to - left;
    }
    const gap = s.to - s.at;
    if (Math.abs(gap) < 0.0004 && Math.abs(s.speed) < 0.004) {
      s.speed = 0;
      s.glide = false;
      if (!gap) return;
      s.at = s.to;
    } else if (!s.glide) {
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
  /** The four corners of something flat, as two triangles. */
  const flat = (p: number[], at: number[][], paint: number[]) =>
    [0, 1, 2, 2, 1, 3].flatMap((i) => [
      p[i * 2],
      p[i * 2 + 1],
      ...at[i],
      ...paint,
    ]);
  const square = (x: number, y: number, half: number, paint: number[]) =>
    flat(
      [
        ...[x - half, y - half, x + half, y - half],
        ...[x - half, y + half, x + half, y + half],
      ],
      WHOLE,
      paint,
    );
  /** Puts a screen between its four corners, in the right perspective. */
  function onto(image: WebGLTexture, p: number[], alpha: number) {
    // How deep each corner is follows from where the diagonals cross.
    const [ax, ay, bx, by, cx, cy, dx, dy] = p;
    const [ux, uy, vx, vy] = [dx - ax, dy - ay, cx - bx, cy - by];
    const cross = ux * vy - uy * vx;
    if (Math.abs(cross) < 1) return;
    const s = ((bx - ax) * vy - (by - ay) * vx) / cross,
      t = ((bx - ax) * uy - (by - ay) * ux) / cross;
    const deep = [1 / (1 - s), 1 / (1 - t), 1 / t, 1 / s];
    easel.ink(
      "image",
      flat(
        p,
        WHOLE.map(([u, v], i) => [u * deep[i], v * deep[i], deep[i]]),
        [1, 1, 1, alpha],
      ),
      true, // Screens only add light, so whatever holds the phone stays in front.
      image,
    );
  }
  /** From shares of a picture to places on the canvas. */
  const spot = (place: Place, x: number, y: number) => [
    place.x + (x - 0.5) * head.size[0] * place.scale,
    place.y + (y - 0.5) * head.size[1] * place.scale,
  ];
  const corners = (place: Place, at: number[]) =>
    [0, 2, 4, 6].flatMap((i) => spot(place, at[i], at[i + 1]));

  function lights(it: Turntable, angle: number, place: Place) {
    const w = head.size[0] * place.scale;
    const lamps: number[] = [],
      out: number[] = [];
    it.head.lamps.forEach(({ rate, color }, i) => {
      const lit = isLit(i);
      if (lit === !rate) return; // As it is in the picture.
      const led = it.blend(angle, (shot) => shot.leds.find((l) => l[0] === i));
      if (!led) return;
      const [, u, v, r] = led,
        [x, y] = spot(place, u, v);
      if (lit) {
        lamps.push(
          ...square(x, y, Math.max(r * w, 0.7) * 3.5, [
            ...mixed(color),
            place.alpha,
          ]),
        );
        return;
      }
      // Steady lamps are in the picture. Put this one out by covering it with
      // what is right beside it.
      const half = r * 1.35,
        tall = (half * head.size[0]) / head.size[1];
      out.push(
        ...flat(
          corners(place, [
            ...[u - half, v - tall, u + half, v - tall],
            ...[u - half, v + tall, u + half, v + tall],
          ]),
          [
            [u + half, v - tall, 1],
            [u + half * 3, v - tall, 1],
            [u + half, v + tall, 1],
            [u + half * 3, v + tall, 1],
          ],
          [1, 1, 1, place.alpha],
        ),
      );
    });
    easel.ink("image", out, false, it.beside(angle));
    easel.ink("lamp", lamps, true);
  }
  let settling = false,
    moving = false,
    passed = 0; // since the last drawing
  const around = () => turned.at + scrolled + hint;
  function drawRack(alpha: number) {
    const angle = around(),
      back = 1 - 0.07 * focus;
    const place = {
      x: width / 2 + (left + (head.size[0] * scale) / 2 - width / 2) * back,
      y: height / 2 + (top + (head.size[1] * scale) / 2 - height / 2) * back,
      scale: scale * back,
      alpha,
    };
    settling = rack.draw(angle, place, moving, passed, focus > 0) || settling;
    const { fans, phases } = rack.head,
      front = Math.abs(angle - Math.round(angle / TURN) * TURN) < 0.002;
    if (
      front &&
      fans &&
      rack.fans.length === phases &&
      !down.has("pve") &&
      rack.sharpAt(angle)
    ) {
      const [x, y, w, h] = fans,
        [iw, ih] = head.size;
      easel.ink(
        "image",
        flat(
          corners(place, [
            ...[x / iw, y / ih, (x + w) / iw, y / ih],
            ...[x / iw, (y + h) / ih, (x + w) / iw, (y + h) / ih],
          ]),
          WHOLE,
          [1, 1, 1, alpha],
        ),
        false,
        rack.fans[Math.floor(phase) % phases],
      );
    }
    lights(rack, angle, place);
    const at = rack.blend(angle, (shot) => shot.screen);
    if (at) onto(faceImage, corners(place, at), alpha);

    const thick = head.size[0] * place.scale * 0.0031,
      ink: number[] = [];
    for (const pulse of pulses) {
      if (pulse.t < 0 || pulse.t > 1) continue;
      const line = rack.blend(angle, (shot) => shot.cables?.[pulse.name]);
      if (!line) continue;
      const last = line.length / 3 - 1,
        along = (pulse.back ? 1 - pulse.t : pulse.t) * last;
      if (line[Math.round(along) * 3 + 2] < 0.5) continue;
      const point = (n: number) => {
        const k = Math.min(last - 1, Math.max(0, Math.floor(n))),
          f = Math.min(1, Math.max(0, n - k));
        return spot(
          place,
          line[k * 3] * (1 - f) + line[k * 3 + 3] * f,
          line[k * 3 + 1] * (1 - f) + line[k * 3 + 4] * f,
        );
      };
      const [a, b, c] = [-0.24, 0, 0.24].map((step) => point(along + step));
      const long = Math.hypot(c[0] - a[0], c[1] - a[1]) || 1,
        nx = (-(c[1] - a[1]) / long) * thick,
        ny = ((c[0] - a[0]) / long) * thick;
      for (const [p, q] of [
        [a, b],
        [b, c],
      ])
        ink.push(
          ...flat(
            [
              ...[p[0] + nx, p[1] + ny, p[0] - nx, p[1] - ny],
              ...[q[0] + nx, q[1] + ny, q[0] - nx, q[1] - ny],
            ],
            WHOLE,
            [0.224, 0.878, 0.486, alpha],
          ),
        );
    }
    easel.ink("plain", ink);
  }
  const ease = (x: number) => x * x * (3 - 2 * x);
  function drawMachine(name: string) {
    const it = reel(name);
    if (!it.head || !focus) return;
    // It grows out of its own place in the rack.
    const [px, py, pr] = rack.blend(
        around(),
        (shot) => shot.places?.[name],
      ) ?? [0.5, 0.5, 0.2],
      far = ease(focus);
    const place = {
      x: left + (px + (0.5 - px) * far) * head.size[0] * scale,
      y: top + (py + (0.5 - py) * far) * head.size[1] * scale,
      scale: scale * (pr / ALONE + (1 - pr / ALONE) * far),
      alpha: Math.min(1, focus * 2.6),
    };
    settling = it.draw(held.at, place, moving, passed, focus < 1) || settling;
    lights(it, held.at, place);
    const at = it.blend(held.at, (shot) => shot.screen);
    if (at)
      onto(
        name === "hermes" ? screenImage : faceImage,
        corners(place, at),
        place.alpha,
      );
  }
  function draw() {
    settling = false;
    if (out === "hermes" && typed && performance.now() - sent > 60) {
      easel.fill(screenImage, screen, true);
      typed = false;
      sent = performance.now();
    }
    easel.clear(width, height);
    if (focus < 1) drawRack(1 - ease(Math.min(1, focus * 1.25)));
    if (focus > 0 && out) drawMachine(out);
    passed = 0;
    if (settling) stale = true;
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
    const here = !!out && !!reel(out).head;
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
    if (out === "hermes" && focus > 0.6 && terminal.step(dt))
      typed = stale = true;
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
    const dt = Math.min(0.05, (n - last) / 1000 || 0);
    step(dt);
    passed += dt;
    last = n;
    // At rest 30 pictures a second are plenty; none if nothing changed.
    const turning = turned.at !== turned.to || held.at !== held.to || !!press;
    // The finished picture comes in as it slows down, not once it stands.
    moving = turning && Math.abs(turned.speed) + Math.abs(held.speed) > 0.12;
    const calm = !turning && !settling && focus % 1 === 0;
    if (!stale || (calm && n - drawn < 30)) return;
    stale = false;
    drawn = n;
    draw();
  };

  // ---- Fingers: drag to turn, tap to take out
  type Spot = Pick<PointerEvent, "clientX" | "clientY">;
  function find(e: Spot, reach: number) {
    const { map } = rack.head.shots[rack.nearest(around())];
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
    const before = press.at;
    press.speed +=
      (dx / Math.max(1, e.timeStamp - press.at) - press.speed) * 0.35;
    press.at = e.timeStamp;
    press.x = e.clientX;
    // It sticks to the finger: no spring in between.
    const [it, by] = selected ? [held, dx * 0.011] : [turned, dx * -0.0095];
    it.glide = false;
    it.at = it.to = it.at + by;
    it.speed = by / Math.max(0.004, (e.timeStamp - before) / 1000);
    stale = true;
  });
  canvas.addEventListener("pointerup", (e) => {
    const was = press;
    press = null;
    if (was?.moved) {
      const it = selected ? held : turned,
        still = options.reduced || e.timeStamp - was.at > 60,
        fast =
          Math.min(1.2, Math.max(-1.2, was.speed)) *
          (selected ? 0.011 : -0.0095) *
          1000;
      // It comes to rest where a picture was taken: that is where it is sharpest.
      const past = selected ? 0 : scrolled + hint,
        step = TURN / (selected ? reel(selected) : rack).head.count,
        goal = it.at + (still ? 0 : fast / 3.4);
      it.to = Math.round((goal + past) / step) * step - past;
      it.glide = !options.reduced;
      if (options.reduced) it.at = it.to;
      stale = true;
      return;
    }
    options.onTouch?.();
    if (selected) return options.onPick?.(null);
    const name = find(e, e.pointerType === "mouse" ? 4 : 24);
    if (name) options.onPick?.(name);
    else {
      turned.glide = false;
      turned.to = Math.round(turned.to / TURN) * TURN; // Back to the front.
    }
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
      held.glide = turned.glide = false;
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
      const place = rack.blend(around(), (shot) => shot.places?.[name]);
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
