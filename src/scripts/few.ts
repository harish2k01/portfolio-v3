/**
 * Keeps the few large things used last, and fetches each only once. It may be
 * asked for the same one in every frame.
 */
export class Few<T> {
  private kept = new Map<number, T>();
  private asked = new Set<number>();
  private most: number;
  private fetch: (key: number) => Promise<T>;
  private drop: (it: T) => void;
  private patience: number;

  constructor(
    most: number,
    fetch: (key: number) => Promise<T>,
    drop: (it: T) => void,
    patience = 10_000,
  ) {
    this.most = most;
    this.fetch = fetch;
    this.drop = drop;
    this.patience = patience;
  }
  get(key: number) {
    return this.kept.get(key);
  }
  want(key: number) {
    const here = this.kept.get(key);
    if (here !== undefined) {
      // Used last, so it is the last to go.
      this.kept.delete(key);
      this.kept.set(key, here);
      return;
    }
    if (this.asked.has(key) || this.asked.size > 1) return;
    this.asked.add(key);
    this.fetch(key).then(
      (it) => {
        this.asked.delete(key);
        this.kept.set(key, it);
        for (const [old, thing] of this.kept) {
          if (this.kept.size <= this.most) break;
          this.kept.delete(old);
          this.drop(thing);
        }
      },
      // It may be asked for again, but not at once.
      () => setTimeout(() => this.asked.delete(key), this.patience),
    );
  }
  clear() {
    for (const it of this.kept.values()) this.drop(it);
    this.kept.clear();
  }
}
