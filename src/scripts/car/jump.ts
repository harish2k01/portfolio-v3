// The departure: the same car on a night road, up to 88, then gone.
import {
  ACESFilmicToneMapping,
  AdditiveBlending,
  BoxGeometry,
  BufferGeometry,
  CanvasTexture,
  CatmullRomCurve3,
  Color,
  DirectionalLight,
  DoubleSide,
  Float32BufferAttribute,
  Fog,
  InstancedMesh,
  MathUtils,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PerspectiveCamera,
  PlaneGeometry,
  PointLight,
  Points,
  PointsMaterial,
  RepeatWrapping,
  Scene,
  SRGBColorSpace,
  SpotLight,
  TubeGeometry,
  Vector3,
  WebGLRenderer,
} from "three";
import { loadCar, groundShadow, roll, studio } from "./car";

const BLAST = 3.7,
  END = 5.3;
export async function jump(
  canvas: HTMLCanvasElement,
  onSpeed: (mph: number) => void,
  onFlash: () => void,
  onEnd: () => void,
) {
  const renderer = new WebGLRenderer({ canvas, antialias: true });
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.15;
  const scene = new Scene();
  scene.background = new Color("#090d17");
  scene.fog = new Fog("#090d17", 14, 105);
  scene.environment = studio(renderer, true);
  scene.environmentIntensity = 1.25;
  const camera = new PerspectiveCamera(38, 1, 0.1, 300);
  const moon = new DirectionalLight("#a9c4ff", 1.4);
  moon.position.set(6, 9, 5);
  scene.add(moon);
  const car = await loadCar();
  car.beams(0.7);
  car.group.add(groundShadow(0.95));
  scene.add(car.group);
  // The car stays near the origin facing -z; the world runs past it.
  const paint = document.createElement("canvas");
  paint.width = 1024;
  paint.height = 1024;
  {
    const g = paint.getContext("2d")!;
    g.fillStyle = "#14161b";
    g.fillRect(0, 0, 1024, 1024);
    for (let i = 0; i < 90000; i++) {
      const v = 16 + Math.random() * 16;
      g.fillStyle = `rgb(${v},${v},${v + 4})`;
      g.fillRect(Math.random() * 1024, Math.random() * 1024, 2, 2);
    }
    g.fillStyle = "#cfd2d6";
    g.fillRect(52, 0, 16, 1024);
    g.fillRect(956, 0, 16, 1024);
    g.fillStyle = "#e0b64a";
    g.fillRect(680, 0, 14, 520);
  }
  const tar = new CanvasTexture(paint);
  tar.wrapS = tar.wrapT = RepeatWrapping;
  tar.repeat.set(1, 22);
  tar.anisotropy = 16;
  const road = new Mesh(
    new PlaneGeometry(11, 264),
    new MeshStandardMaterial({ map: tar, roughness: 0.42, metalness: 0.25 }),
  );
  road.rotation.x = -Math.PI / 2;
  road.position.set(1.1, 0, -60);
  scene.add(road);
  const ground = new Mesh(
    new PlaneGeometry(400, 400),
    new MeshStandardMaterial({
      color: "#0a0d14",
      roughness: 1,
      envMapIntensity: 0.15,
    }),
  );
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.03;
  scene.add(ground);
  const POSTS = 34,
    GAP = 8;
  const posts = new InstancedMesh(
    new BoxGeometry(0.09, 3.4, 0.09),
    new MeshStandardMaterial({ color: "#23272f", roughness: 0.6 }),
    POSTS * 2,
  );
  const lamps = new InstancedMesh(
    new BoxGeometry(0.16, 0.16, 1.1),
    new MeshBasicMaterial({ color: new Color("#ffd9a0").multiplyScalar(2.4) }),
    POSTS * 2,
  );
  posts.frustumCulled = lamps.frustumCulled = false;
  scene.add(posts, lamps);
  const beam = new SpotLight("#fff1d0", 900, 60, 0.42, 0.7, 1.6);
  beam.position.set(0, 0.7, -2);
  beam.target.position.set(0, -0.6, -20);
  scene.add(beam, beam.target);
  const glow = new PointLight("#5fb0ff", 0, 22, 1.6);
  glow.position.set(0, 1.1, -2.9);
  scene.add(glow);
  const rear = new PointLight("#ff2a1c", 3, 7, 1.8);
  rear.position.set(0, 0.5, 3.3);
  scene.add(rear);
  // Streaks of light, and sparks that wrap the nose just before the jump.
  const STREAKS = 150;
  const streakAt = Array.from({ length: STREAKS }, () => {
    const a = Math.random() * Math.PI,
      r = 5 + Math.random() * 10;
    return new Vector3(
      Math.cos(a) * r,
      Math.sin(a) * r * 0.7 + 0.2,
      Math.random() * -120,
    );
  });
  const streaks = new InstancedMesh(
    new BoxGeometry(0.018, 0.018, 1),
    new MeshBasicMaterial({
      color: "#9cc7ff",
      transparent: true,
      opacity: 0,
      blending: AdditiveBlending,
      depthWrite: false,
    }),
    STREAKS,
  );
  streaks.frustumCulled = false;
  scene.add(streaks);
  const SPARKS = 420,
    sparkAt = new Float32Array(SPARKS * 3);
  const sparkGeometry = new BufferGeometry();
  sparkGeometry.setAttribute(
    "position",
    new Float32BufferAttribute(sparkAt, 3),
  );
  const sparks = new Points(
    sparkGeometry,
    new PointsMaterial({
      color: new Color("#a8dcff").multiplyScalar(2),
      size: 0.05,
      transparent: true,
      opacity: 0,
      blending: AdditiveBlending,
      depthWrite: false,
    }),
  );
  sparks.frustumCulled = false;
  scene.add(sparks);
  const bolts: Mesh[] = [];
  const boltMaterial = new MeshBasicMaterial({
    color: new Color("#bfe2ff").multiplyScalar(3),
  });
  function arc(from: Vector3, to: Vector3, wild: number, thick: number) {
    const points = Array.from({ length: 13 }, (_, i) =>
      from
        .clone()
        .lerp(to, i / 12)
        .add(
          new Vector3(
            Math.random() - 0.5,
            Math.random() - 0.5,
            Math.random() - 0.5,
          ).multiplyScalar(i % 12 ? wild : 0),
        ),
    );
    const m = new Mesh(
      new TubeGeometry(
        new CatmullRomCurve3(points, false, "catmullrom", 0),
        48,
        thick,
        5,
      ),
      boltMaterial,
    );
    scene.add(m);
    bolts.push(m);
  }
  const clearBolts = () => {
    bolts.splice(0).forEach((m) => {
      scene.remove(m);
      m.geometry.dispose();
    });
  };
  // Flames: soft tongues drawn once, then stacked and flickered along two lines.
  const fire = document.createElement("canvas");
  fire.width = 128;
  fire.height = 256;
  {
    const g = fire.getContext("2d")!;
    const tongue = (w: number, h: number, colour: string, blur: number) => {
      g.filter = `blur(${blur}px)`;
      g.fillStyle = colour;
      g.beginPath();
      g.moveTo(64, 236 - h);
      g.bezierCurveTo(
        64 + w * 0.3,
        236 - h * 0.6,
        64 + w,
        236 - h * 0.45,
        64 + w * 0.7,
        226,
      );
      g.quadraticCurveTo(64, 246, 64 - w * 0.7, 226);
      g.bezierCurveTo(
        64 - w,
        236 - h * 0.4,
        64 - w * 0.1,
        236 - h * 0.55,
        64,
        236 - h,
      );
      g.fill();
    };
    tongue(40, 205, "#7a1c04", 9);
    tongue(30, 160, "#d8500c", 7);
    tongue(19, 100, "#ffae3c", 6);
    tongue(9, 50, "#fff1c0", 4);
  }
  const FLAMES = 150,
    tongueShape = new PlaneGeometry(0.62, 1.2);
  tongueShape.translate(0, 0.52, 0);
  const fireMap = new CanvasTexture(fire);
  fireMap.colorSpace = SRGBColorSpace;
  const flame = new InstancedMesh(
    tongueShape,
    new MeshBasicMaterial({
      map: fireMap,
      transparent: true,
      opacity: 0.62,
      blending: AdditiveBlending,
      depthWrite: false,
      side: DoubleSide,
    }),
    FLAMES * 2,
  );
  const EMBERS = 160;
  const ember = new InstancedMesh(
    new BoxGeometry(0.02, 0.02, 0.02),
    new MeshBasicMaterial({
      color: new Color("#ff9a3c").multiplyScalar(2),
      transparent: true,
      blending: AdditiveBlending,
      depthWrite: false,
    }),
    EMBERS,
  );
  flame.visible = ember.visible = false;
  flame.frustumCulled = ember.frustumCulled = false;
  scene.add(flame, ember);
  const fireLight = new PointLight("#ff8a2a", 0, 40, 1.4);
  fireLight.position.set(0, 0.8, -6);
  scene.add(fireLight);

  const resize = () => {
    const w = innerWidth,
      h = innerHeight;
    renderer.setPixelRatio(Math.min(2, devicePixelRatio));
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.fov = w < h ? 58 : 38;
    camera.updateProjectionMatrix();
  };
  resize();
  addEventListener("resize", resize);
  let time = 0,
    travelled = 0,
    last = performance.now(),
    alive = true,
    flashed = false,
    nextArc = 0;
  const m = new Matrix4(),
    eye = new Vector3(),
    look = new Vector3();
  function frame(now: number) {
    if (!alive) return;
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    time += dt;
    const run = MathUtils.clamp(time / BLAST, 0, 1);
    const mph = 88 * Math.min(1, 0.12 * run + 0.88 * run ** 1.7);
    const metres = flashed ? 0 : (4 + mph * 0.62) * dt;
    travelled += metres;
    roll(car, -metres);
    onSpeed(Math.round(mph));
    tar.offset.y = (travelled / 12) % 1;
    for (let i = 0; i < POSTS * 2; i++) {
      const z =
          24 -
          (((((i >> 1) * GAP - travelled) % (POSTS * GAP)) + POSTS * GAP) %
            (POSTS * GAP)),
        x = i % 2 ? 7.4 : -5.2;
      posts.setMatrixAt(i, m.makeTranslation(x, 1.7, z));
      lamps.setMatrixAt(i, m.makeTranslation(x + (i % 2 ? -0.5 : 0.5), 3.4, z));
    }
    posts.instanceMatrix.needsUpdate = lamps.instanceMatrix.needsUpdate = true;
    const rush = MathUtils.smoothstep(run, 0.35, 1),
      power = flashed ? 0 : MathUtils.smoothstep(run, 0.55, 1);
    streakAt.forEach((p, i) => {
      p.z += metres * 1.7;
      if (p.z > 14) p.z -= 134;
      m.makeScale(1, 1, 1 + rush * 11).setPosition(p);
      streaks.setMatrixAt(i, m);
    });
    streaks.instanceMatrix.needsUpdate = true;
    (streaks.material as MeshBasicMaterial).opacity = flashed ? 0 : rush * 0.5;
    car.charge(MathUtils.smoothstep(run, 0.3, 0.9));
    glow.intensity = power * (60 + Math.random() * 90);
    // Wash of sparks over the nose and down the sides.
    (sparks.material as PointsMaterial).opacity = power;
    if (power)
      for (let i = 0; i < SPARKS; i++) {
        const u = (((i * 0.618 + time * 2.6 + Math.sin(i) * 0.3) % 1) + 1) % 1,
          a = (i * 2.399) % (Math.PI * 2),
          spread = 0.35 + Math.sqrt(u) * 1.15;
        sparkAt[i * 3] = Math.cos(a) * spread * 1.15;
        sparkAt[i * 3 + 1] = Math.max(0.06, 0.62 + Math.sin(a) * spread * 0.7);
        sparkAt[i * 3 + 2] = -2.7 + u * 3.6 + Math.random() * 0.1;
      }
    sparkGeometry.attributes.position.array.set(sparkAt);
    sparkGeometry.attributes.position.needsUpdate = true;
    if (power && time > nextArc) {
      clearBolts();
      nextArc = time + 0.06;
      for (let i = 0; i < 1 + power * 4; i++) {
        const s = Math.random() > 0.5 ? 1 : -1;
        arc(
          new Vector3(
            (Math.random() - 0.5) * 0.8,
            0.7 + Math.random() * 0.5,
            -2.75,
          ),
          new Vector3(
            s * (0.95 + Math.random() * 0.5),
            0.2 + Math.random() * 1.1,
            -0.6 + Math.random() * 2,
          ),
          0.22,
          0.008,
        );
      }
    }

    // Camera: low beside the nose, swings round, then settles behind for the exit.
    const swing = MathUtils.smootherstep(run, 0.08, 0.86),
      angle = MathUtils.lerp(-2.35, 0.3, swing),
      reach = MathUtils.lerp(7.2, 8.6, swing) + power * 0.9;
    const shake = (rush * 0.02 + power * 0.045) * (flashed ? 0 : 1);
    eye.set(
      Math.sin(angle) * reach,
      MathUtils.lerp(0.95, 1.9, swing),
      Math.cos(angle) * reach,
    );
    look.set(0, 0.62, MathUtils.lerp(0, -1.6, swing));
    camera.position
      .copy(eye)
      .add(
        new Vector3(
          (Math.random() - 0.5) * shake,
          (Math.random() - 0.5) * shake,
          0,
        ),
      );
    camera.lookAt(look);

    // It lunges ahead and is gone; two lines of fire are left on the road.
    const lunge = MathUtils.clamp((time - (BLAST - 0.32)) / 0.32, 0, 1);
    car.group.position.z = -(lunge ** 3) * 46;
    beam.position.z = -2 + car.group.position.z;
    rear.position.z = 3.3 + car.group.position.z;
    if (!flashed && time >= BLAST) {
      flashed = true;
      clearBolts();
      for (let i = 0; i < 4; i++)
        arc(
          new Vector3((Math.random() - 0.5) * 9, 17, -44),
          new Vector3((Math.random() - 0.5) * 2, 0.2, -44),
          1.5,
          0.07,
        );
      car.group.visible = false;
      beam.intensity = rear.intensity = 0;
      flame.visible = ember.visible = true;
      onFlash();
    }
    if (flashed) {
      const since = time - BLAST;
      if (since > 0.22) clearBolts();
      fireLight.intensity =
        60 * Math.random() + 90 * Math.max(0, 1 - since / 2.4);
      for (let i = 0; i < FLAMES * 2; i++) {
        const f = (i >> 1) / FLAMES,
          lick =
            0.62 +
            0.24 * Math.sin(time * 13 + i * 2.7) +
            0.16 * Math.sin(time * 23 + i * 5.1);
        const h =
          lick *
          MathUtils.clamp(1.25 - since * 0.4 - f * 0.25, 0.08, 1) *
          MathUtils.clamp((since * 7 - f) * 3, 0.001, 1);
        const lean = Math.sin(time * 7 + i * 1.9) * 0.16,
          side = i % 2 ? 0.78 : -0.78,
          wobble = Math.sin(i * 12.9) * 0.06;
        m.makeScale(0.75 + lick * 0.35, h, 1);
        m.elements[4] = lean * h;
        m.setPosition(side + wobble, 0, 2.2 - f * 48);
        flame.setMatrixAt(i, m);
      }
      for (let i = 0; i < EMBERS; i++) {
        const u = (since * (0.35 + (i % 7) * 0.06) + i * 0.618) % 1;
        ember.setMatrixAt(
          i,
          m
            .makeScale(1 - u, 1 - u, 1 - u)
            .setPosition(
              (i % 2 ? 0.78 : -0.78) + Math.sin(i + time * 2) * 0.35 * u,
              u * 2.4,
              2 - ((i * 0.377) % 1) * 30,
            ),
        );
      }
      flame.instanceMatrix.needsUpdate =
        ember.instanceMatrix.needsUpdate = true;
    }
    renderer.render(scene, camera);
    if (time >= END) {
      onEnd();
      alive = false;
      return;
    }
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
  return () => {
    alive = false;
    removeEventListener("resize", resize);
    renderer.dispose();
    renderer.forceContextLoss();
  };
}
