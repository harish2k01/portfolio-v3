// Puts the 3D rack on a page: loading, tooltips, hints and pausing off screen.
import { again } from "../again";
import { breathe } from "../breathe";
import type { RackModel } from "./rack";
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
    roleOf(name: string): string;
    onSelect(name: string | null): void;
  },
): RackView {
  const canvas = root.querySelector("canvas")!,
    tip = root.querySelector<HTMLElement>("[data-tip]")!,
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
  /** No 3D here: show the picture, and let the list do the rest. */
  function flat() {
    view.model?.setRunning(false);
    view.model = null;
    root.dataset.ready = "flat";
    root.dataset.built = "";
    back.hidden = tip.hidden = true;
    note.textContent = "The 3D version didn’t load, so here’s a picture.";
  }
  function hint() {
    if (root.dataset.ready === "flat") return;
    back.hidden = !(view.selected || shelf) || root.dataset.ready === "flat";
    back.textContent = view.selected ? "Put it back" : "Push the shelf in";
    note.textContent = view.selected
      ? "Drag to turn it around"
      : shelf
        ? `${touch ? "Tap" : "Click"} iris or the phone to take it out.`
        : `Drag to look around. ${touch ? "Tap" : "Click"} a machine to take it out.`;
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

  async function start() {
    try {
      await (window as { pageArrived?: Promise<void> }).pageArrived;
      const [{ createRack }, models] = await Promise.all([
        again(() => import("./rack")),
        again(() => import("./models")).then(({ loadModels }) => loadModels()),
        document.fonts.load('600 40px "Geist Variable"'),
        document.fonts.load('500 40px "Geist Mono Variable"'),
      ]);
      const model = await createRack(canvas, models, {
        open: reduced && options.open,
        reduced,
        onPick: (name) => view.select(name),
        onTouch: () => {
          touched = true;
          model.peek(null);
        },
        onHover: (name) => {
          if (name) touched = true;
          model.peek(null);
          over = name === "door" ? null : name;
          if (over === "shelf") label("Shelf", "iris and the phone");
          else if (over) label(over, options.roleOf(over));
          follow();
        },
        onShelf: (out) => {
          shelf = out;
          hint();
        },
      });
      await breathe();
      model.setRack(rack, live);
      const night = () =>
        void model.night(document.documentElement.dataset.theme === "night");
      night();
      await model.prepare();
      view.model = model;
      model.setRack(rack, live);
      // The rack turns a little as the page scrolls past it.
      if (!reduced && !touch)
        addEventListener(
          "scroll",
          () => {
            const box = canvas.getBoundingClientRect();
            if (box.bottom > 0)
              model.turn(Math.min(0.55, (Math.max(0, scrollY) / 900) * 0.55));
          },
          { passive: true },
        );
      addEventListener("themechange", night);
      if (view.selected) {
        const name = view.selected;
        view.selected = null;
        view.select(name);
        touched = false;
      }
      new ResizeObserver(() => {
        model.resize();
        follow();
      }).observe(canvas);
      // Phones may take the graphics memory back while the page is away.
      canvas.addEventListener("webglcontextlost", flat);
      let seen = true;
      const update = () =>
        model.setRunning(seen && !document.hidden && view.model === model);
      new IntersectionObserver(([entry]) => {
        seen = entry.isIntersecting;
        update();
      }).observe(canvas);
      document.addEventListener("visibilitychange", update);
      update();
      const track = () => {
        if (over) follow();
        requestAnimationFrame(track);
      };
      requestAnimationFrame(track);
      root.dataset.ready = "";
      setTimeout(() => (root.dataset.built = ""), reduced ? 0 : 5400);
      if (options.open) model.open(true);
      // Nobody has touched it yet: slide one machine forward and say what to do.
      let shown = 0;
      const nudge = () => {
        if (touched || view.selected || shown++ > 2) return;
        model.open(true);
        model.peek("zeus");
        note.dataset.tell = "";
        setTimeout(() => {
          delete note.dataset.tell;
          if (touched) return;
          model.peek(null);
          setTimeout(nudge, 7000);
        }, 4200);
      };
      if (!reduced) setTimeout(nudge, options.open ? 6500 : 8000);
      if (import.meta.env.DEV) Object.assign(window, { rack: model });
    } catch (error) {
      console.warn("3D view unavailable", error); // No WebGL: the picture and the list remain.
      flat();
    }
  }
  void start();
  return view;
}
