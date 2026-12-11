import { concentration, mean, median, toneAmplitude, clamp } from "./dsp";
import type { Beat } from "./pipeline";
import type { Plan } from "./plan";

export interface HrPoint {
  t: number;
  hr: number;
}

export interface StageResult {
  pace: number;
  /** peak-to-trough heart-rate swing at the pace frequency, bpm */
  swing: number;
  /** share of 0.04–0.4 Hz power sitting at the pace frequency */
  sync: number;
  meanHr: number;
  rmssd: number;
  coverage: number;
  valid: boolean;
}

export interface Estimate {
  pace: number;
  swing: number;
  confidence: number;
  label: "Clear" | "Probable" | "Faint";
  edge: boolean;
}

export type Source = "camera" | "sim" | "none";

export interface ReadingResult {
  id: string;
  at: number;
  source: Source;
  mode: "quick" | "standard";
  stages: StageResult[];
  estimate: Estimate | null;
  /** heart rate at 2 Hz from the start of the session; 0 where there was no data */
  trace: number[];
  prep: number;
  stageSeconds: number;
  /** simulation only: the pace the virtual heart was built around */
  truth?: number;
}

/** Convert detected beats into heart-rate samples placed at the middle of each interval. */
export function hrPointsFromBeats(beats: Beat[], t0 = 0): HrPoint[] {
  const out: HrPoint[] = [];
  for (const b of beats) if (b.ok && b.ibi) out.push({ t: b.t - b.ibi / 2 - t0, hr: 60 / b.ibi });
  return out;
}

/** Uniform resample of an irregular HR series. Stretches without data stay flagged in `valid`. */
export function resampleHr(points: HrPoint[], a: number, b: number, fs = 4) {
  const n = Math.max(0, Math.floor((b - a) * fs));
  const x = new Float64Array(n);
  const valid = new Uint8Array(n);
  if (n < 2 || points.length < 2) return { x, valid, missing: 1, n };
  let j = 0;
  let missing = 0;
  for (let k = 0; k < n; k++) {
    const s = a + k / fs;
    while (j < points.length - 1 && points[j + 1].t <= s) j++;
    const p = points[j];
    const q = points[j + 1];
    let v = NaN;
    if (p.t > s) {
      if (p.t - s <= 1.5) v = p.hr;
    } else if (!q) {
      if (s - p.t <= 1.5) v = p.hr;
    } else if (q.t - p.t <= 3) {
      v = p.hr + ((q.hr - p.hr) * (s - p.t)) / (q.t - p.t);
    }
    if (Number.isNaN(v)) missing++;
    else valid[k] = 1;
    x[k] = v;
  }
  // Hold across gaps so the spectrum stays defined; `valid` remembers where it is invented.
  let last = NaN;
  for (let k = 0; k < n; k++) {
    if (Number.isNaN(x[k])) x[k] = last;
    else last = x[k];
  }
  let first = NaN;
  for (let k = n - 1; k >= 0; k--) {
    if (Number.isNaN(x[k])) x[k] = first;
    else first = x[k];
  }
  return { x, valid, missing: missing / n, n };
}

export interface WindowStats {
  swing: number;
  sync: number;
  meanHr: number;
  coverage: number;
  ok: boolean;
}

/** Measure how strongly heart rate swings at `pace` over [a, b] seconds. */
export function measureWindow(points: HrPoint[], a: number, b: number, pace: number): WindowStats {
  const inWin = points.filter((p) => p.t >= a - 3 && p.t <= b + 3);
  const { x, missing, n } = resampleHr(inWin, a, b, 4);
  const empty = { swing: 0, sync: 0, meanHr: NaN, coverage: 0, ok: false };
  if (n < 16 || missing >= 1) return empty;
  for (let i = 0; i < x.length; i++) if (Number.isNaN(x[i])) return empty;
  const f = pace / 60;
  const amp = toneAmplitude(x, 4, f);
  const sync = concentration(x, 4, f);
  return { swing: 2 * amp, sync, meanHr: mean(x), coverage: 1 - missing, ok: inWin.length >= 12 && 1 - missing >= 0.7 };
}

function rmssdOf(beats: Beat[], a: number, b: number): number {
  const d: number[] = [];
  let prev: number | null = null;
  for (const bt of beats) {
    if (bt.t < a || bt.t > b) continue;
    if (bt.ok && bt.ibi) {
      if (prev !== null) d.push((bt.ibi - prev) * 1000);
      prev = bt.ibi;
    } else prev = null;
  }
  if (d.length < 5) return NaN;
  let s = 0;
  for (const v of d) s += v * v;
  return Math.sqrt(s / d.length);
}

export function stageSettle(len: number) {
  return Math.max(10, 0.25 * len);
}

export function estimateFromStages(stages: StageResult[]): Estimate | null {
  const idx = stages.map((s, i) => (s.valid ? i : -1)).filter((i) => i >= 0);
  if (idx.length < 3) return null;
  let best = idx[0];
  for (const i of idx) if (stages[i].swing > stages[best].swing) best = i;
  const top = stages[best];
  if (top.swing < 1) return null;

  // Refine with a parabola through the peak and its neighbours when both exist.
  let pace = top.pace;
  const lo = stages[best - 1];
  const hi = stages[best + 1];
  const edge = best === 0 || best === stages.length - 1 || !lo?.valid || !hi?.valid;
  if (lo?.valid && hi?.valid) {
    const [x0, x1, x2] = [lo.pace, top.pace, hi.pace];
    const [y0, y1, y2] = [lo.swing, top.swing, hi.swing];
    const num = (x1 - x0) ** 2 * (y1 - y2) - (x1 - x2) ** 2 * (y1 - y0);
    const den = (x1 - x0) * (y1 - y2) - (x1 - x2) * (y1 - y0);
    if (den !== 0) {
      const v = x1 - 0.5 * (num / den);
      pace = clamp(v, Math.min(x0, x2), Math.max(x0, x2));
    }
  }

  const others = idx.filter((i) => i !== best).map((i) => stages[i].swing);
  const prominence = (top.swing - median(others)) / top.swing;
  const cover = mean(idx.map((i) => stages[i].coverage));
  let conf = clamp(prominence / 0.5, 0, 1) * Math.sqrt(idx.length / stages.length) * cover;
  if (edge) conf *= 0.6;
  if (top.swing < 4) conf *= 0.5;
  const label = conf >= 0.55 ? "Clear" : conf >= 0.32 ? "Probable" : "Faint";
  return { pace: Math.round(pace * 10) / 10, swing: top.swing, confidence: conf, label, edge };
}

export function analyzeReading(
  beats: Beat[],
  plan: Plan,
  t0: number,
  meta: Pick<ReadingResult, "source" | "mode" | "truth">,
): ReadingResult {
  const points = hrPointsFromBeats(beats, t0);
  const stages: StageResult[] = [];
  const stageSegs = plan.segments.filter((s) => s.kind === "stage");
  const stageSeconds = stageSegs.length ? stageSegs[0].end - stageSegs[0].start : 0;
  for (const seg of stageSegs) {
    const a = seg.start + stageSettle(seg.end - seg.start);
    const w = measureWindow(points, a, seg.end, seg.pace);
    stages.push({
      pace: seg.pace,
      swing: w.swing,
      sync: w.sync,
      meanHr: w.meanHr,
      rmssd: rmssdOf(beats, a + t0, seg.end + t0),
      coverage: w.coverage,
      valid: w.ok,
    });
  }

  const total = plan.total;
  const tr = resampleHr(points, 0, total, 2);
  const trace: number[] = [];
  for (let k = 0; k < tr.n; k++) trace.push(tr.valid[k] ? Math.round(tr.x[k] * 10) / 10 : 0);

  return {
    id: Math.random().toString(36).slice(2, 10),
    at: Date.now(),
    source: meta.source,
    mode: meta.mode,
    stages,
    estimate: estimateFromStages(stages),
    trace,
    prep: plan.segments[0].end,
    stageSeconds,
    truth: meta.truth,
  };
}
