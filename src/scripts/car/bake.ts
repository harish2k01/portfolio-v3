// Development tool, never shipped. Works out how much open sky every point of
// the DeLorean can see, on the GPU, and returns it as base64 for shade.bin.
// Run it from the dev server's console after changing the model:
//   await (await import("/src/scripts/car/bake.ts")).bake()
import {
  BufferAttribute,
  BufferGeometry,
  Color,
  DepthTexture,
  FloatType,
  Group,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  OrthographicCamera,
  Points,
  RGBAFormat,
  Scene,
  ShaderMaterial,
  AdditiveBlending,
  Vector3,
  WebGLRenderer,
  WebGLRenderTarget,
  NearestFilter,
  DoubleSide,
} from "three";
import { buildCar, shaded } from "./car";

function bakeSet(
  renderer: WebGLRenderer,
  meshes: Mesh[],
  blockers: Group,
  directions: number,
) {
  blockers.updateMatrixWorld(true);
  const total = meshes.reduce(
      (n, m) => n + m.geometry.attributes.position.count,
      0,
    ),
    side = Math.ceil(Math.sqrt(total));
  const position = new Float32Array(total * 3),
    normal = new Float32Array(total * 3),
    slot = new Float32Array(total * 2);
  let at = 0;
  const v = new Vector3(),
    turn = new Matrix4();
  for (const mesh of meshes) {
    const p = mesh.geometry.attributes.position,
      n = mesh.geometry.attributes.normal;
    turn.extractRotation(mesh.matrixWorld);
    for (let i = 0; i < p.count; i++, at++) {
      v.fromBufferAttribute(p, i)
        .applyMatrix4(mesh.matrixWorld)
        .toArray(position, at * 3);
      v.fromBufferAttribute(n, i)
        .applyMatrix4(turn)
        .normalize()
        .toArray(normal, at * 3);
      slot[at * 2] = (((at % side) + 0.5) / side) * 2 - 1;
      slot[at * 2 + 1] = ((Math.floor(at / side) + 0.5) / side) * 2 - 1;
    }
  }
  const cloud = new BufferGeometry();
  cloud.setAttribute("position", new BufferAttribute(position, 3));
  cloud.setAttribute("normal", new BufferAttribute(normal, 3));
  cloud.setAttribute("slot", new BufferAttribute(slot, 2));
  const SIZE = 4096,
    depth = new WebGLRenderTarget(SIZE, SIZE, {
      depthTexture: new DepthTexture(SIZE, SIZE, FloatType),
    });
  const sum = new WebGLRenderTarget(side, side, {
    type: FloatType,
    format: RGBAFormat,
    minFilter: NearestFilter,
    magFilter: NearestFilter,
    depthBuffer: false,
  });
  const camera = new OrthographicCamera(-3, 3, 3, -3, 0.1, 20),
    scene = new Scene(),
    cloudScene = new Scene();
  scene.add(blockers);
  scene.overrideMaterial = new MeshBasicMaterial({ side: DoubleSide });
  const see = new ShaderMaterial({
    transparent: true,
    blending: AdditiveBlending,
    depthTest: false,
    depthWrite: false,
    uniforms: {
      map: { value: depth.depthTexture },
      view: { value: new Matrix4() },
      way: { value: new Vector3() },
    },
    vertexShader: `attribute vec2 slot; uniform mat4 view; uniform vec3 way; uniform highp sampler2D map; varying vec4 seen;
      float open(vec3 p) { vec3 c = (view * vec4(p, 1.0)).xyz * 0.5 + 0.5; return texture2D(map, c.xy).r + 0.0006 > c.z ? 1.0 : 0.0; }
      void main() { float f = dot(normal, way), g = max(f, 0.0), h = max(-f, 0.0); float w = way.y < 0.0 ? 0.55 : 1.0;
        seen = vec4(open(position + normal * 0.012) * g * w, open(position - normal * 0.012) * h * w, g, h); gl_Position = vec4(slot, 0.0, 1.0); gl_PointSize = 1.0; }`,
    fragmentShader:
      "varying vec4 seen; void main() { gl_FragColor = vec4(seen); }",
  });
  see.blending = 5 as never;
  Object.assign(see, {
    blendSrc: 201,
    blendDst: 201,
    blendSrcAlpha: 201,
    blendDstAlpha: 201,
  }); // One + One on every channel
  const points = new Points(cloud, see);
  points.frustumCulled = false;
  cloudScene.add(points);
  renderer.setRenderTarget(sum);
  renderer.setClearColor(new Color(0), 0);
  renderer.clear();
  renderer.autoClear = false;
  for (let i = 0; i < directions; i++) {
    const y = 1 - (2 * (i + 0.5)) / directions,
      a = i * 2.399963,
      r = Math.sqrt(1 - y * y);
    see.uniforms.way.value.set(Math.cos(a) * r, y, Math.sin(a) * r);
    camera.position.copy(see.uniforms.way.value).multiplyScalar(8);
    camera.up.set(0, Math.abs(y) > 0.9 ? 0 : 1, Math.abs(y) > 0.9 ? 1 : 0);
    camera.lookAt(0, 0.5, 0);
    camera.updateMatrixWorld();
    renderer.setRenderTarget(depth);
    renderer.clear();
    renderer.render(scene, camera);
    see.uniforms.view.value.multiplyMatrices(
      camera.projectionMatrix,
      camera.matrixWorldInverse,
    );
    renderer.setRenderTarget(sum);
    renderer.render(cloudScene, camera);
  }
  const out = new Float32Array(side * side * 4);
  renderer.readRenderTargetPixels(sum, 0, 0, side, side, out);
  return Uint8Array.from({ length: total }, (_, i) => {
    const [a, b, c, d] = out.subarray(i * 4, i * 4 + 4);
    return (
      Math.round(
        51 * Math.min(1, Math.max(c > 1 ? a / c : 0, d > 1 ? b / d : 0) * 1.12),
      ) * 5
    );
  });
}
export async function bake(directions = 1500) {
  const renderer = new WebGLRenderer();
  const car = buildCar();
  const { body, wheel } = shaded(car.group);
  const first = bakeSet(renderer, body, car.group, directions);
  // One wheel on its own: shading from the arch must not turn with the tyre.
  const alone = new Group();
  alone.add(car.wheels[0]);
  car.wheels[0].rotation.set(0, 0, 0);
  const second = bakeSet(renderer, wheel, alone, directions / 2);
  const all = new Uint8Array(first.length + second.length);
  all.set(first);
  all.set(second, first.length);
  let text = "";
  for (let i = 0; i < all.length; i += 8192)
    text += String.fromCharCode(...all.subarray(i, i + 8192));
  return btoa(text);
}
