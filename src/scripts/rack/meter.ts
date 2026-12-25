// Shows how smoothly the rack runs, for pages opened with ?fps at the end. A
// screenshot of it says what a phone I do not have in my hands is up to.
import type { RackModel } from "./rack";

export function meter(model: () => RackModel | null) {
  document.querySelector("[data-meter]")?.remove();
  const box = Object.assign(document.createElement("pre"), {
    ariaHidden: "true",
  });
  box.dataset.meter = "";
  box.style.cssText =
    "position:fixed;left:8px;bottom:8px;z-index:99;margin:0;padding:8px 10px;border-radius:8px;background:#000c;color:#fff;font:12px/1.5 ui-monospace,monospace;pointer-events:none;white-space:pre-wrap;max-width:80vw";
  document.body.append(box);
  const show = () => {
    const stats = model()?.stats() ?? { rack: "not running" };
    box.textContent = Object.entries(stats)
      .map(([name, value]) => `${name}: ${value}`)
      .join("\n");
  };
  show();
  const clock = setInterval(
    () => (box.isConnected ? show() : clearInterval(clock)),
    500,
  );
}
