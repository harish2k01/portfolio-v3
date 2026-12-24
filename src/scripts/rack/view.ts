// Puts the 3D rack on a page: loading, tooltips, hints and pausing off screen.
import type { RackModel } from "./rack";
import { lastKnown, type Rack } from "../../lib/rack";

export interface RackView {
  model: RackModel | null;
  selected: string | null;
  select(name: string | null): void;
  update(rack: Rack, live: boolean): void;
  /** Slides a machine forward while its name is pointed at. */
  peek(name: string | null): void;
  /** Small labels pinned to machines, such as the version running there. */
  tags(items: { at: string; text: string; tone: string }[]): void;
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
  const back = root.querySelector<HTMLButtonElement>("[data-back]")!,
    pins = root.querySelector<HTMLElement>("[data-pins]")!;
  const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const touch = matchMedia("(hover: none)").matches;
  let rack: Rack = lastKnown,
    live = false,
    over: string | null = null,
    touched = false,
    pinned: { at: string; el: HTMLElement }[] = [];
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
      back.hidden = !name || root.dataset.ready === "flat";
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
      if (!view.selected) view.model?.peek(name);
    },
    tags(items) {
      pinned = items.map(({ at, text, tone }) => {
        const el = document.createElement("span");
        el.textContent = text;
        el.dataset.tone = tone;
        return { at, el };
      });
      pins.replaceChildren(...pinned.map((p) => p.el));
      follow();
    },
  };
  function hint() {
    note.textContent = view.selected
      ? "Drag to turn it around"
      : `Drag to look around. ${touch ? "Tap" : "Click"} a machine to take it out.`;
  }
  function place(el: HTMLElement, name: string, lift: number) {
    const at = view.model?.anchor(name);
    el.hidden = !at || (!!view.selected && el !== tip);
    if (at)
      el.style.transform = `translate(${Math.min(canvas.clientWidth - 90, Math.max(90, at.x))}px, ${at.y - lift}px) translate(-50%, -100%)`;
  }
  function follow() {
    if (over) place(tip, over, 16);
    else tip.hidden = true;
    pinned.forEach((p) => place(p.el, p.at, -8));
  }
  const label = (name: string, text: string) => {
    tip.replaceChildren(
      Object.assign(document.createElement("b"), { textContent: name }),
      ` ${text}`,
    );
  };
  back.addEventListener("click", () => view.select(null));
  addEventListener("keydown", (e) => {
    if (e.key === "Escape" && view.selected) view.select(null);
  });
  hint();

  async function start() {
    try {
      const [{ createRack }, models] = await Promise.all([
        import("./rack"),
        import("./models").then(({ loadModels }) => loadModels()),
        document.fonts.load('600 40px "Geist Variable"'),
        document.fonts.load('500 40px "Geist Mono Variable"'),
      ]);
      const model = createRack(canvas, models, {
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
          if (over) label(over, options.roleOf(over));
          follow();
        },
      });
      view.model = model;
      model.setRack(rack, live);
      const night = () =>
        model.night(document.documentElement.dataset.theme === "night");
      night();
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
      let seen = true;
      const update = () => model.setRunning(seen && !document.hidden);
      new IntersectionObserver(([entry]) => {
        seen = entry.isIntersecting;
        update();
      }).observe(canvas);
      document.addEventListener("visibilitychange", update);
      update();
      const track = () => {
        if (over || pinned.length) follow();
        requestAnimationFrame(track);
      };
      requestAnimationFrame(track);
      root.dataset.ready = "";
      if (options.open) setTimeout(() => model.open(true), 350);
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
      if (!reduced) setTimeout(nudge, options.open ? 2600 : 5000);
      if (import.meta.env.DEV) Object.assign(window, { rack: model });
    } catch (error) {
      console.warn("3D view unavailable", error); // No WebGL: the picture and the list remain.
      root.dataset.ready = "flat";
      back.hidden = true;
      note.textContent =
        "Your browser can’t draw the 3D version, so here’s a picture.";
    }
  }
  if (document.readyState === "complete") void start();
  else addEventListener("load", () => void start());
  return view;
}
