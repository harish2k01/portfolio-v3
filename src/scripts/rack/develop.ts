// Develops the picture like a photograph. While something moves, a plain "live"
// picture is shown. Once it is still, frames lit from many directions are
// averaged out of sight, and the finished picture is faded in. Lights and fans
// never go through the average: they are drawn fresh on top of every frame.
import {
  HalfFloatType,
  Mesh,
  NoBlending,
  OrthographicCamera,
  PlaneGeometry,
  Scene,
  ShaderMaterial,
  WebGLRenderTarget,
  type Texture,
  type WebGLRenderer,
} from "three";
import { programsReady } from "../again";

const vertexShader =
  "varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }";

const quadShader = (
  uniforms: Record<string, unknown>,
  fragmentShader: string,
) =>
  new ShaderMaterial({
    vertexShader,
    depthTest: false,
    depthWrite: false,
    blending: NoBlending,
    uniforms: Object.fromEntries(
      Object.entries(uniforms).map(([k, value]) => [k, { value }]),
    ),
    fragmentShader,
  });

export function createDeveloper(renderer: WebGLRenderer) {
  const target = (samples: number) =>
    new WebGLRenderTarget(1, 1, { type: HalfFloatType, samples });
  const frame = target(4),
    live = target(0);
  let kept = target(0),
    next = target(0),
    past = target(0);
  // The clamp keeps one bright glint from leaving a speck in the average.
  const mix = quadShader(
    { a: null as Texture | null, b: null as Texture | null, share: 1 },
    "varying vec2 vUv; uniform sampler2D a; uniform sampler2D b; uniform float share; void main() { gl_FragColor = mix(texture2D(a, vUv), min(texture2D(b, vUv), vec4(3.0)), share); }",
  );
  const show = quadShader(
    { live: null, past: null, done: null, over: null, ready: 0, fresh: 1 },
    `varying vec2 vUv; uniform sampler2D live; uniform sampler2D past; uniform sampler2D done; uniform sampler2D over; uniform float ready; uniform float fresh;
      float noise(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))) - 0.5; }
      void main() {
        vec4 o = texture2D(over, vUv);
        vec4 c = o + mix(texture2D(live, vUv), mix(texture2D(past, vUv), texture2D(done, vUv), fresh), ready) * (1.0 - o.a);
        gl_FragColor = vec4(c.a > 0.0 ? c.rgb / c.a : vec3(0.0), c.a);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        gl_FragColor.rgb = (gl_FragColor.rgb + noise(gl_FragCoord.xy) / 255.0) * gl_FragColor.a;
      }`,
  );
  const quad = new Mesh(new PlaneGeometry(2, 2), mix),
    scene = new Scene(),
    camera = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
  quad.frustumCulled = false;
  scene.add(quad);
  const draw = (material: ShaderMaterial, to: WebGLRenderTarget | null) => {
    quad.material = material;
    renderer.setRenderTarget(to);
    renderer.render(scene, camera);
  };
  const blend = (to: WebGLRenderTarget, share: number) => {
    mix.uniforms.a.value = kept.texture;
    mix.uniforms.b.value = frame.texture;
    mix.uniforms.share.value = share;
    draw(mix, to);
  };
  // The shadow on the floor is averaged by itself, seen from straight above.
  // It does not depend on where the camera is, so it stays soft on the move.
  const floorFrame = new WebGLRenderTarget(640, 640, { type: HalfFloatType });
  let floorKept = floorFrame.clone(),
    floorNext = floorFrame.clone();
  return {
    frame,
    floorFrame,
    /** Builds its own programs ahead of time. */
    async prepare() {
      for (const [material, to] of [
        [mix, live],
        [show, null],
      ] as const) {
        quad.material = material;
        renderer.setRenderTarget(to);
        renderer.compile(scene, camera);
        renderer.setRenderTarget(null);
        await programsReady(renderer);
      }
    },
    /** Adds the frame of the floor to its average, and hands that back. */
    addFloor(share: number) {
      mix.uniforms.a.value = floorKept.texture;
      mix.uniforms.b.value = floorFrame.texture;
      mix.uniforms.share.value = share;
      draw(mix, floorNext);
      [floorKept, floorNext] = [floorNext, floorKept];
      return floorKept.texture;
    },
    resize(w: number, h: number) {
      [frame, live, kept, next, past].forEach((t) => t.setSize(w, h));
    },
    /** Keeps the frame as the live picture. */
    keep: () => blend(live, 1),
    /** Adds the frame to the average. */
    add(share: number) {
      blend(next, share);
      [kept, next] = [next, kept];
    },
    /** Sets the finished picture aside, so a new one can develop unseen. */
    putAside() {
      [past, kept] = [kept, past];
    },
    /**
     * Puts it on screen: live to finished by `ready`, the one set aside to the
     * new one by `fresh`, and the frame on top.
     */
    present(ready: number, fresh: number) {
      show.uniforms.live.value = live.texture;
      show.uniforms.past.value = past.texture;
      show.uniforms.done.value = kept.texture;
      show.uniforms.over.value = frame.texture;
      show.uniforms.ready.value = ready;
      show.uniforms.fresh.value = fresh;
      draw(show, null);
    },
  };
}
/** Evenly spread points in a square, so the average settles quickly. */
export const sample = (i: number): [number, number] => [
  (0.5 + i * 0.7548776662466927) % 1,
  (0.5 + i * 0.5698402909980532) % 1,
];
