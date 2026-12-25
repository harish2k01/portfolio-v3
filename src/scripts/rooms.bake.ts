// Development tool, never shipped: works out the surroundings once, for
// room.ts. scripts/rooms.mjs runs it.
import {
  EquirectangularReflectionMapping,
  PMREMGenerator,
  WebGLRenderer,
  type Texture,
} from "three";
import { HDRLoader } from "three/addons/loaders/HDRLoader.js";
import studioUrl from "../assets/models/studio.hdr?url";
import { studio } from "./car/car";
import { sides } from "./room";

/** Three numbers of 9 bits that share an exponent of 5. */
function pack(r: number, g: number, b: number) {
  const top = Math.max(r, g, b);
  if (!(top > 1e-6)) return 0;
  let e = Math.max(-16, Math.floor(Math.log2(top))) + 16;
  if (Math.round(top / 2 ** (e - 24)) > 511) e++;
  const n = (v: number) =>
    Math.min(511, Math.max(0, Math.round(v / 2 ** (e - 24))));
  return ((e << 27) | (n(b) << 18) | (n(g) << 9) | n(r)) >>> 0;
}

function text(bytes: Uint8Array) {
  let all = "";
  for (let i = 0; i < bytes.length; i += 32768)
    all += String.fromCharCode(...bytes.subarray(i, i + 32768));
  return btoa(all);
}

export async function bakeRoom(name: "rack" | "car-day" | "car-night") {
  const renderer = new WebGLRenderer();
  let map: Texture;
  if (name === "rack") {
    const hdr = await new HDRLoader().loadAsync(studioUrl);
    hdr.mapping = EquirectangularReflectionMapping;
    map = new PMREMGenerator(renderer).fromEquirectangular(hdr).texture;
  } else map = studio(renderer, name === "car-night");
  const gl = renderer.getContext() as WebGL2RenderingContext;
  const from = (
    renderer.properties.get(map) as unknown as { __webglTexture: WebGLTexture }
  ).__webglTexture;
  gl.bindFramebuffer(gl.FRAMEBUFFER, gl.createFramebuffer());
  const out: number[] = [];
  // Hardly anything in the rack is a mirror, but the car is.
  const first = name === "rack" ? 64 : 128,
    top = Math.log2(256 / first);
  sides(first).forEach((side, i) => {
    // Three.js looks at pictures mirrored, and at what it drew itself not. So
    // left and right change places here.
    for (const face of [1, 0, 2, 3, 4, 5]) {
      gl.framebufferTexture2D(
        gl.FRAMEBUFFER,
        gl.COLOR_ATTACHMENT0,
        gl.TEXTURE_CUBE_MAP_POSITIVE_X + face,
        from,
        top + i,
      );
      const px = new Float32Array(side * side * 4);
      gl.readPixels(0, 0, side, side, gl.RGBA, gl.FLOAT, px);
      for (let y = 0; y < side; y++)
        for (let x = side - 1; x >= 0; x--) {
          const p = (y * side + x) * 4;
          out.push(pack(px[p], px[p + 1], px[p + 2]));
        }
    }
  });
  const error = gl.getError();
  if (error) throw new Error(`WebGL error ${error}`);
  return text(new Uint8Array(new Uint32Array(out).buffer));
}

/** The soft shadow the whole rack throws on the floor, seen from above. */
export async function bakeFloor() {
  const { createRack } = await import("./rack/rack");
  const { loadModels } = await import("./rack/models");
  const { lastKnown } = await import("../lib/rack");
  const canvas = document.createElement("canvas");
  canvas.style.cssText = "position:fixed;inset:0;width:300px;height:280px";
  document.body.replaceChildren(canvas);
  const model = await createRack(canvas, await loadModels(), {
    open: true,
    reduced: true,
  });
  const { studio } = canvas as unknown as { studio: any };
  studio.foldDoor(4.5);
  model.setRack(lastKnown, true);
  await model.prepare();
  for (let i = 0; i < 2000 && studio.shaded() < 256; i++) studio.step(0.1);
  const { renderer, floorPaint } = studio;
  const gl = renderer.getContext() as WebGL2RenderingContext;
  gl.bindFramebuffer(gl.FRAMEBUFFER, gl.createFramebuffer());
  gl.framebufferTexture2D(
    gl.FRAMEBUFFER,
    gl.COLOR_ATTACHMENT0,
    gl.TEXTURE_2D,
    renderer.properties.get(floorPaint.uniforms.map.value).__webglTexture,
    0,
  );
  const side = 640,
    px = new Float32Array(side * side * 4);
  gl.readPixels(0, 0, side, side, gl.RGBA, gl.FLOAT, px);
  // The shader in rack.ts multiplies by 0.4 again.
  const grey = new Uint8Array(side * side);
  for (let i = 0; i < grey.length; i++)
    grey[i] = Math.min(255, Math.round((px[i * 4 + 3] / 0.4) * 255));
  return text(grey);
}
