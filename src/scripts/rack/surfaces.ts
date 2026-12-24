// Drawn surfaces: powder coat, the Raspberry Pi's board and keyboard legends.
import {
  CanvasTexture,
  RepeatWrapping,
  SRGBColorSpace,
  Vector3,
  type BufferGeometry,
} from "three";

function random(seed: number) {
  return () => (seed = (seed * 48271) % 2147483647) / 2147483647;
}
function canvas(w: number, h: number) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return [c, c.getContext("2d")!] as const;
}

/** The fine orange peel of powder-coated steel and moulded plastic. */
export function coat(size: number, dots: number, radius: number, tile: number) {
  const [c, g] = canvas(size, size);
  const rnd = random(19);
  g.fillStyle = "#808080";
  g.fillRect(0, 0, size, size);
  for (let i = 0; i < dots; i++) {
    const x = rnd() * size,
      y = rnd() * size,
      r = radius * (0.5 + rnd()),
      v = rnd() > 0.5 ? 255 : 0;
    for (const ox of [0, size, -size])
      for (const oy of [0, size, -size]) {
        if (
          x + ox < -r ||
          x + ox > size + r ||
          y + oy < -r ||
          y + oy > size + r
        )
          continue;
        const f = g.createRadialGradient(x + ox, y + oy, 0, x + ox, y + oy, r);
        f.addColorStop(0, `rgba(${v},${v},${v},0.3)`);
        f.addColorStop(1, `rgba(${v},${v},${v},0)`);
        g.fillStyle = f;
        g.fillRect(x + ox - r, y + oy - r, r * 2, r * 2);
      }
  }
  const t = new CanvasTexture(c);
  t.wrapS = t.wrapT = RepeatWrapping;
  t.repeat.setScalar(1 / tile);
  t.anisotropy = 8;
  return t;
}
/** Lays textures flat on every face at real size, whatever the shape. */
export function realSize(geometry: BufferGeometry) {
  const { position, normal, uv } = geometry.attributes;
  if (!normal || !uv) return geometry;
  const p = new Vector3(),
    n = new Vector3();
  for (let i = 0; i < position.count; i++) {
    p.fromBufferAttribute(position as never, i);
    n.fromBufferAttribute(normal as never, i);
    const x = Math.abs(n.x),
      y = Math.abs(n.y),
      z = Math.abs(n.z);
    if (z >= x && z >= y) uv.setXY(i, p.x, p.y);
    else if (y >= x) uv.setXY(i, p.x, p.z);
    else uv.setXY(i, p.z, p.y);
  }
  return geometry;
}

/** A Raspberry Pi 3 board seen from above: 8.5 by 5.6 centimetres. */
export function board() {
  const [c, g] = canvas(1700, 1120);
  const rnd = random(5),
    S = 200;
  g.fillStyle = "#17603a";
  g.fillRect(0, 0, 1700, 1120);
  g.lineCap = "round";
  for (let i = 0; i < 230; i++) {
    // Traces run straight, then turn by 45 degrees.
    let x = rnd() * 1700,
      y = rnd() * 1120,
      a = Math.floor(rnd() * 8) * (Math.PI / 4);
    g.strokeStyle = rnd() > 0.4 ? "rgba(58,150,92,0.75)" : "rgba(10,62,34,0.7)";
    g.lineWidth = 3 + rnd() * 3;
    g.beginPath();
    g.moveTo(x, y);
    for (let k = 0; k < 3; k++) {
      const l = 40 + rnd() * 190;
      x += Math.cos(a) * l;
      y += Math.sin(a) * l;
      g.lineTo(x, y);
      a += (rnd() > 0.5 ? 1 : -1) * (Math.PI / 4);
    }
    g.stroke();
    g.fillStyle = "#c8b06a";
    g.beginPath();
    g.arc(x, y, 5, 0, 7);
    g.fill();
    g.fillStyle = "#0d2c1a";
    g.beginPath();
    g.arc(x, y, 2.2, 0, 7);
    g.fill();
  }
  for (let i = 0; i < 210; i++) {
    // Pads with tiny parts on them.
    const x = 60 + rnd() * 1560,
      y = 170 + rnd() * 880,
      up = rnd() > 0.5;
    const w = up ? 12 : 26,
      h = up ? 26 : 12;
    g.fillStyle = "#c9ccd0";
    g.fillRect(x, y, w, h);
    g.fillStyle = rnd() > 0.45 ? "#16171a" : "#a58a62";
    if (up) g.fillRect(x, y + 6, w, h - 12);
    else g.fillRect(x + 6, y, w - 12, h);
  }
  g.strokeStyle = "rgba(240,244,240,0.85)";
  g.lineWidth = 4;
  g.strokeRect(0.62 * S, 0.08 * S, 5.4 * S, 0.62 * S);
  g.fillStyle = "rgba(240,244,240,0.92)";
  g.font = '600 44px "Geist Variable", sans-serif';
  g.fillText("Raspberry Pi 3", 330, 220);
  g.font = '500 26px "Geist Variable", sans-serif';
  g.fillText("GPIO", 1240, 186);
  for (const [x, y] of [
    [0.35, 0.35],
    [6.15, 0.35],
    [0.35, 5.25],
    [6.15, 5.25],
  ]) {
    g.fillStyle = "#cbb573";
    g.beginPath();
    g.arc(x * S, y * S, 46, 0, 7);
    g.fill();
    g.fillStyle = "#0a0b0b";
    g.beginPath();
    g.arc(x * S, y * S, 27, 0, 7);
    g.fill();
  }
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}
/** Markings on a chip. */
export function chip(lines: string[]) {
  const [c, g] = canvas(256, 256);
  g.fillStyle = "#17181a";
  g.fillRect(0, 0, 256, 256);
  g.fillStyle = "#8f9499";
  g.font = '500 30px "Geist Mono Variable", monospace';
  lines.forEach((line, i) => g.fillText(line, 26, 92 + i * 42));
  g.beginPath();
  g.arc(32, 32, 8, 0, 7);
  g.fill();
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

const KEYS = [
  ["`", ..."1234567890-=", "del"],
  ["tab", ..."QWERTYUIOP[]", "\\"],
  ["caps", ..."ASDFGHJKL;'", "enter", ""],
  ["shift", ..."ZXCVBNM,./", "shift", "↑", ""],
  ["ctrl", "fn", "win", "alt", "", "alt", "ctrl", "←", "→"],
];
/** Legends for the laptop's keys, 28 by 10 centimetres, clear between them. */
export function legends() {
  const [c, g] = canvas(2240, 800);
  g.fillStyle = "#dfe2e6";
  g.textAlign = "center";
  g.textBaseline = "middle";
  KEYS.forEach((keys, line) =>
    keys.forEach((key, i) => {
      const gap = keys.length === 9 ? 2.95 : 1.92;
      g.font = `500 ${key.length > 1 ? 26 : 46}px "Geist Variable", sans-serif`;
      g.fillText(
        key,
        1120 + (i - (keys.length - 1) / 2) * gap * 80,
        400 + (line - 2) * 1.82 * 80,
      );
    }),
  );
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}
/** A strip from a label maker. */
export function tape(text: string) {
  const [c, g] = canvas(420, 110);
  g.fillStyle = "#f1f0ea";
  g.fillRect(0, 0, 420, 110);
  g.fillStyle = "#1a1b1d";
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.font = '600 62px "Geist Variable", sans-serif';
  g.fillText(text, 210, 58);
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}
