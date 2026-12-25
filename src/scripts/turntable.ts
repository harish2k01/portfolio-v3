// Something photographed from all round, turned on the graphics card. Every
// picture is handed over once, before anybody touches it: doing that during a
// drag is what makes phones stutter. Each comes with how far away everything in
// it is, so it can be shown from any angle in between, not only its own.
// scripts/shoot.mjs makes the files.
import { again, fetchAgain } from "./again";
import { Few } from "./few";

/** What the page needs to know about one picture, in shares of its size. */
export interface Shot {
  /** Lamp number, place and radius. */
  leds: [number, number, number, number][];
  /** Corners of the screen: top left, top right, bottom left, bottom right. */
  screen?: number[];
  /** Points along each cable, and whether each can be seen. */
  cables?: Record<string, number[]>;
  /** What a finger finds where. */
  map?: string;
  /** Where each machine is, and its radius. */
  places?: Record<string, [number, number, number]>;
}
export interface Head {
  lamps: { name: string; rate: number; link?: string; color: string }[];
  names: string[];
  grid: [number, number];
  size: [number, number];
  small: [number, number];
  count: number;
  order: number[];
  shots: Shot[];
  phases: number;
  fans?: [number, number, number, number];
  sizes: number[];
  /** Start and length of each finished picture in the other file. */
  fine: [number, number][];
  mesh: {
    grid: [number, number];
    wide: number;
    near: number;
    far: number;
    tan: [number, number];
    pivot: [number, number, number];
    views: number[][];
  };
}
export const TURN = Math.PI * 2;
/** Where a picture goes on the canvas, in its pixels: middle and scale. */
export interface Place {
  x: number;
  y: number;
  scale: number;
  alpha: number;
}

type Matrix = number[]; // Column by column, as WebGL wants them.
const times = (a: Matrix, b: Matrix) => {
  const out = new Array<number>(16);
  for (let c = 0; c < 4; c++)
    for (let r = 0; r < 4; r++)
      out[c * 4 + r] =
        a[r] * b[c * 4] +
        a[4 + r] * b[c * 4 + 1] +
        a[8 + r] * b[c * 4 + 2] +
        a[12 + r] * b[c * 4 + 3];
  return out;
};
/** The way back, for a matrix that only turns and moves. */
const undo = (m: Matrix) => {
  const back = (i: number) =>
    -(m[i * 4] * m[12] + m[i * 4 + 1] * m[13] + m[i * 4 + 2] * m[14]);
  // prettier-ignore
  return [
    m[0], m[4], m[8], 0, m[1], m[5], m[9], 0, m[2], m[6], m[10], 0,
    back(0), back(1), back(2), 1,
  ];
};
/** The camera part of the way between two views, on its arc round the pivot. */
function between(a: Matrix, b: Matrix, t: number, pivot: number[]) {
  const [from, to] = [undo(a), undo(b)];
  const mix = (i: number) => from[i] * (1 - t) + to[i] * t;
  const axis = (i: number) => {
    const v = [mix(i), mix(i + 1), mix(i + 2)],
      long = Math.hypot(...v);
    return v.map((n) => n / long);
  };
  const x = axis(0),
    z = axis(8);
  const y = [
    z[1] * x[2] - z[2] * x[1],
    z[2] * x[0] - z[0] * x[2],
    z[0] * x[1] - z[1] * x[0],
  ];
  const off = (m: Matrix) => pivot.map((p, i) => m[12 + i] - p);
  const [p, q] = [off(from), off(to)],
    way = p.map((n, i) => n * (1 - t) + q[i] * t);
  const reach =
    (Math.hypot(...p) * (1 - t) + Math.hypot(...q) * t) / Math.hypot(...way);
  const eye = way.map((n, i) => n * reach + pivot[i]);
  return undo([...x, 0, ...y, 0, ...z, 0, ...eye, 1]);
}

const RELIEF = `#version 300 es
precision highp float;
uniform highp sampler2D shape;
uniform ivec2 grid, tile;
uniform vec2 range, tan_, spot, stretch;
uniform mat4 view;
out vec2 uv;
void main() {
  ivec2 at = ivec2(gl_VertexID % grid.x, gl_VertexID / grid.x);
  uv = vec2(at) / vec2(grid - 1);
  float deep = 1.0 / mix(range.x, range.y, texelFetch(shape, at + tile, 0).r);
  vec4 p = view * vec4(
    vec3((uv.x * 2.0 - 1.0) * tan_.x, (1.0 - uv.y * 2.0) * tan_.y, -1.0) * deep, 1.0);
  float w = max(-p.z, 0.001);
  vec2 xy = p.xy / tan_ * stretch + spot * w;
  gl_Position = vec4(xy, (1.0 - 2.0 * (1.0 / w - range.x * 0.5) / (range.y * 1.5)) * w, w);
}`;
/** The picture fades out before the edge, so it has no frame. */
const FADE = `
uniform vec2 canvas;
float fade(float solid) {
  // Light and shadow need a long way to fade. Solid things only a short one.
  vec2 e = min(gl_FragCoord.xy, canvas - gl_FragCoord.xy) / canvas;
  vec2 f = mix(smoothstep(0.0, 0.2, e), smoothstep(0.0, 0.05, e), smoothstep(0.6, 1.0, solid));
  return f.x * f.y;
}`;
const PICTURE = `#version 300 es
precision mediump float;
uniform sampler2D low, high;
uniform float sharp, alpha;
in highp vec2 uv;
out vec4 color;
${FADE.replace("uniform vec2", "uniform highp vec2")}
void main() {
  vec4 c = sharp > 0.0 ? mix(texture(low, uv), texture(high, uv), sharp) : texture(low, uv);
  color = c * alpha * fade(c.a);
}`;
const FLAT = `#version 300 es
layout(location = 0) in vec2 at;
layout(location = 1) in vec3 where;
layout(location = 2) in vec4 tint;
uniform vec2 canvas;
out highp vec3 uv;
out vec4 paint;
void main() {
  uv = where;
  paint = tint;
  gl_Position = vec4(at.x / canvas.x * 2.0 - 1.0, 1.0 - at.y / canvas.y * 2.0, 0.0, 1.0);
}`;
const INK = `#version 300 es
precision mediump float;
uniform sampler2D image;
uniform int kind;
in highp vec3 uv;
in vec4 paint;
out vec4 color;
${FADE.replace("uniform vec2", "uniform highp vec2")}
void main() {
  if (kind == 0) color = texture(image, uv.xy / uv.z) * paint.a;
  else if (kind == 1) color = vec4(paint.rgb * paint.a, paint.a);
  else {
    // A lamp: white in the middle, its colour around it, and a soft glow.
    float r = length(uv.xy - 0.5) * 2.0;
    vec3 c = mix(vec3(1.0), paint.rgb, smoothstep(0.0, 0.16, r));
    float a = r < 0.16 ? 1.0 : r < 0.3 ? mix(1.0, 0.4, (r - 0.16) / 0.14) : 0.4 * max(0.0, (1.0 - r) / 0.7);
    color = vec4(c * a * paint.a, a * paint.a);
  }
  color *= fade(1.0);
}`;

type Image = ImageBitmap | HTMLCanvasElement;
const SOFT: ImageBitmapOptions = {
  premultiplyAlpha: "premultiply",
  colorSpaceConversion: "none",
};

/** The canvas, and everything that can be drawn on it. */
export class Easel {
  gl: WebGL2RenderingContext;
  width = 0;
  height = 0;
  private relief: WebGLProgram;
  private flat: WebGLProgram;
  private spots = new Map<
    WebGLProgram,
    Map<string, WebGLUniformLocation | null>
  >();
  private grids = new Map<string, WebGLVertexArrayObject>();
  private quads: WebGLVertexArrayObject;
  private corners: WebGLBuffer;
  /** Whether see-through pictures still have to be prepared while handed over. */
  private prepare = true;

  constructor(canvas: HTMLCanvasElement) {
    const gl = canvas.getContext("webgl2", {
      alpha: true,
      antialias: false,
      depth: true,
      powerPreference: "high-performance",
      // The DeLorean is copied for the next page.
      preserveDrawingBuffer: true,
    });
    if (!gl) throw new Error("No WebGL");
    this.gl = gl;
    this.relief = this.program(RELIEF, PICTURE);
    this.flat = this.program(FLAT, INK);
    this.quads = gl.createVertexArray()!;
    this.corners = gl.createBuffer()!;
    gl.bindVertexArray(this.quads);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.corners);
    [2, 3, 4].forEach((size, i) => {
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i, size, gl.FLOAT, false, 36, [0, 8, 20][i]);
    });
    gl.clearColor(0, 0, 0, 0);
  }
  /**
   * Browsers disagree on who multiplies colours by how solid they are. Done
   * twice or not at all, every soft edge gets a dark or a white rim. So this
   * tries it with half a white pixel. Call it once, before any picture.
   */
  async learn() {
    const { gl } = this,
      frame = gl.createFramebuffer(),
      pixel = new ImageData(new Uint8ClampedArray([255, 255, 255, 128]), 1, 1);
    const bitmap = await createImageBitmap(pixel, SOFT);
    for (const way of [true, false]) {
      this.prepare = way;
      const texture = this.texture(bitmap),
        got = new Uint8Array(4);
      gl.bindFramebuffer(gl.FRAMEBUFFER, frame);
      gl.framebufferTexture2D(
        gl.FRAMEBUFFER,
        gl.COLOR_ATTACHMENT0,
        gl.TEXTURE_2D,
        texture,
        0,
      );
      gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, got);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.deleteTexture(texture);
      if (Math.abs(got[0] - 128) < 12) break;
    }
    gl.deleteFramebuffer(frame);
    bitmap.close();
  }
  private program(vertex: string, fragment: string) {
    const { gl } = this,
      program = gl.createProgram()!;
    for (const [kind, text] of [
      [gl.VERTEX_SHADER, vertex],
      [gl.FRAGMENT_SHADER, fragment],
    ] as const) {
      const shader = gl.createShader(kind)!;
      gl.shaderSource(shader, text);
      gl.compileShader(shader);
      gl.attachShader(program, shader);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS) && !gl.isContextLost())
      throw new Error(gl.getProgramInfoLog(program) ?? "Shader");
    return program;
  }
  private at(program: WebGLProgram, name: string) {
    let known = this.spots.get(program);
    if (!known) this.spots.set(program, (known = new Map()));
    if (!known.has(name))
      known.set(name, this.gl.getUniformLocation(program, name));
    return known.get(name)!;
  }
  texture(image?: Image, smooth = true, small = false) {
    const { gl } = this,
      texture = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, texture);
    const filter = smooth ? gl.LINEAR : gl.NEAREST;
    gl.texParameteri(
      gl.TEXTURE_2D,
      gl.TEXTURE_MIN_FILTER,
      small ? gl.LINEAR_MIPMAP_LINEAR : filter,
    );
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    if (image) this.fill(texture, image, small);
    return texture;
  }
  fill(texture: WebGLTexture, image: Image, small = false) {
    const { gl } = this;
    gl.pixelStorei(
      gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL,
      image instanceof ImageBitmap ? this.prepare : true,
    );
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
    if (small) gl.generateMipmap(gl.TEXTURE_2D);
  }
  clear(width: number, height: number) {
    const { gl } = this;
    this.width = width;
    this.height = height;
    gl.viewport(0, 0, width, height);
    gl.clear(gl.COLOR_BUFFER_BIT);
  }
  private sheet([cols, rows]: [number, number]) {
    const { gl } = this,
      key = `${cols}x${rows}`;
    let grid = this.grids.get(key);
    if (!grid) {
      this.grids.set(key, (grid = gl.createVertexArray()!));
      const list = new Uint16Array((cols - 1) * (rows - 1) * 6);
      let i = 0;
      for (let r = 0; r < rows - 1; r++)
        for (let c = 0; c < cols - 1; c++) {
          const a = r * cols + c,
            b = a + cols;
          list.set([a, b, a + 1, a + 1, b, b + 1], i);
          i += 6;
        }
      gl.bindVertexArray(grid);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, list, gl.STATIC_DRAW);
    }
    gl.bindVertexArray(grid);
  }
  /** One picture, seen from a little beside where it was taken. */
  picture(
    head: Head,
    i: number,
    view: Matrix,
    images: { shape: WebGLTexture; low: WebGLTexture; high?: WebGLTexture },
    sharp: number,
    place: Place,
    add: boolean,
  ) {
    const { gl, relief: program } = this,
      { mesh } = head,
      [cols, rows] = mesh.grid;
    const at = (name: string) => this.at(program, name);
    gl.useProgram(program);
    gl.uniform2i(at("grid"), cols, rows);
    gl.uniform2i(
      at("tile"),
      (i % mesh.wide) * cols,
      Math.floor(i / mesh.wide) * rows,
    );
    gl.uniform2f(at("range"), mesh.far, mesh.near);
    gl.uniform2f(at("tan_"), mesh.tan[0], mesh.tan[1]);
    gl.uniform2f(
      at("spot"),
      (place.x / this.width) * 2 - 1,
      1 - (place.y / this.height) * 2,
    );
    gl.uniform2f(
      at("stretch"),
      (head.size[0] * place.scale) / this.width,
      (head.size[1] * place.scale) / this.height,
    );
    gl.uniformMatrix4fv(at("view"), false, view);
    gl.uniform2f(at("canvas"), this.width, this.height);
    gl.uniform1f(at("sharp"), images.high ? sharp : 0);
    gl.uniform1f(at("alpha"), place.alpha);
    [images.shape, images.low, images.high ?? images.low].forEach((it, n) => {
      gl.activeTexture(gl.TEXTURE0 + n);
      gl.bindTexture(gl.TEXTURE_2D, it);
    });
    gl.uniform1i(at("shape"), 0);
    gl.uniform1i(at("low"), 1);
    gl.uniform1i(at("high"), 2);
    gl.activeTexture(gl.TEXTURE0);
    this.sheet(mesh.grid);
    const draw = () =>
      gl.drawElements(
        gl.TRIANGLES,
        (cols - 1) * (rows - 1) * 6,
        gl.UNSIGNED_SHORT,
        0,
      );
    // Where one thing slides in front of another, only the nearest counts.
    gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LESS);
    gl.disable(gl.BLEND);
    gl.colorMask(false, false, false, false);
    draw();
    gl.colorMask(true, true, true, true);
    gl.depthFunc(gl.EQUAL);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, add ? gl.ONE : gl.ONE_MINUS_SRC_ALPHA);
    draw();
    gl.disable(gl.DEPTH_TEST);
  }
  /**
   * Triangles on top: 9 numbers for each corner (place, place in the image
   * with depth, colour).
   */
  ink(
    kind: "image" | "plain" | "lamp",
    data: number[],
    add = false,
    image?: WebGLTexture,
  ) {
    if (!data.length) return;
    const { gl, flat: program } = this;
    gl.useProgram(program);
    gl.bindVertexArray(this.quads);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.corners);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data), gl.STREAM_DRAW);
    gl.uniform2f(this.at(program, "canvas"), this.width, this.height);
    gl.uniform1i(
      this.at(program, "kind"),
      { image: 0, plain: 1, lamp: 2 }[kind],
    );
    gl.uniform1i(this.at(program, "image"), 0);
    if (image) gl.bindTexture(gl.TEXTURE_2D, image);
    gl.enable(gl.BLEND);
    // Light is added, and leaves what the page behind shines through alone.
    if (add) gl.blendFuncSeparate(gl.ONE, gl.ONE, gl.ZERO, gl.ONE);
    else gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.drawArrays(gl.TRIANGLES, 0, data.length / 9);
  }
}

/** One set of pictures. They arrive spread out, so it can turn early on. */
export class Turntable {
  head!: Head;
  fans: WebGLTexture[] = [];
  /** Settles when the first picture can be shown. */
  ready: Promise<void>;
  complete = false;
  private shape!: WebGLTexture;
  private low: (WebGLTexture | undefined)[] = [];
  /** Finished pictures, for when it comes to rest. Large, so only a few. */
  private high = new Few<{ image: WebGLTexture; since: number }>(
    4,
    async (i) => {
      const [from, size] = this.head.fine[this.head.order.indexOf(i)];
      const image = await this.hand(await this.piece(from, size));
      if (this.closed) throw new Error("Closed meanwhile");
      this.changed();
      return { image, since: performance.now() };
    },
    ({ image }) => this.easel.gl.deleteTexture(image),
  );
  private closed = false;
  /** 1 at rest, 0 while it moves. */
  private calm = 1;

  constructor(
    private easel: Easel,
    small: string,
    private fine: string | null,
    private changed: () => void,
  ) {
    this.ready = this.load(small);
  }
  private async load(url: string) {
    const response = await fetchAgain(url);
    const reader = response.body!.getReader();
    let held = new Uint8Array(0),
      over = false;
    const pull = async (size: number) => {
      const parts = [held];
      let have = held.length;
      while (have < size && !over) {
        const { value, done } = await reader.read();
        if (done) over = true;
        else {
          parts.push(value);
          have += value.length;
        }
      }
      if (have < size) throw new Error("The pictures were cut short");
      if (parts.length > 1) {
        held = new Uint8Array(have);
        let at = 0;
        for (const part of parts) {
          held.set(part, at);
          at += part.length;
        }
      }
      const piece = held.slice(0, size);
      held = held.subarray(size);
      return piece;
    };
    const length = new DataView((await pull(4)).buffer).getUint32(0, true);
    this.head = JSON.parse(new TextDecoder().decode(await pull(length)));
    const { order, sizes } = this.head;
    this.shape = await this.hand(await pull(sizes[0]), false);
    this.low[order[0]] = await this.hand(await pull(sizes[1]));
    void (async () => {
      for (let i = 1; i < order.length && !this.closed; i++) {
        this.low[order[i]] = await this.hand(await pull(sizes[i + 1]));
        this.changed();
        // One in each frame, so the page stays smooth meanwhile.
        await new Promise((done) => requestAnimationFrame(done));
      }
      this.complete = !this.closed;
      if (this.closed) return void (await reader.cancel());
      if (this.head.phases) await this.loadFans();
    })().catch(() => {}); // It turns with fewer pictures then.
  }
  private async hand(bytes: Uint8Array<ArrayBuffer>, smooth = true) {
    const bitmap = await createImageBitmap(
      new Blob([bytes], { type: "image/webp" }),
      SOFT,
    );
    const texture = this.easel.texture(bitmap, smooth);
    bitmap.close();
    if (this.closed) this.easel.gl.deleteTexture(texture);
    return texture;
  }
  /** Part of the file with the finished pictures. */
  private async piece(from: number, size: number) {
    return again(async () => {
      const reply = await fetch(this.fine!, {
        headers: { Range: `bytes=${from}-${from + size - 1}` },
      });
      if (!reply.ok) throw new Error(`${reply.status}`);
      const bytes = new Uint8Array(await reply.arrayBuffer());
      // Some servers always send everything.
      return reply.status === 206 ? bytes : bytes.slice(from, from + size);
    });
  }
  private async loadFans() {
    const { fine, count, phases } = this.head;
    if (!this.fine) return;
    const [start] = fine[count],
      [last, size] = fine[count + phases - 1];
    const bytes = await this.piece(start, last + size - start);
    for (let i = count; i < count + phases && !this.closed; i++) {
      const [at, long] = fine[i];
      this.fans.push(
        await this.hand(bytes.slice(at - start, at - start + long)),
      );
    }
  }
  private wrap(i: number) {
    const { count } = this.head;
    return ((Math.round(i) % count) + count) % count;
  }
  /** The picture taken closest to this angle. */
  nearest(angle: number) {
    return this.wrap((angle / TURN) * this.head.count);
  }
  private mixed: { i: number; j: number; t: number } = { i: 0, j: 0, t: 0 };
  /** The two pictures on either side, and how far it is between them. */
  private around(angle: number) {
    const exact = (angle / TURN) * this.head.count,
      i = Math.floor(exact + 1e-6);
    this.mixed.i = this.wrap(i);
    this.mixed.j = this.wrap(i + 1);
    this.mixed.t = Math.max(0, exact - i);
    return this.mixed;
  }
  /** Something from both sides, for an angle in between. */
  blend(angle: number, get: (shot: Shot) => number[] | undefined) {
    const { i, j, t } = this.around(angle),
      a = get(this.head.shots[i]),
      b = get(this.head.shots[j]);
    if (!a || !b) return t < 0.5 ? a : b;
    return a.map((n, k) => n * (1 - t) + b[k] * t);
  }
  /** Draws it. Says whether it still has to get sharper. */
  draw(angle: number, place: Place, moving: boolean, dt: number, over = false) {
    const { count, mesh } = this.head,
      { i, j, t } = this.around(angle);
    const goal = moving ? 0 : 1;
    this.calm += (goal - this.calm) * (1 - Math.exp(-dt * 14));
    if (Math.abs(goal - this.calm) < 0.01) this.calm = goal;
    let view = between(mesh.views[i], mesh.views[j], t, mesh.pivot);
    // Until all are here, the closest one has to do.
    const have = (k: number) => {
      for (let d = 0; d <= count / 2; d++)
        for (const it of [k + d, k - d])
          if (this.low[this.wrap(it)]) return this.wrap(it);
      return this.head.order[0];
    };
    const [a, b] = [have(i), have(j)],
      nearest = t < 0.5 ? a : b;
    const show = (k: number, share: number, add: boolean) => {
      const high = this.high.get(k);
      const sharp = high
        ? Math.min(1, (performance.now() - high.since) / 220) * this.calm
        : 0;
      this.easel.picture(
        this.head,
        k,
        times(view, undo(mesh.views[k])),
        { shape: this.shape, low: this.low[k]!, high: high?.image },
        sharp,
        { ...place, alpha: place.alpha * share },
        add,
      );
      return sharp;
    };
    let sharp: number;
    // The change from one picture to the next is spread out a little. Only on
    // an empty canvas, as the two have to add up to one.
    const change = Math.min(1, Math.max(0, (t - 0.25) / 0.5));
    if (over || a === b || change === 0 || change === 1)
      sharp = show(nearest, 1, false);
    else {
      const soft = change * change * (3 - 2 * change);
      sharp = Math.min(show(a, 1 - soft, true), show(b, soft, true));
    }
    if (!moving && this.fine) {
      this.high.want(nearest);
      if (!over && change > 0 && change < 1)
        this.high.want(nearest === a ? b : a);
    }
    const settling = this.calm !== goal,
      wanted = !!this.high.get(nearest) && sharp < 1 && !moving;
    return settling || wanted;
  }
  /** What to show beside a lamp that is out. */
  beside(angle: number) {
    const i = this.nearest(angle);
    return this.high.get(i)?.image ?? this.low[i];
  }
  sharpAt(angle: number) {
    const high = this.high.get(this.nearest(angle));
    return !!high && this.calm === 1 && performance.now() - high.since > 220;
  }
  close() {
    this.closed = true;
    const { gl } = this.easel;
    for (const it of [...this.low, ...this.fans, this.shape])
      if (it) gl.deleteTexture(it);
    this.low = [];
    this.fans = [];
    this.high.clear();
  }
}
