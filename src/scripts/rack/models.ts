// Loads the machines. Their shapes come from models/ (built in Blender), each
// with a picture of how much light reaches every point. Paint and metal are
// mixed here, so they match the cabinet around them.
import {
  Box3,
  BoxGeometry,
  BufferAttribute,
  Color,
  EquirectangularReflectionMapping,
  FrontSide,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  TextureLoader,
  Texture,
  Vector3,
  type BufferGeometry,
} from "three";
import { DRACOLoader } from "three/addons/loaders/DRACOLoader.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { HDRLoader } from "three/addons/loaders/HDRLoader.js";
import decoderJs from "three/addons/libs/draco/gltf/draco_wasm_wrapper.js?url";
import decoderWasm from "three/addons/libs/draco/gltf/draco_decoder.wasm?url";
import studioUrl from "../../assets/models/studio.hdr?url";
import floorUrl from "../../assets/models/rack.floor.webp?url";
import roomUrl from "../../assets/models/rack.room?url";
import { again, fetchAgain, within } from "../again";
import { steps } from "../breathe";
import { loadRoom } from "../room";
import { coat, realSize, wear } from "./surfaces";

const files = import.meta.glob<string>("../../assets/models/*.{glb,webp}", {
  query: "?url",
  import: "default",
  eager: true,
});
const NAMES = [
  "mini",
  "switch",
  "laptop",
  "pi",
  "phone",
  "stand",
  "pve",
] as const;
export type ModelName = (typeof NAMES)[number];

// colour, roughness, metalness, grain, clear coat
type Paint = [string, number, number, number?, number?];
const PAINT: Record<string, Paint> = {
  shell: ["#17181a", 0.5, 0, 0.045],
  metal: ["#202124", 0.46, 0.45, 0.045],
  dark: ["#040405", 0.95, 0],
  chrome: ["#cfd2d6", 0.16, 1],
  steel: ["#92969b", 0.34, 1],
  alu: ["#a4a7ab", 0.4, 0.85, 0.05],
  key: ["#b1b4b7", 0.5, 0.2],
  gold: ["#d3a94c", 0.28, 1],
  usb: ["#1446a8", 0.45, 0],
  vga: ["#1d4fb5", 0.45, 0],
  ink: ["#d9dbde", 0.6, 0],
  inkdark: ["#0c0d0f", 0.6, 0],
  white: ["#e2e0da", 0.44, 0, 0.08],
  red: ["#b3103a", 0.42, 0, 0.08],
  glass: ["#030304", 0.07, 0, 0, 1],
  back: ["#08090b", 0.1, 0.25, 0, 1],
  frame: ["#1a1b1e", 0.24, 0.75],
  pcb: ["#0d4a2a", 0.42, 0],
  pcbblack: ["#0c0d0f", 0.4, 0],
  chip: ["#111214", 0.55, 0],
  fan: ["#292b2f", 0.42, 0],
  sleeve: ["#121315", 0.75, 0],
  wirered: ["#8d1420", 0.5, 0],
  wireyellow: ["#c49a1e", 0.5, 0],
  sticker: ["#d9d9d4", 0.6, 0],
  orange: ["#d8481c", 0.5, 0],
  rubber: ["#0d0d0e", 0.85, 0],
  ledoff: ["#7d8f83", 0.22, 0, 0, 1],
  led: ["#0e2a16", 0.3, 0],
  ledred: ["#3a0d0a", 0.3, 0],
  ledamber: ["#3a2509", 0.3, 0],
};
const GLOW: Record<string, string> = {
  led: "#35e06f",
  ledred: "#ff3126",
  ledamber: "#ffb02e",
};

/** What throws a shadow in the plain version: walls and lids. The baked shade
    is enough for everything small inside. */
const LARGE = new Set("shell metal alu white red back frame steel".split(" "));

/** One copy of a machine: its moving parts by name, and its lamps. */
export interface Machine3D {
  root: Group;
  parts: Record<string, Group>;
  lamps: Record<string, Mesh>;
}
export interface Models {
  take(name: ModelName): Machine3D;
  /** What everything reflects: a photo of a studio, or that, ready made. */
  studio: Texture;
  /** The shadow on the floor, for the plain version. */
  floor: Texture | null;
  grain: Texture;
  worn: Texture;
}

/** Unpacks the picture away from the page, where the browser can do that. */
async function picture(url: string): Promise<Texture> {
  try {
    const file = await (await fetchAgain(url)).blob();
    const texture = new Texture(
      await within(
        6,
        createImageBitmap(file, { colorSpaceConversion: "none" }),
      ),
    );
    texture.needsUpdate = true;
    return texture;
  } catch {
    return new TextureLoader().loadAsync(url);
  }
}

export async function loadModels(plain = false): Promise<Models> {
  // The unpacker is fetched here, because it would not try twice by itself.
  const local = async (url: string) =>
    URL.createObjectURL(await (await fetchAgain(url)).blob());
  const tools = Promise.all([local(decoderJs), local(decoderWasm)]);
  const unpackers: DRACOLoader[] = [];
  const unpacker = tools.then(([js, wasm]) => () => {
    const draco = new DRACOLoader().setDecoderPath({ js, wasm } as never);
    unpackers.push(draco);
    return new GLTFLoader().setDRACOLoader(draco);
  });
  const shared = unpacker.then((make) => make());
  const shape = async (from: string) => {
    const file = fetchAgain(from).then((reply) => reply.arrayBuffer());
    const loader = await shared,
      data = await file;
    // A helper in the background may fall silent, without an error. Then a
    // fresh one does it.
    return within(8, loader.parseAsync(data, "")).catch(async () =>
      within(20, (await unpacker)().parseAsync(data, "")),
    );
  };
  const url = (file: string) => files[`../../assets/models/${file}`];
  const pause = steps();
  const grain = coat(512, 5200, 6, 4.2);
  await pause();
  const worn = wear();
  await pause();
  const shapes = new Map<ModelName, Machine3D>();

  async function load(name: ModelName) {
    const [{ scene }, shade] = await Promise.all([
      shape(url(`${name}.glb`)),
      // Half the size is a quarter of the memory, which phones are short of.
      picture(url(`${name}${plain ? ".half" : ""}.webp`)),
    ]);
    shade.flipY = false;
    shade.channel = 1;
    shade.anisotropy = 4;
    const paints = new Map<string, MeshStandardMaterial>();
    const paint = (key: string) => {
      const known = paints.get(key);
      if (known) return known;
      const [color, roughness, metalness, bump = 0, coated = 0] =
        PAINT[key] ?? PAINT.shell;
      const rough = bump > 0;
      const material = new (
        coated ? MeshPhysicalMaterial : MeshStandardMaterial
      )({
        color,
        metalness,
        // The worn look averages 0.8, so aim a little higher.
        roughness: rough ? roughness * 1.25 : roughness,
        roughnessMap: rough ? worn : null,
        bumpMap: rough ? grain : null,
        bumpScale: bump,
        aoMap: shade,
        side: FrontSide,
      });
      if (coated)
        Object.assign(material, {
          clearcoat: coated,
          clearcoatRoughness: 0.04,
        });
      if (GLOW[key]) {
        material.emissive = new Color(GLOW[key]);
        material.emissiveIntensity = 0;
      }
      paints.set(key, material);
      return material;
    };
    const root = new Group(),
      parts: Record<string, Group> = {},
      lamps: Record<string, Mesh> = {};
    scene.updateMatrixWorld(true);
    for (const node of [...scene.children]) {
      const meshes: Mesh[] = [];
      node.traverse((o) => void (o instanceof Mesh && meshes.push(o)));
      const part = new Group();
      part.name = node.name;
      part.position.copy(node.position);
      for (const o of meshes) {
        await pause();
        const geometry = o.geometry as BufferGeometry;
        const baked = geometry.attributes.uv;
        if (baked) {
          const at = new Float32Array(baked.count * 2);
          for (let i = 0; i < baked.count; i++) {
            at[i * 2] = baked.getX(i);
            at[i * 2 + 1] = baked.getY(i);
          }
          geometry.setAttribute("uv1", new BufferAttribute(at, 2));
        }
        // Grain and wear lie at their real size on every face.
        geometry.setAttribute(
          "uv",
          new BufferAttribute(
            new Float32Array(geometry.attributes.position.count * 2),
            2,
          ),
        );
        geometry.applyMatrix4(
          o.matrixWorld.clone().premultiply(node.matrixWorld.clone().invert()),
        );
        realSize(geometry);
        const key = (o.material as Mesh["material"] & { name: string }).name;
        const mesh = new Mesh(geometry, paint(key));
        const lamp = [o.name, o.parent?.name ?? ""].find((n) =>
          n.startsWith("led_"),
        );
        mesh.receiveShadow = !lamp;
        mesh.castShadow = !lamp && (!plain || LARGE.has(key));
        mesh.userData.keep = true;
        mesh.raycast = () => {}; // A plain box around the part is tested instead.
        part.add(mesh);
        if (lamp) {
          mesh.name = lamp;
          lamps[lamp] = mesh;
        }
      }
      const size = new Box3().setFromObject(part),
        middle = size.getCenter(new Vector3()).sub(part.position);
      const reach = new Mesh(
        new BoxGeometry(...size.getSize(new Vector3()).toArray()),
        new MeshBasicMaterial(),
      );
      reach.position.copy(middle);
      reach.userData.keep = reach.userData.reach = true;
      reach.layers.set(9);
      part.add(reach);
      parts[node.name] = part;
      root.add(part);
    }
    shapes.set(name, { root, parts, lamps });
  }
  const [studio, floor] = await Promise.all([
    plain
      ? loadRoom(roomUrl)
      : again(() => new HDRLoader().loadAsync(studioUrl)),
    plain ? picture(floorUrl) : null,
    ...NAMES.map(load),
  ]);
  if (!plain) studio.mapping = EquirectangularReflectionMapping;
  unpackers.forEach((draco) => draco.dispose());
  (await tools).forEach((file) => URL.revokeObjectURL(file));
  if (floor) floor.flipY = false;
  return {
    studio,
    floor,
    grain,
    worn,
    take(name) {
      const root = shapes.get(name)!.root.clone(true);
      const parts: Record<string, Group> = {},
        lamps: Record<string, Mesh> = {};
      for (const part of root.children as Group[]) {
        parts[part.name] = part;
        for (const mesh of part.children as Mesh[]) {
          if (!mesh.userData.reach) mesh.raycast = () => {};
          if (!mesh.name.startsWith("led_")) continue;
          mesh.material = (mesh.material as MeshStandardMaterial).clone();
          lamps[mesh.name] = mesh;
        }
      }
      return { root, parts, lamps };
    },
  };
}
