// Git, Argo CD and the cluster, as one small model. Git says what should run;
// Argo CD compares, then moves the cluster to match. No DOM or timers.
import { Cluster, REPLICAS } from "./cluster.ts";

export interface Desired {
  version: number;
  copies: number;
}
export type Sync = "Synced" | "OutOfSync" | "Syncing";
export type SyncEvent = "drift" | "applied" | "synced";
/** How long Argo CD takes to notice that Git and the cluster differ. */
export const NOTICE_MS = 2400;

export class GitOps {
  git: Desired = { version: 1, copies: REPLICAS };
  events: SyncEvent[] = [];
  cluster: Cluster;
  private undo: Desired = { ...this.git };
  private latest = 1;
  private bad = new Set<number>();
  private waited = 0;
  private drifting = false;
  private applying = false;

  constructor(workers?: string[]) {
    this.cluster = new Cluster(workers);
  }

  get differs() {
    return (
      this.git.version !== this.cluster.image ||
      this.git.copies !== this.cluster.replicas
    );
  }
  get sync(): Sync {
    if (this.differs) return "OutOfSync";
    return this.applying ? "Syncing" : "Synced";
  }
  get stuck() {
    return this.cluster.stuck;
  }
  /** Ready for another change. */
  get idle() {
    return !this.differs && this.cluster.settled;
  }

  release(broken = false) {
    this.commit({ version: ++this.latest });
    if (broken) this.bad.add(this.latest);
    return this.latest;
  }
  scale(copies: number) {
    this.commit({ copies });
  }
  revert() {
    this.git = { ...this.undo };
  }
  /** Someone edits the cluster directly. Git does not know about it. */
  byHand(copies: number) {
    this.cluster.scale(copies);
  }

  tick(ms: number) {
    this.cluster.tick(ms);
    if (this.differs) {
      if (!this.drifting) {
        this.drifting = true;
        this.waited = 0;
        this.events.push("drift");
      }
      this.waited += ms;
      if (this.waited >= NOTICE_MS) this.apply();
    } else if (this.applying && this.cluster.settled) {
      this.applying = false;
      this.events.push("synced");
    }
  }

  private commit(change: Partial<Desired>) {
    this.undo = { ...this.git };
    this.git = { ...this.git, ...change };
  }
  private apply() {
    const { version, copies } = this.git;
    this.cluster.scale(copies);
    if (version !== this.cluster.image) {
      if (this.cluster.stuck) this.cluster.revert();
      else this.cluster.deploy(version, this.bad.has(version));
    }
    this.drifting = false;
    this.applying = true;
    this.events.push("applied");
  }
}
