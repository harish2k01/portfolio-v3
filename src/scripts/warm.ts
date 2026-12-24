// Gets a scene ready before it is shown. Otherwise programs are built, and
// pictures sent to the graphics card, in the middle of the first animation.
import {
  Texture,
  type Material,
  type Mesh,
  type Scene,
  type WebGLRenderer,
} from "three";

/** Lets the page breathe, also in a tab where frames are not drawn. */
export const breathe = () =>
  new Promise<void>((done) => {
    const timer = setTimeout(done, 60);
    requestAnimationFrame(() => {
      clearTimeout(timer);
      done();
    });
  });

/** Sends every texture of the scene over, a few milliseconds at a time. */
export async function sendTextures(renderer: WebGLRenderer, scene: Scene) {
  const textures = new Set<Texture>();
  scene.traverse((o) => {
    const own = (o as Mesh).material as Material | Material[] | undefined;
    for (const material of own ? [own].flat() : [])
      for (const value of Object.values(material))
        if (value instanceof Texture && value.image) textures.add(value);
  });
  let since = performance.now();
  for (const texture of textures) {
    renderer.initTexture(texture);
    if (performance.now() - since < 6) continue;
    await breathe();
    since = performance.now();
  }
}
