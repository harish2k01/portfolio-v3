// Puts the 3D rack on a page: loading, tooltips, hints and pausing off screen.
import { again } from "../again";
import { breathe } from "../breathe";
import type { RackModel, RackOptions } from "./rack";
import { lastKnown, type Rack } from "../../lib/rack";

export interface RackView {
  model: RackModel | null;
  selected: string | null;
  select(name: string | null): void;
  update(rack: Rack, live: boolean): void;
  /** Slides a machine forward while its name is pointed at. */
  peek(name: string | null): void;
}
export function mountRack(
  root: HTMLElement,
  options: {
    open: boolean;
    /** Waits with loading until the reader gets near. */
    later?: boolean;
    roleOf(name: string): string;
    onSelect(name: string | null): void;
  },
): RackView {
  let canvas = root.querySelector("canvas")!;
  const tip = root.querySelector<HTMLElement>("[data-tip]")!,
    note = root.querySelector<HTMLElement>("[data-note]")!;
  const back = root.querySelector<HTMLButtonElement>("[data-back]")!;
  const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const touch = matchMedia("(hover: none)").matches;
  let rack: Rack = lastKnown,
    live = false,
    over: string | null = null,
    touched = false,
    shelf = false;
  const view: RackView = {
    model: null,
    selected: null,
    select(name) {
      if (name && view.model && !view.model.has(name)) name = null;
      touched = true;
      view.selected = name;
      view.model?.select(name);
      view.model?.peek(null);
      over = null;
      root.toggleAttribute("data-out", !!name);
      hint();
      follow();
      options.onSelect(name);
    },
    update(next, on) {
      rack = next;
      live = on;
      view.model?.setRack(rack, live);
    },
    peek(name) {
      if (name) touched = true;
      if (view.selected) return;
      view.model?.peek(name);
      over = name && view.model?.has(name) ? name : null;
      if (over) label(over, options.roleOf(over));
      follow();
    },
  };
  /** Not even the pictures: show a single one, and let the list do the rest. */
  function flat() {
    attempt++; // Whatever is still on its way comes too late.
    view.model?.setRunning(false);
    view.model = null;
    root.dataset.ready = "flat";
    root.dataset.built = "";
    back.hidden = tip.hidden = true;
    note.textContent =
      "The rest of the rack didn’t load, so here’s one picture.";
  }
  function hint() {
    if (root.dataset.ready === "flat") return;
    back.hidden = !(view.selected || shelf) || root.dataset.ready === "flat";
    back.textContent = view.selected ? "Put it back" : "Push the shelf in";
    note.textContent = view.selected
      ? "Drag to turn it around"
      : shelf
        ? `${touch ? "Tap" : "Click"} iris or the phone to take it out.`
        : touch
          ? "Drag to turn. Tap a machine to see it."
          : "Drag to look around. Click a machine to take it out.";
  }
  function place(el: HTMLElement, name: string, lift: number) {
    const at = view.model?.anchor(name);
    el.hidden = !at;
    if (at)
      el.style.transform = `translate(${Math.min(canvas.clientWidth - 90, Math.max(90, at.x))}px, ${at.y - lift}px) translate(-50%, -100%)`;
  }
  function follow() {
    if (over) place(tip, over, 16);
    else tip.hidden = true;
  }
  const label = (name: string, text: string) => {
    tip.replaceChildren(
      Object.assign(document.createElement("b"), { textContent: name }),
      ` ${text}`,
    );
  };
  const goBack = () =>
    view.selected ? view.select(null) : view.model?.shelf(false);
  back.addEventListener("click", goBack);
  addEventListener("keydown", (e) => {
    if (e.key === "Escape") goBack();
  });
  hint();

  /** Draws the 3D model here, on the visitor's own graphics card. */
  async function build() {
    const [{ createRack }, models] = await Promise.all([
      again(() => import("./rack")),
      again(() => import("./models")).then(({ loadModels }) => loadModels()),
    ]);
    const model = await createRack(canvas, models, {
      ...handlers,
      open: reduced && options.open,
    });
    await breathe();
    model.setRack(rack, live);
    if (isNight()) void model.night(true);
    await model.prepare();
    return model;
  }
  /** Shows the same rack in pictures: sharp, and cool in the hand. */
  async function show() {
    root.dataset.pictures = "";
    const { createSpin } = await again(() => import("./spin"));
    return createSpin(canvas, { ...handlers, night: isNight() });
  }
  /** Browsers may take the graphics memory back at any moment, also while the
      rack is still being built. The pictures need little, so go on with those.
      Phones do it to pages in the background: wait until the page is back, and
      do not try for ever. */
  function robbed(pictures: boolean) {
    if (!pictures) return void start(true);
    if (++lost > 4) return flat();
    const resume = () => {
      if (document.hidden) return;
      document.removeEventListener("visibilitychange", resume);
      void start(true);
    };
    document.addEventListener("visibilitychange", resume);
    resume();
  }
  /** Gives up on something that takes too long while the reader is here. */
  function within<T>(seconds: number, work: Promise<T>) {
    return new Promise<T>((done, fail) => {
      const clock = setInterval(() => {
        if (document.hidden || --seconds > 0) return;
        clearInterval(clock);
        fail(new Error("It took too long"));
      }, 1000);
      work.then(done, fail).finally(() => clearInterval(clock));
    });
  }
  const isNight = () => document.documentElement.dataset.theme === "night";
  const handlers: RackOptions = {
    reduced,
    onPick: (name) => view.select(name),
    onTouch: () => {
      touched = true;
      view.model?.peek(null);
    },
    onHover: (name) => {
      if (name) touched = true;
      view.model?.peek(null);
      over = name === "door" ? null : name;
      if (over === "shelf") label("Shelf", "iris and the phone");
      else if (over) label(over, options.roleOf(over));
      follow();
    },
    onShelf: (out) => {
      shelf = out;
      hint();
    },
  };
  /** Settles once this much of it is within reach of the screen. */
  const near = (margin: string, share: number) =>
    new Promise<void>((done) => {
      if (!options.later) return done();
      const finish = () => {
        watch.disconnect();
        clearInterval(look);
        done();
      };
      const watch = new IntersectionObserver(
        (entries) => {
          if (entries[entries.length - 1].intersectionRatio >= share) finish();
        },
        { rootMargin: margin, threshold: share },
      );
      watch.observe(root);
      // Some browsers do not report it when the page comes back to the front.
      const more = parseInt(margin);
      const look = setInterval(() => {
        const { top, bottom, height } = root.getBoundingClientRect();
        const inside =
          Math.min(bottom, innerHeight + more) - Math.max(top, -more);
        if (!document.hidden && height && inside / height >= share) finish();
      }, 700);
    });
  let seen = true,
    lost = 0,
    attempt = 0;
  const pace = () => view.model?.setRunning(seen && !document.hidden);

  async function start(pictures: boolean) {
    const mine = ++attempt;
    view.model?.setRunning(false);
    view.model = null;
    shelf = false;
    try {
      await (window as { pageArrived?: Promise<void> }).pageArrived;
      await Promise.all([
        document.fonts.load('600 40px "Geist Variable"'),
        document.fonts.load('500 40px "Geist Mono Variable"'),
      ]).catch(() => {}); // Another font will do.
      if (pictures && canvas.dataset.used !== undefined) {
        // A canvas stays with the first kind of drawing it was used for.
        const fresh = canvas.cloneNode() as HTMLCanvasElement;
        canvas.replaceWith(fresh);
        canvas = fresh;
      }
      canvas.dataset.used = "";
      canvas.addEventListener(
        "webglcontextlost",
        () => mine === attempt && robbed(pictures),
        { once: true },
      );
      const model = await within(90, pictures ? show() : build());
      // It comes together in front of the reader, not before they get here.
      await near("0px", 0.35);
      if (mine !== attempt) return; // Something newer took over.
      view.model = model;
      model.setRack(rack, live);
      if (view.selected) {
        const name = view.selected;
        view.selected = null;
        view.select(name);
        touched = false;
      }
      sizes.disconnect();
      sizes.observe(canvas);
      sights.disconnect();
      sights.observe(canvas);
      pace();
      root.dataset.ready = "";
      setTimeout(
        () => (root.dataset.built = ""),
        reduced || pictures ? 0 : 5400,
      );
      if (options.open) model.open(true);
      hint();
      if (!reduced) setTimeout(nudge, options.open ? 6500 : 8000);
      if (import.meta.env.DEV) Object.assign(window, { rack: model });
    } catch (error) {
      if (mine !== attempt) return;
      console.warn("The rack is not available", error);
      if (pictures) flat();
      else void start(true);
    }
  }
  const sizes = new ResizeObserver(() => {
    view.model?.resize();
    follow();
  });
  const sights = new IntersectionObserver(([entry]) => {
    seen = entry.isIntersecting;
    pace();
  });
  document.addEventListener("visibilitychange", pace);
  addEventListener("themechange", () => void view.model?.night(isNight()));
  // The rack turns a little as the page scrolls past it.
  if (!reduced && !touch)
    addEventListener(
      "scroll",
      () => {
        const box = canvas.getBoundingClientRect();
        // Further down a page, it starts turning from the middle of the screen.
        const from = options.later
          ? box.top + scrollY - (innerHeight - box.height) / 2
          : 0;
        if (box.bottom > 0)
          view.model?.turn(
            Math.min(0.55, (Math.max(0, scrollY - from) / 900) * 0.55),
          );
      },
      { passive: true },
    );
  const track = () => {
    if (over) follow();
    requestAnimationFrame(track);
  };
  requestAnimationFrame(track);
  // Nobody has touched it yet: slide one machine forward and say what to do.
  // Once is enough; after that the rack is left in peace.
  const nudge = () => {
    if (touched || view.selected || !view.model) return;
    view.model.open(true);
    view.model.peek("zeus");
    note.dataset.tell = "";
    setTimeout(() => {
      delete note.dataset.tell;
      if (!touched) view.model?.peek(null);
    }, 4200);
  };
  // Phones and tablets have the screen for a sharp picture, but not the power
  // to draw it many times a second without getting warm.
  const handheld = matchMedia("(pointer: coarse)").matches;
  void near("900px 0px", 0.01).then(() => start(handheld));
  // After a while of looking at a drawing, the finished picture is better.
  void near("0px", 0.35).then(() =>
    setTimeout(() => (root.dataset.slow = ""), 7000),
  );
  return view;
}
