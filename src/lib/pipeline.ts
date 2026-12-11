import { Biquad, Resampler, median } from "./dsp";

export interface Beat {
  /** time of the pulse peak, in engine clock seconds */
  t: number;
  /** interval since the previous detected peak, or null if it failed plausibility */
  ibi: number | null;
  ok: boolean;
}

export interface TracePoint {
  t: number;
  raw: number;
  f: number;
}

/**
 * Streaming beat detector for a reflective PPG signal.
 *
 *   raw brightness -> invert -> high-pass 0.5 Hz -> low-pass 3.2 Hz (x2 each)
 *   -> adaptive threshold on a running RMS -> local maximum, refined with a parabola
 *   -> refractory window -> interval plausibility check against recent history
 */
export class BeatPipeline {
  readonly fs = 30;
  private hp = [new Biquad("hp", this.fs, 0.5), new Biquad("hp", this.fs, 0.5)];
  private lp = [new Biquad("lp", this.fs, 3.2), new Biquad("lp", this.fs, 3.2)];
  private primed = false;
  private ms = 0;
  private samples = 0;
  private ya = 0; // y[n-2]
  private yb = 0; // y[n-1]
  private tb = 0;
  private lastPeak: number | null = null;
  private recent: number[] = [];
  private heights: number[] = [];
  private rejectRun = 0;
  private rs: Resampler;

  okStreak = 0;
  lastBeatT = -Infinity;
  /** last ~12 s of raw and filtered signal, for display */
  readonly trace: TracePoint[] = [];
  private traceSpan = 12;
  /** Count of recent detections, for a validity ratio */
  private window: boolean[] = [];

  constructor(private onBeat: (b: Beat) => void) {
    this.rs = new Resampler(this.fs, (t, v) => this.uniform(t, v));
  }

  /** Feed an irregularly timed frame (camera). */
  feed(t: number, x: number) {
    this.rs.push(t, x);
  }

  /** Feed a sample that is already on the 30 Hz grid (simulation). */
  feedUniform(t: number, x: number) {
    this.uniform(t, x);
  }

  /** Call after a pause or loss of contact. Keeps history, forgets filter state. */
  softReset() {
    this.rs.reset();
    this.primed = false;
    this.samples = 0;
    this.lastPeak = null;
    this.recent = [];
    this.heights = [];
    this.window = [];
    this.okStreak = 0;
    this.rejectRun = 0;
    this.ya = this.yb = 0;
  }

  /** Fraction of the last ~10 detections that passed plausibility. */
  get validity() {
    if (!this.window.length) return 0;
    let ok = 0;
    for (const w of this.window) if (w) ok++;
    return ok / this.window.length;
  }

  get recentCount() {
    return this.window.length;
  }

  get medianIbi() {
    return this.recent.length ? median(this.recent) : NaN;
  }

  private uniform(t: number, raw: number) {
    const x = -raw;
    if (!this.primed) {
      for (const f of this.hp) f.prime(x);
      for (const f of this.lp) f.prime(0);
      this.primed = true;
    }
    let y = x;
    for (const f of this.hp) y = f.step(y);
    for (const f of this.lp) y = f.step(y);

    // Running RMS with a short memory. Single huge excursions (movement) are
    // clipped so they do not blind the detector for the next few seconds.
    const sq = y * y;
    const cap = this.ms > 0 ? this.ms * 9 : sq;
    this.ms += (Math.min(sq, cap) - this.ms) * (1 / this.fs / 2.5);
    this.samples++;

    this.trace.push({ t, raw, f: y });
    while (this.trace.length && t - this.trace[0].t > this.traceSpan) this.trace.shift();

    // Candidate is the middle sample (yb); ya before it, y after it.
    const ready = this.samples > this.fs * 3.5;
    if (ready && this.yb > this.ya && this.yb >= y && this.yb > 0.45 * Math.sqrt(this.ms)) {
      const denom = this.ya - 2 * this.yb + y;
      const off = denom !== 0 ? clampOff((0.5 * (this.ya - y)) / denom) : 0;
      const tp = this.tb + off / this.fs;
      this.accept(tp, this.yb);
    }
    this.ya = this.yb;
    this.yb = y;
    this.tb = t;
  }

  private accept(tp: number, height: number) {
    const med = this.recent.length >= 4 ? median(this.recent) : NaN;
    const refractory = Math.max(0.27, Number.isNaN(med) ? 0 : 0.55 * med);
    if (this.lastPeak !== null && tp - this.lastPeak < refractory) return;
    // The dicrotic hump and wander ripples are smaller than a true systolic peak.
    if (this.heights.length >= 3 && height < 0.5 * median(this.heights)) return;

    let ibi: number | null = null;
    let ok = false;
    if (this.lastPeak !== null) {
      const d = tp - this.lastPeak;
      const plausible = d >= 0.33 && d <= 1.8;
      const consistent = Number.isNaN(med) || Math.abs(d - med) / med < 0.3;
      if (plausible && consistent) {
        ibi = d;
        ok = true;
        this.recent.push(d);
        if (this.recent.length > 8) this.recent.shift();
        this.rejectRun = 0;
      } else {
        this.rejectRun++;
        if (this.rejectRun >= 4) {
          // Four in a row that disagree with history: history is what is wrong.
          this.recent = [];
          this.rejectRun = 0;
        }
      }
    }
    this.lastPeak = tp;
    this.heights.push(height);
    if (this.heights.length > 8) this.heights.shift();
    this.okStreak = ok ? this.okStreak + 1 : 0;
    this.lastBeatT = tp;
    this.window.push(ok);
    if (this.window.length > 10) this.window.shift();
    this.onBeat({ t: tp, ibi, ok });
  }
}

const clampOff = (v: number) => (v < -1 ? -1 : v > 1 ? 1 : v);
