import { analyzeReading, hrPointsFromBeats, measureWindow, type HrPoint, type ReadingResult, type Source } from "./analysis";
import { BeatPipeline, type Beat } from "./pipeline";
import { guideAt, type Guide, type Mode, type Plan, type Segment } from "./plan";
import { SimHeart } from "./sim";
import { mean } from "./dsp";

export interface EngineConfig {
  source: Source;
  plan: Plan;
  mode: Mode;
  /** simulation only: run the virtual clock faster than real time */
  speed?: number;
  seed?: number;
  /** practice has no scored result */
  practice?: boolean;
}

export type EngineState = "preview" | "running" | "done";

export interface Snapshot {
  state: EngineState;
  source: Source;
  /** seconds since start (0 before start) */
  st: number;
  total: number;
  guide: Guide;
  hr: number | null;
  covered: boolean;
  saturated: boolean;
  locked: boolean;
  quality: number;
  paused: boolean;
  /** live swing in bpm (peak to trough) at the current pace, over the last ~40 s */
  swing: number | null;
  /** live 0..1 share of power at the pace */
  sync: number | null;
  speed: number;
}

const SIM_DT = 1 / 30;

export class Engine {
  readonly plan: Plan;
  readonly source: Source;
  readonly mode: Mode;
  readonly speed: number;
  readonly practice: boolean;
  readonly sim?: SimHeart;

  clock = 0;
  startedAt: number | null = null;
  state: EngineState = "preview";
  paused = false;
  covered = false;
  saturated = false;

  readonly beats: Beat[] = [];
  readonly points: HrPoint[] = [];
  readonly pipeline: BeatPipeline;
  result: ReadingResult | null = null;

  onBeat?: (b: Beat) => void;
  onSegment?: (seg: Segment, firstTime: boolean) => void;
  onDone?: (r: ReadingResult | null) => void;
  onPauseChange?: (paused: boolean) => void;

  private lastReal: number | null = null;
  private simT = 0;
  private freePhase = 0;
  private lastSeg = -2;
  private lastFrameReal = 0;
  private uncoveredSince: number | null = null;
  private coveredSince: number | null = null;
  private live: { swing: number; sync: number } | null = null;
  private liveAt = -Infinity;

  constructor(cfg: EngineConfig) {
    this.plan = cfg.plan;
    this.source = cfg.source;
    this.mode = cfg.mode;
    this.speed = cfg.source === "sim" ? (cfg.speed ?? 1) : 1;
    this.practice = !!cfg.practice;
    this.pipeline = new BeatPipeline((b) => this.handleBeat(b));
    if (cfg.source === "sim") this.sim = new SimHeart(cfg.seed ?? (Math.random() * 2 ** 31) | 0);
  }

  /* ------------------------------------------------------------ control */

  start() {
    if (this.state !== "preview") return;
    this.startedAt = this.clock;
    this.state = "running";
    this.lastSeg = -2;
    this.checkSegment();
  }

  dispose() {
    this.onBeat = this.onSegment = this.onDone = this.onPauseChange = undefined;
  }

  /** Finish early. For practice this just stops. */
  stop() {
    if (this.state === "running") this.state = "done";
  }

  /* -------------------------------------------------------------- clock */

  private advance(nowMs: number) {
    if (this.lastReal === null) {
      this.lastReal = nowMs;
      return;
    }
    const dt = (nowMs - this.lastReal) / 1000;
    this.lastReal = nowMs;
    // A backgrounded tab must not fast-forward the reading.
    if (!this.paused && dt > 0) this.clock += Math.min(dt, 0.25) * this.speed;
  }

  /** Drive from requestAnimationFrame. */
  tick(nowMs: number) {
    this.advance(nowMs);

    if (this.source === "camera") {
      if (nowMs - this.lastFrameReal > 1500 && this.covered) this.setCovered(false, nowMs);
      this.evaluatePause(nowMs);
    }

    if (this.source === "sim" && this.sim && this.state !== "done") {
      while (this.simT + SIM_DT <= this.clock) {
        this.simT += SIM_DT;
        let phase: number;
        let pace: number;
        if (this.startedAt !== null && this.simT >= this.startedAt) {
          const g = guideAt(this.plan, this.simT - this.startedAt);
          phase = g.phase;
          pace = g.pace;
        } else {
          this.freePhase += (13 / 60) * SIM_DT;
          phase = this.freePhase;
          pace = 13;
        }
        this.pipeline.feedUniform(this.simT, this.sim.step(SIM_DT, phase, pace));
      }
    }

    if (this.state === "running") {
      this.checkSegment();
      this.updateLive();
      const st = this.clock - (this.startedAt ?? 0);
      if (st >= this.plan.total) this.finish();
    }
  }

  /** Camera frame with mean colour of the sampled region. */
  frame(nowMs: number, r: number, g: number, b: number) {
    this.advance(nowMs);
    this.lastFrameReal = nowMs;
    this.saturated = r > 250;
    const cov = r > 55 && r > 1.4 * g && r > 1.4 * b;
    this.setCovered(cov, nowMs);
    if (cov && !this.paused) this.pipeline.feed(this.clock, r);
  }

  private setCovered(c: boolean, nowMs: number) {
    if (c === this.covered) return;
    this.covered = c;
    if (!c) {
      this.pipeline.softReset();
      this.uncoveredSince = nowMs;
      this.coveredSince = null;
    } else {
      this.coveredSince = nowMs;
      this.uncoveredSince = null;
    }
  }

  private evaluatePause(nowMs: number) {
    if (this.state !== "running") return;
    if (!this.paused && !this.covered && this.uncoveredSince !== null && nowMs - this.uncoveredSince > 2500) {
      this.paused = true;
      this.onPauseChange?.(true);
    } else if (this.paused && this.covered && this.coveredSince !== null && nowMs - this.coveredSince > 1200) {
      this.paused = false;
      this.lastReal = nowMs;
      this.onPauseChange?.(false);
    }
  }

  /* ------------------------------------------------------------- events */

  private handleBeat(b: Beat) {
    this.beats.push(b);
    if (b.ok && b.ibi) this.points.push({ t: b.t - b.ibi / 2, hr: 60 / b.ibi });
    this.onBeat?.(b);
  }

  private checkSegment() {
    if (this.startedAt === null) return;
    const st = this.clock - this.startedAt;
    const g = guideAt(this.plan, st);
    if (g.segIndex !== this.lastSeg) {
      const first = this.lastSeg === -2;
      this.lastSeg = g.segIndex;
      this.onSegment?.(g.seg, first);
    }
  }

  private updateLive() {
    if (this.startedAt === null || this.source === "none") return;
    if (this.clock - this.liveAt < 1) return;
    this.liveAt = this.clock;
    const g = guideAt(this.plan, this.clock - this.startedAt);
    const span = Math.max(24, Math.min(40, 60 / g.pace * 4));
    const b = this.clock;
    const w = measureWindow(this.points, b - span, b, g.pace);
    this.live = w.ok ? { swing: w.swing, sync: w.sync } : null;
  }

  private finish() {
    if (this.state === "done") return;
    this.state = "done";
    if (!this.practice && this.startedAt !== null) {
      this.result = analyzeReading(this.beats, this.plan, this.startedAt, {
        source: this.source,
        mode: this.mode,
        truth: this.sim?.profile.resonance,
      });
    }
    this.onDone?.(this.result);
  }

  /* ----------------------------------------------------------- snapshot */

  get st() {
    return this.startedAt === null ? 0 : this.clock - this.startedAt;
  }

  get hr(): number | null {
    const ok = this.points.filter((p) => p.t > this.clock - 8);
    if (ok.length < 2) return null;
    return mean(ok.slice(-5).map((p) => p.hr));
  }

  get liveSwing() {
    return this.live?.swing ?? null;
  }

  get liveSync() {
    return this.live?.sync ?? null;
  }

  get locked() {
    const p = this.pipeline;
    return p.recentCount >= 6 && p.validity >= 0.7 && this.clock - p.lastBeatT < 2.5;
  }

  snapshot(): Snapshot {
    const st = this.st;
    const guide = guideAt(this.plan, st);
    const quality = this.locked ? 1 : Math.min(0.9, (this.pipeline.okStreak / 5) * (this.source === "camera" && !this.covered ? 0 : 1));
    return {
      state: this.state,
      source: this.source,
      st,
      total: this.plan.total,
      guide,
      hr: this.hr,
      covered: this.source === "sim" ? true : this.covered,
      saturated: this.saturated,
      locked: this.locked,
      quality,
      paused: this.paused,
      swing: this.live?.swing ?? null,
      sync: this.live?.sync ?? null,
      speed: this.speed,
    };
  }

  /** For the Method page: ready-made HR points from beats so far. */
  hrSeries() {
    return hrPointsFromBeats(this.beats, this.startedAt ?? 0);
  }
}
