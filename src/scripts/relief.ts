// Development tool, never shipped. Measures how far away everything in a scene
// is, for the pictures that phones turn. scripts/shoot.mjs uses it.
import {
  DoubleSide,
  FloatType,
  Matrix4,
  MeshDepthMaterial,
  NearestFilter,
  Quaternion,
  Vector3,
  WebGLRenderTarget,
  WebGLRenderer,
  type Material,
  type Mesh,
  type Object3D,
  type PerspectiveCamera,
  type Scene,
} from "three";

export function reliefOf(scene: Scene, camera: PerspectiveCamera) {
  const renderer = new WebGLRenderer();
  const material = new MeshDepthMaterial({ side: DoubleSide });
  /**
   * For every point of a grid: one divided by its distance. Empty places count
   * as the floor. `frame` is what turns, or nothing if the camera does.
   */
  return (
    [cols, rows]: [number, number],
    floor: number,
    only: number | null,
    frame?: Object3D,
  ) => {
    const FINE = 4,
      AROUND = 7,
      w = (cols - 1) * FINE,
      h = (rows - 1) * FINE;
    const target = new WebGLRenderTarget(w, h, {
      type: FloatType,
      minFilter: NearestFilter,
      magFilter: NearestFilter,
    });
    const eye = camera.clone();
    if (only === null) eye.layers.enableAll();
    else eye.layers.set(only);
    // Glass, glows and shadows have no surface of their own.
    const hidden: Object3D[] = [];
    scene.traverse((o) => {
      const m = (o as Mesh).material as Material | undefined;
      const thin =
        m &&
        (Array.isArray(m) ? m : [m]).every(
          (x) => (x.transparent && x.opacity < 0.98) || !x.depthWrite,
        );
      if (o.visible && ((o as any).isSprite || thin)) hidden.push(o);
    });
    const layers = hidden.map((o) => o.layers.mask);
    hidden.forEach((o) => (o.layers.mask = 0));
    const { background, overrideMaterial } = scene;
    scene.background = null;
    scene.overrideMaterial = material;
    renderer.setClearColor(0, 0);
    renderer.setRenderTarget(target);
    renderer.clear();
    renderer.render(scene, eye);
    const pixels = new Float32Array(w * h * 4);
    renderer.readRenderTargetPixels(target, 0, 0, w, h, pixels);
    target.dispose();
    scene.background = background;
    scene.overrideMaterial = overrideMaterial;
    hidden.forEach((o, i) => (o.layers.mask = layers[i]));

    const { near, far } = camera,
      up = Math.tan((camera.fov * Math.PI) / 360),
      ray = new Vector3();
    const out = new Float32Array(cols * rows);
    for (let r = 0; r < rows; r++)
      for (let c = 0; c < cols; c++) {
        let best = 0;
        // The nearest thing around this point wins. That goes on well past its
        // outline, or what opens up behind it would be smeared with its edge.
        for (let y = -AROUND; y <= AROUND; y++)
          for (let x = -AROUND; x <= AROUND; x++) {
            const px = c * FINE + x,
              py = h - 1 - (r * FINE + y);
            if (px < 0 || py < 0 || px >= w || py >= h) continue;
            const at = (py * w + px) * 4;
            if (!pixels[at + 3]) continue;
            const deep = 1 - pixels[at],
              z = (near * far) / (far - deep * (far - near));
            best = Math.max(best, 1 / z);
          }
        if (!best) {
          ray
            .set(
              ((c / (cols - 1)) * 2 - 1) * up * camera.aspect,
              (1 - (r / (rows - 1)) * 2) * up,
              -1,
            )
            .applyQuaternion(camera.quaternion);
          const z = (floor - camera.position.y) / ray.y;
          best = z > 0 ? -1 / z : 0; // Negative: floor, not a thing.
        }
        out[r * cols + c] = best;
      }
    camera.updateMatrixWorld();
    const view = camera.matrixWorldInverse.clone();
    if (frame) {
      frame.updateWorldMatrix(true, false);
      const p = new Vector3(),
        q = new Quaternion();
      frame.matrixWorld.decompose(p, q, new Vector3());
      view.multiply(new Matrix4().compose(p, q, new Vector3(1, 1, 1)));
    }
    const bytes = new Uint8Array(out.buffer);
    let text = "";
    for (let i = 0; i < bytes.length; i += 8192)
      text += String.fromCharCode(...bytes.subarray(i, i + 8192));
    return {
      depth: btoa(text),
      view: view.elements.map((n) => Math.round(n * 1e5) / 1e5),
      tan: [up * camera.aspect, up],
    };
  };
}
