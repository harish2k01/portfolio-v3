// Develops the picture like a photograph. While something moves, each frame is
// drawn once. As soon as it is still, frames lit from many directions are
// averaged, which gives true soft shadows, dark corners and smooth edges.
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

const vertexShader =
  "varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }";

export function createDeveloper(renderer: WebGLRenderer) {
  const target = (samples: number) =>
    new WebGLRenderTarget(1, 1, { type: HalfFloatType, samples });
  const frame = target(4);
  let kept = target(0),
    next = target(0);
  const mix = new ShaderMaterial({
    vertexShader,
    depthTest: false,
    depthWrite: false,
    blending: NoBlending,
    uniforms: {
      a: { value: null as Texture | null },
      b: { value: null as Texture | null },
      share: { value: 1 },
    },
    // The clamp keeps one bright glint from leaving a speck in the average.
    fragmentShader:
      "varying vec2 vUv; uniform sampler2D a; uniform sampler2D b; uniform float share; void main() { gl_FragColor = mix(texture2D(a, vUv), min(texture2D(b, vUv), vec4(3.0)), share); }",
  });
  const show = new ShaderMaterial({
    vertexShader,
    depthTest: false,
    depthWrite: false,
    blending: NoBlending,
    uniforms: { a: { value: null as Texture | null } },
    fragmentShader: `varying vec2 vUv; uniform sampler2D a;
      float noise(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))) - 0.5; }
      void main() {
        vec4 c = texture2D(a, vUv);
        gl_FragColor = vec4(c.a > 0.0 ? c.rgb / c.a : vec3(0.0), c.a);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        gl_FragColor.rgb = (gl_FragColor.rgb + noise(gl_FragCoord.xy) / 255.0) * gl_FragColor.a;
      }`,
  });
  const quad = new Mesh(new PlaneGeometry(2, 2), mix),
    scene = new Scene(),
    camera = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
  quad.frustumCulled = false;
  scene.add(quad);
  return {
    frame,
    resize(w: number, h: number) {
      [frame, kept, next].forEach((t) => t.setSize(w, h));
    },
    /** Blends the frame into the picture and puts the result on screen. */
    present(share: number) {
      mix.uniforms.a.value = kept.texture;
      mix.uniforms.b.value = frame.texture;
      mix.uniforms.share.value = share;
      quad.material = mix;
      renderer.setRenderTarget(next);
      renderer.render(scene, camera);
      [kept, next] = [next, kept];
      show.uniforms.a.value = kept.texture;
      quad.material = show;
      renderer.setRenderTarget(null);
      renderer.render(scene, camera);
    },
  };
}
/** Evenly spread points in a square, so the average settles quickly. */
export const sample = (i: number): [number, number] => [
  (0.5 + i * 0.7548776662466927) % 1,
  (0.5 + i * 0.5698402909980532) % 1,
];
