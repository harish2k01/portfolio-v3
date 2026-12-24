// A small model of the Deployment that serves this site: two replicas,
// maxSurge 1, maxUnavailable 0, spread over worker nodes. It has no DOM or
// timers, so it can be tested.
export type Phase = "pending" | "ready" | "failing" | "terminating";
export interface Pod {
  id: number;
  image: number;
  phase: Phase;
  age: number;
  /** Unset while no worker can take the pod. */
  node?: string;
}
export type ClusterEvent =
  | { type: "created" | "ready" | "failing" | "retired"; pod: Pod }
  | { type: "down" }
  | { type: "up"; downtime: number };

export const REPLICAS = 2;
export const START_MS = 1500;
export const STOP_MS = 600;

export class Cluster {
  pods: Pod[] = [];
  image = 1;
  /** How many copies the live Deployment asks for. */
  replicas = REPLICAS;
  previous = 1;
  events: ClusterEvent[] = [];
  /** Pods the outgoing ReplicaSet should still run during a rollout. */
  private oldTarget = 0;
  private broken = new Set<number>();
  private nextId = 1;
  private downtime = -1;
  private down = new Set<string>();

  workers: string[];

  constructor(workers = ["athena", "hermes", "apollo"]) {
    this.workers = workers;
    for (let i = 0; i < REPLICAS; i++) this.spawn(1).phase = "ready";
    this.events = [];
  }

  get readyCount() {
    return this.pods.filter((pod) => pod.phase === "ready").length;
  }
  get stuck() {
    return this.broken.has(this.image);
  }
  get settled() {
    return (
      this.pods.length === this.replicas &&
      this.pods.every(
        (pod) => pod.phase === "ready" && pod.image === this.image,
      )
    );
  }

  deploy(image: number, isBroken = false) {
    this.previous = this.image;
    this.image = image;
    this.oldTarget = this.replicas;
    if (isBroken) this.broken.add(image);
  }

  scale(copies: number) {
    this.replicas = copies;
  }

  /** The reverted manifest matches the old ReplicaSet, so it is reused. */
  revert() {
    this.image = this.previous;
    this.oldTarget = 0;
  }

  delete(id: number) {
    const pod = this.pods.find((item) => item.id === id);
    if (!pod || pod.phase === "terminating") return false;
    this.stop(pod);
    this.trackAvailability(0);
    return true;
  }

  isDown(node: string) {
    return this.down.has(node);
  }
  get waiting() {
    return this.pods.some((pod) => pod.phase === "pending" && !pod.node);
  }
  /** Power loss: its pods are gone at once and are recreated elsewhere. */
  unplug(node: string) {
    if (!this.workers.includes(node) || this.down.has(node)) return;
    this.down.add(node);
    this.pods
      .filter((pod) => pod.node === node && pod.phase !== "terminating")
      .forEach((pod) => this.stop(pod));
    this.trackAvailability(0);
  }
  plug(node: string) {
    this.down.delete(node);
  }
  private place(pod: Pod) {
    const load = (node: string) =>
      this.pods.filter(
        (other) => other.node === node && other.phase !== "terminating",
      ).length;
    pod.node = this.workers
      .filter((node) => !this.down.has(node))
      .sort((a, b) => load(a) - load(b))[0];
  }

  tick(ms: number) {
    for (const pod of this.pods) {
      if (!pod.node) {
        this.place(pod);
        if (!pod.node) continue;
      }
      pod.age += ms;
      if (pod.phase === "pending" && pod.age >= START_MS) {
        pod.phase = this.broken.has(pod.image) ? "failing" : "ready";
        this.events.push({ type: pod.phase, pod });
      }
    }
    this.pods = this.pods.filter(
      (pod) => pod.phase !== "terminating" || pod.age < STOP_MS,
    );
    this.reconcile();
    this.trackAvailability(ms);
  }

  private reconcile() {
    const alive = this.pods.filter((pod) => pod.phase !== "terminating");
    const current = alive.filter((pod) => pod.image === this.image);
    const old = alive.filter((pod) => pod.image !== this.image);
    if (this.oldTarget === 0) {
      old.forEach((pod) => this.stop(pod));
      current.slice(this.replicas).forEach((pod) => this.stop(pod));
      for (let i = current.length; i < this.replicas; i++)
        this.spawn(this.image);
      return;
    }
    if (old.length < this.oldTarget) {
      for (let i = old.length; i < this.oldTarget; i++)
        this.spawn(this.previous);
    } else if (this.readyCount > this.replicas) {
      const pod = old[0];
      this.stop(pod);
      this.oldTarget--;
      this.events.push({ type: "retired", pod });
    } else if (
      alive.length < this.replicas + 1 &&
      current.length < this.replicas
    ) {
      this.spawn(this.image);
    }
  }

  private spawn(image: number) {
    const pod: Pod = { id: this.nextId++, image, phase: "pending", age: 0 };
    this.place(pod);
    this.pods.push(pod);
    this.events.push({ type: "created", pod });
    return pod;
  }
  private stop(pod: Pod) {
    pod.phase = "terminating";
    pod.age = 0;
  }
  private trackAvailability(ms: number) {
    if (this.readyCount === 0) {
      if (this.downtime < 0) {
        this.downtime = 0;
        this.events.push({ type: "down" });
      }
      this.downtime += ms;
    } else if (this.downtime >= 0) {
      this.events.push({ type: "up", downtime: this.downtime });
      this.downtime = -1;
    }
  }
}
