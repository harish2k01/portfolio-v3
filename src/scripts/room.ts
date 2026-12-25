// The surroundings a model reflects, ready made. Working them out takes the
// graphics card a while, in a number format that some phones draw as plain
// black. So scripts/rooms.mjs does it ahead of time, and here the result only
// has to be handed over.
import {
  CubeTexture,
  DataTexture,
  LinearFilter,
  LinearMipmapLinearFilter,
  RGBFormat,
  ShaderChunk,
  UnsignedInt5999Type,
} from "three";
import { fetchAgain } from "./again";

/** How large three.js makes its own, and how many smaller steps those have. */
const FULL = 8, // 2 ** 8 = 256 pixels
  STEPS = 5;
/** The sides of ours, from mirror to matt. */
export const sides = (first: number) =>
  Array.from({ length: Math.log2(first) - 2 }, (_, i) => first >> i);

// Ours start one or more steps lower, so count from what the texture has.
ShaderChunk.envmap_common_pars_fragment =
  ShaderChunk.envmap_common_pars_fragment.replace(
    "return ENVMAP_MAX_LOD * r * ( 2.0 - r );",
    `return max( 0.0, ${STEPS}.0 * r * ( 2.0 - r ) - ${FULL}.0 + log2( float( textureSize( envMap, 0 ).x ) ) );`,
  );
ShaderChunk.envmap_physical_pars_fragment =
  ShaderChunk.envmap_physical_pars_fragment.replace(
    "envMapRotation * worldNormal, ENVMAP_MAX_LOD )",
    "envMapRotation * worldNormal, 16.0 )",
  );

export async function loadRoom(url: string) {
  const data = new Uint32Array(await (await fetchAgain(url)).arrayBuffer());
  let at = 0;
  const first = [32, 64, 128, 256].find(
    (side) => sides(side).reduce((n, s) => n + s * s * 6, 0) === data.length,
  );
  if (!first) throw new Error(`Not a room: ${url}`);
  const steps = sides(first).map((side) => {
    const cube = new CubeTexture(
      Array.from({ length: 6 }, () => {
        const face = data.subarray(at, (at += side * side));
        return new DataTexture(
          face,
          side,
          side,
          RGBFormat as never,
          UnsignedInt5999Type,
        );
      }) as never,
    );
    // Otherwise three.js asks the list of six for its width.
    return Object.defineProperty(cube, "width", { value: side });
  });
  const [room, ...smaller] = steps;
  Object.assign(room, {
    format: RGBFormat,
    type: UnsignedInt5999Type,
    minFilter: LinearMipmapLinearFilter,
    magFilter: LinearFilter,
    generateMipmaps: false,
    isPMREMTexture: true,
    mipmaps: smaller,
    needsUpdate: true,
  });
  return room;
}
