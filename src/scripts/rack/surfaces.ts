// Drawn surfaces: powder coat, wear and labels.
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

/** Uneven sheen, as if someone had handled it. */
export function wear() {
  const c = document.createElement("canvas");
  c.width = c.height = 512;
  const g = c.getContext("2d")!;
  g.fillStyle = "#c4c4c4";
  g.fillRect(0, 0, 512, 512);
  let seed = 11;
  const rnd = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  for (let i = 0; i < 260; i++) {
    const x = rnd() * 512,
      y = rnd() * 512,
      size = 20 + rnd() * 90,
      v = rnd() > 0.5 ? 255 : 120;
    for (const ox of [0, 512, -512])
      for (const oy of [0, 512, -512]) {
        const f = g.createRadialGradient(
          x + ox,
          y + oy,
          0,
          x + ox,
          y + oy,
          size,
        );
        f.addColorStop(0, `rgba(${v},${v},${v},0.035)`);
        f.addColorStop(1, `rgba(${v},${v},${v},0)`);
        g.fillStyle = f;
        g.fillRect(x + ox - size, y + oy - size, size * 2, size * 2);
      }
  }
  for (let i = 0; i < 9000; i++) {
    const v = 150 + rnd() * 90;
    g.fillStyle = `rgba(${v},${v},${v},0.35)`;
    g.fillRect(rnd() * 512, rnd() * 512, 1.5, 1.5);
  }
  const t = new CanvasTexture(c);
  t.wrapS = t.wrapT = RepeatWrapping;
  t.repeat.set(0.045, 0.045);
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
  g.font = '700 84px "Geist Variable", sans-serif';
  g.fillText(text, 210, 58);
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}
