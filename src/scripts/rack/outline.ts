// Shadows and masks need a machine's shape, not its paint. So everything that
// moves together gets one plain outline for them, instead of drawing each of
// its parts again for every light. That is most of the work saved on a phone.
import {
  BufferAttribute,
  BufferGeometry,
  InstancedMesh,
  Mesh,
  MeshBasicMaterial,
  type Material,
  type Object3D,
} from "three";

/** What the mask pass looks at: this layer for the rack, the next for the rest. */
export const MASK = 6;

const unseen = new MeshBasicMaterial({ colorWrite: false, depthWrite: false });

function join(meshes: Mesh[]) {
  let points = 0,
    corners = 0;
  for (const { geometry: g } of meshes) {
    points += g.attributes.position.count;
    corners += g.index?.count ?? g.attributes.position.count;
  }
  const position = new BufferAttribute(new Float32Array(points * 3), 3),
    index = new BufferAttribute(new Uint32Array(corners), 1);
  let p = 0,
    c = 0;
  for (const mesh of meshes) {
    const from = mesh.geometry.attributes.position,
      order = mesh.geometry.index;
    mesh.updateMatrix();
    const count = order?.count ?? from.count;
    for (let i = 0; i < count; i++) index.setX(c++, p + (order?.getX(i) ?? i));
    const start = p;
    for (let i = 0; i < from.count; i++)
      position.setXYZ(p++, from.getX(i), from.getY(i), from.getZ(i));
    // Only this mesh's points move to where it sits in its group.
    const part = new BufferAttribute(
      position.array.subarray(start * 3, p * 3),
      3,
    );
    part.applyMatrix4(mesh.matrix);
  }
  return new BufferGeometry()
    .setAttribute("position", position)
    .setIndex(index);
}

/** Outlines everything new inside `root`. Its own meshes may change shape. With
    `apart`, the outlines are only seen by a camera that looks for them. */
export function outline(root: Object3D, apart = false) {
  const groups: Object3D[] = [];
  root.traverse((o) => groups.push(o));
  for (const group of groups) {
    const solid: Mesh[] = [];
    for (const mesh of group.children) {
      if (!(mesh instanceof Mesh) || mesh.userData.outlined) continue;
      if (mesh.userData.live || mesh.userData.reach) continue;
      mesh.userData.outlined = true;
      const { transparent, side } = mesh.material as Material;
      const changes = group === root || group.userData.soft;
      if (
        !changes &&
        !transparent &&
        side === 0 &&
        mesh.castShadow &&
        mesh.visible &&
        !mesh.children.length &&
        !(mesh instanceof InstancedMesh)
      )
        solid.push(mesh);
      else if (changes || !transparent) {
        mesh.userData.mask = true;
        mesh.layers.enable(MASK);
      }
    }
    if (!solid.length) continue;
    const shape = new Mesh(join(solid), unseen);
    shape.castShadow = true;
    shape.raycast = () => {};
    shape.userData.keep = shape.userData.outlined = shape.userData.mask = true;
    if (apart) shape.layers.set(MASK);
    else shape.layers.enable(MASK);
    shape.userData.apart = apart;
    solid.forEach((mesh) => (mesh.castShadow = false));
    group.add(shape);
  }
}
