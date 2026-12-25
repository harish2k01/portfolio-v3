// Something photographed from all round: a file of pictures, of which only the
// ones around the current angle are kept unpacked. scripts/shoot.mjs makes them.
import { fetchAgain } from "./again";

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
  count: number;
  order: number[];
  shots: Shot[];
  phases: number;
  fans?: [number, number, number, number];
  sizes: number[];
}

const TURN = Math.PI * 2;

/** One set of pictures. They arrive spread out, so it can turn early on. */
export class Reel {
  head!: Head;
  fans: ImageBitmap[] = [];
  /** Settles when the first picture can be shown. */
  ready: Promise<void>;
  complete = false;
  private blobs: Blob[] = [];
  // Unpacked pictures are large, so only the ones around this angle are kept.
  private open = new Map<number, ImageBitmap>();
  private busy = new Set<number>();
  private closed = false;

  constructor(
    url: string,
    private changed: () => void,
  ) {
    this.ready = this.load(url);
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
    const picture = async (i: number) =>
      new Blob([await pull(sizes[i])], { type: "image/webp" });
    this.blobs[order[0]] = await picture(0);
    this.open.set(order[0], await createImageBitmap(this.blobs[order[0]]));
    void (async () => {
      for (let i = 1; i < sizes.length && !this.closed; i++) {
        const blob = await picture(i);
        if (i < order.length) this.blobs[order[i]] = blob;
        else this.fans.push(await createImageBitmap(blob));
        this.changed();
      }
      this.complete = true;
      if (this.closed) await reader.cancel();
    })().catch(() => {}); // It turns in larger steps then.
  }
  private gap(a: number, b: number) {
    const d = Math.abs(a - b) % this.head.count;
    return Math.min(d, this.head.count - d);
  }
  /** The picture closest to this angle, of those that are at hand. */
  at(angle: number): [ImageBitmap, number] | null {
    if (!this.head || !this.open.size) return null;
    const { count } = this.head;
    const want = ((Math.round((angle / TURN) * count) % count) + count) % count;
    const near = (from: Iterable<number>) =>
      [...from].reduce((a, b) =>
        this.gap(b, want) < this.gap(a, want) ? b : a,
      );
    const loaded = [...this.blobs.keys()].filter((i) => this.blobs[i]);
    for (const i of loaded
      .filter((i) => this.gap(i, want) <= 3)
      .concat(near(loaded))
      .sort((a, b) => this.gap(a, want) - this.gap(b, want)))
      this.unpack(i, want);
    const best = near(this.open.keys());
    return [this.open.get(best)!, best];
  }
  private unpack(i: number, want: number) {
    if (this.open.has(i) || this.busy.has(i) || this.busy.size > 2) return;
    this.busy.add(i);
    void createImageBitmap(this.blobs[i])
      .then(
        (bitmap) => {
          if (this.closed) return bitmap.close();
          this.open.set(i, bitmap);
          while (this.open.size > 9) {
            const far = [...this.open.keys()].reduce((a, b) =>
              this.gap(b, want) > this.gap(a, want) ? b : a,
            );
            this.open.get(far)!.close();
            this.open.delete(far);
          }
          this.changed();
        },
        () => {},
      )
      .finally(() => this.busy.delete(i));
  }
  close() {
    this.closed = true;
    this.open.forEach((bitmap) => bitmap.close());
    this.fans.forEach((bitmap) => bitmap.close());
    this.open.clear();
  }
}
