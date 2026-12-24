// The laptop's screen: a terminal that types the commands I would, and answers
// with the readings the site already shows.
import type { Rack } from "../../lib/rack";

const W = 1600,
  H = 900,
  LINE = 45,
  ROWS = 18;
type Tone = "plain" | "dim" | "good" | "warn";
type Line = { text: string; tone?: Tone; prompt?: boolean };
const COLOR: Record<Tone, string> = {
  plain: "#dfe3e8",
  dim: "#8d949c",
  good: "#6fdc9a",
  warn: "#ffb35c",
};

export function createTerminal(canvas: HTMLCanvasElement, reduced: boolean) {
  canvas.width = W;
  canvas.height = H;
  const g = canvas.getContext("2d")!;
  let rack: Rack | null = null,
    live = false;
  const nodes = () => rack?.machines.filter((m) => m.kind === "node") ?? [];
  const lost: Line[] = [{ text: "No live readings right now.", tone: "warn" }];
  const cell = (text: string | number, width: number) =>
    String(text).padEnd(width);
  const steps: [string, () => Line[]][] = [
    [
      "kubectl get nodes",
      () => [
        { text: "NAME      STATUS     ROLES           AGE", tone: "dim" },
        ...nodes().map((n) => ({
          text:
            cell(n.name, 10) +
            cell(n.up ? "Ready" : "NotReady", 11) +
            cell(n.role === "Control plane" ? "control-plane" : "worker", 16) +
            (n.uptimeDays === undefined ? "" : `${n.uptimeDays}d`),
          tone: n.up ? ("plain" as const) : ("warn" as const),
        })),
      ],
    ],
    [
      "kubectl top nodes",
      () =>
        live
          ? [
              { text: "NAME      CPU(%)   MEMORY(%)", tone: "dim" },
              ...nodes().map((n) => ({
                text:
                  cell(n.name, 10) +
                  cell(`${n.cpuPercent ?? "-"}%`, 9) +
                  `${n.memoryPercent ?? "-"}%`,
              })),
            ]
          : lost,
    ],
    [
      "kubectl get pods -A --no-headers | wc -l",
      () =>
        live
          ? [{ text: String(nodes().reduce((n, m) => n + (m.pods ?? 0), 0)) }]
          : lost,
    ],
    [
      "curl -s harish2k01.xyz/api/rack.json | jq .state",
      () =>
        live
          ? [
              {
                text: `"${rack!.state}"`,
                tone: rack!.state === "healthy" ? "good" : "warn",
              },
            ]
          : lost,
    ],
  ];
  let lines: Line[] = [],
    step = 0,
    typed = 0,
    clock = 0,
    due = 0.6,
    answer: Line[] | null = null,
    drawn = "",
    fresh = true;
  const say = (line: Line) => {
    lines.push(line);
    lines = lines.slice(-ROWS + 1);
  };
  function advance() {
    const [command, reply] = steps[step];
    if (answer) {
      const next = answer.shift();
      if (next) {
        say(next);
        due = 0.045;
        return;
      }
      answer = null;
      typed = 0;
      step = (step + 1) % steps.length;
      due = 2.4;
      if (!step) due = 5;
      return;
    }
    if (!step && !typed) lines = [];
    if (typed < command.length) {
      typed++;
      due = 0.035 + (Math.sin(typed * 12.9898 + step) * 0.5 + 0.5) * 0.07;
      return;
    }
    say({ text: command, prompt: true });
    answer = reply();
    typed = -1;
    due = 0.32;
  }
  function paint() {
    g.fillStyle = "#0f1215";
    g.fillRect(0, 0, W, H);
    g.fillStyle = "#1c2025";
    g.fillRect(0, 0, W, 54);
    g.font = '500 25px "Geist Mono Variable", monospace';
    g.textBaseline = "alphabetic";
    g.textAlign = "center";
    g.fillStyle = "#9aa1a8";
    g.fillText("harish@olympus: ~", W / 2, 36);
    g.textAlign = "left";
    g.font = '500 33px "Geist Mono Variable", monospace';
    let y = 104;
    const start = (text: string) => {
      g.fillStyle = "#6fdc9a";
      g.fillText("harish@olympus", 40, y);
      const at = 40 + g.measureText("harish@olympus").width;
      g.fillStyle = "#8d949c";
      g.fillText(":~$", at, y);
      const from = at + g.measureText(":~$ ").width;
      g.fillStyle = "#f4f6f8";
      g.fillText(text, from, y);
      return from + g.measureText(text).width;
    };
    for (const line of lines) {
      if (line.prompt) start(line.text);
      else {
        g.fillStyle = COLOR[line.tone ?? "plain"];
        g.fillText(line.text, 40, y);
      }
      y += LINE;
    }
    if (!answer) {
      const end = start(steps[step][0].slice(0, Math.max(0, typed)));
      if (reduced || clock % 1.06 < 0.56) {
        g.fillStyle = "#dfe3e8";
        g.fillRect(end + 4, y - 27, 17, 34);
      }
    }
  }
  return {
    update(next: Rack, on: boolean) {
      rack = next;
      live = on;
      fresh = true;
    },
    restart() {
      lines = [];
      step = typed = 0;
      answer = null;
      due = 0.5;
      if (reduced)
        for (const [command, reply] of steps.slice(0, 2)) {
          say({ text: command, prompt: true });
          reply().forEach(say);
          step = 2;
        }
      fresh = true;
    },
    /** Moves on by `dt` seconds; true when the picture changed. */
    step(dt: number) {
      clock += dt;
      if (!reduced && (due -= dt) <= 0) {
        advance();
        fresh = true;
      }
      const key = String(clock % 1.06 < 0.56);
      if (!fresh && (reduced || key === drawn)) return false;
      drawn = key;
      fresh = false;
      paint();
      return true;
    },
  };
}
