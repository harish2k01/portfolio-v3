// Finds what the cursor points at without testing every triangle of a model.
import {
  Box3,
  InstancedMesh,
  Matrix4,
  Mesh,
  Ray,
  Vector3,
  type BufferGeometry,
  type Intersection,
  type Object3D,
  type Raycaster,
} from "three";

const RUN = 64; // triangles that share one box
const ray = new Ray(),
  back = new Matrix4(),
  at = new Vector3(),
  a = new Vector3(),
  b = new Vector3(),
  c = new Vector3();

/** Triangles that follow each other lie close together, so box them in runs. */
function runsOf({ index, attributes: { position } }: BufferGeometry) {
  const corners = index?.count ?? position.count;
  const vertex = (i: number) => (index ? index.getX(i) : i);
  const boxes: Box3[] = [];
  for (let i = 0; i < corners; i++) {
    if (i % (RUN * 3) === 0) boxes.push(new Box3());
    boxes[boxes.length - 1].expandByPoint(
      a.fromBufferAttribute(position, vertex(i)),
    );
  }
  return { boxes, corners, vertex, position };
}
export async function pointQuickly(root: Object3D, pause: () => Promise<void>) {
  const meshes: Mesh[] = [];
  root.traverse((mesh) => {
    if (!(mesh instanceof Mesh)) return;
    if (mesh instanceof InstancedMesh && mesh.count > 1) return;
    // The parts of a machine answer as one plain box, and are never asked.
    if (mesh.userData.keep && mesh.raycast.length === 0) return;
    if (mesh.geometry.attributes.position.count >= 600) meshes.push(mesh);
  });
  for (const mesh of meshes) {
    await pause();
    const { boxes, corners, vertex, position } = runsOf(mesh.geometry);
    const place = new Matrix4();
    mesh.raycast = (caster: Raycaster, hits: Intersection[]) => {
      place.copy(mesh.matrixWorld);
      if (mesh instanceof InstancedMesh) {
        mesh.getMatrixAt(0, back);
        place.multiply(back);
      }
      ray.copy(caster.ray).applyMatrix4(back.copy(place).invert());
      let best = Infinity;
      const point = new Vector3();
      boxes.forEach((box, n) => {
        if (!ray.intersectsBox(box)) return;
        const end = Math.min(corners, (n + 1) * RUN * 3);
        for (let i = n * RUN * 3; i < end; i += 3) {
          a.fromBufferAttribute(position, vertex(i));
          b.fromBufferAttribute(position, vertex(i + 1));
          c.fromBufferAttribute(position, vertex(i + 2));
          if (!ray.intersectTriangle(a, b, c, false, at)) continue;
          at.applyMatrix4(place);
          const distance = caster.ray.origin.distanceTo(at);
          if (distance < best) {
            best = distance;
            point.copy(at);
          }
        }
      });
      if (best < Infinity) hits.push({ distance: best, point, object: mesh });
    };
  }
}
