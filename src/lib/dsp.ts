// Small, dependency-free DSP toolkit. Nothing in here touches the DOM.

export const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const TAU = Math.PI * 2;

export function median(values: number[]): number {
  if (!values.length) return NaN;
  const s = [...values].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

export function mean(values: ArrayLike<number>): number {
  let s = 0;
  for (let i = 0; i < values.length; i++) s += values[i];
  return values.length ? s / values.length : NaN;
}

/* ------------------------------------------------------------------ RNG */

export function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function gaussian(rand: () => number): number {
  let u = 0;
  let v = 0;
  while (u === 0) u = rand();
  while (v === 0) v = rand();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(TAU * v);
}

/* --------------------------------------------------------------- Biquad */

export class Biquad {
  private b0 = 0;
  private b1 = 0;
  private b2 = 0;
  private a1 = 0;
  private a2 = 0;
  private z1 = 0;
  private z2 = 0;

  constructor(type: "lp" | "hp", fs: number, fc: number, q = Math.SQRT1_2) {
    const w0 = (TAU * fc) / fs;
    const cos = Math.cos(w0);
    const alpha = Math.sin(w0) / (2 * q);
    const a0 = 1 + alpha;
    if (type === "lp") {
      this.b0 = (1 - cos) / 2 / a0;
      this.b1 = (1 - cos) / a0;
      this.b2 = this.b0;
    } else {
      this.b0 = (1 + cos) / 2 / a0;
      this.b1 = -(1 + cos) / a0;
      this.b2 = this.b0;
    }
    this.a1 = (-2 * cos) / a0;
    this.a2 = (1 - alpha) / a0;
  }

  /** Transposed direct form II. */
  step(x: number): number {
    const y = this.b0 * x + this.z1;
    this.z1 = this.b1 * x - this.a1 * y + this.z2;
    this.z2 = this.b2 * x - this.a2 * y;
    return y;
  }

  /** Prime the filter so a constant input produces no start-up transient. */
  prime(x: number) {
    // Exact steady state for a constant input x.
    const y = ((this.b0 + this.b1 + this.b2) / (1 + this.a1 + this.a2)) * x;
    this.z1 = y - this.b0 * x;
    this.z2 = this.b2 * x - this.a2 * y;
  }

  reset() {
    this.z1 = 0;
    this.z2 = 0;
  }
}

/* ------------------------------------------------------------ Resampler */

/** Turns irregular (t, v) frames into a uniform stream by linear interpolation. */
export class Resampler {
  private t0 = NaN;
  private v0 = 0;
  private next = NaN;
  constructor(
    private fs: number,
    private onSample: (t: number, v: number) => void,
    private maxGap = 0.4,
  ) {}

  push(t: number, v: number) {
    if (Number.isNaN(this.t0)) {
      this.t0 = t;
      this.v0 = v;
      this.next = t;
      return;
    }
    if (t <= this.t0) return;
    if (t - this.t0 > this.maxGap) {
      // Dropped frames or a pause. Restart cleanly rather than inventing signal.
      this.t0 = t;
      this.v0 = v;
      this.next = t;
      return;
    }
    const dt = 1 / this.fs;
    while (this.next <= t) {
      const k = (this.next - this.t0) / (t - this.t0);
      this.onSample(this.next, this.v0 + (v - this.v0) * k);
      this.next += dt;
    }
    this.t0 = t;
    this.v0 = v;
  }

  reset() {
    this.t0 = NaN;
  }
}

/* --------------------------------------------------- Tone measurement */

/**
 * Amplitude (peak, same units as x) of the component of x at `freq`,
 * after removing a linear trend and applying a Hann window.
 * x is uniformly sampled at `fs`.
 */
export function toneAmplitude(x: ArrayLike<number>, fs: number, freq: number): number {
  const n = x.length;
  if (n < 4) return 0;
  const { slope, icpt } = linearFit(x);
  let re = 0;
  let im = 0;
  let wsum = 0;
  for (let i = 0; i < n; i++) {
    const w = 0.5 - 0.5 * Math.cos((TAU * i) / (n - 1));
    const v = (x[i] - (icpt + slope * i)) * w;
    const ph = (TAU * freq * i) / fs;
    re += v * Math.cos(ph);
    im += v * Math.sin(ph);
    wsum += w;
  }
  return (2 * Math.hypot(re, im)) / wsum;
}

/**
 * Share of band power that sits within ±halfWidth of `freq`.
 * Band is [lo, hi] Hz. Returns 0..1.
 */
export function concentration(
  x: ArrayLike<number>,
  fs: number,
  freq: number,
  halfWidth = 0.015,
  lo = 0.04,
  hi = 0.4,
): number {
  let peak = 0;
  let total = 0;
  const step = 0.004;
  for (let f = lo; f <= hi + 1e-9; f += step) {
    const a = toneAmplitude(x, fs, f);
    const p = a * a;
    total += p;
    if (Math.abs(f - freq) <= halfWidth) peak += p;
  }
  return total > 0 ? clamp(peak / total, 0, 1) : 0;
}

export function linearFit(x: ArrayLike<number>) {
  const n = x.length;
  let sx = 0;
  let sy = 0;
  let sxx = 0;
  let sxy = 0;
  for (let i = 0; i < n; i++) {
    sx += i;
    sy += x[i];
    sxx += i * i;
    sxy += i * x[i];
  }
  const d = n * sxx - sx * sx;
  const slope = d ? (n * sxy - sx * sy) / d : 0;
  const icpt = (sy - slope * sx) / n;
  return { slope, icpt };
}

/** Monotone cubic (Fritsch–Carlson) path through points, as an SVG path string. */
export function monotonePath(pts: { x: number; y: number }[]): string {
  const n = pts.length;
  if (n === 0) return "";
  if (n === 1) return `M${pts[0].x},${pts[0].y}`;
  const dx: number[] = [];
  const dy: number[] = [];
  const m: number[] = [];
  for (let i = 0; i < n - 1; i++) {
    dx.push(pts[i + 1].x - pts[i].x);
    dy.push(pts[i + 1].y - pts[i].y);
    m.push(dy[i] / dx[i]);
  }
  const t: number[] = new Array(n);
  t[0] = m[0];
  t[n - 1] = m[n - 2];
  for (let i = 1; i < n - 1; i++) t[i] = m[i - 1] * m[i] <= 0 ? 0 : (m[i - 1] + m[i]) / 2;
  for (let i = 0; i < n - 1; i++) {
    if (m[i] === 0) {
      t[i] = 0;
      t[i + 1] = 0;
      continue;
    }
    const a = t[i] / m[i];
    const b = t[i + 1] / m[i];
    const s = a * a + b * b;
    if (s > 9) {
      const k = 3 / Math.sqrt(s);
      t[i] = k * a * m[i];
      t[i + 1] = k * b * m[i];
    }
  }
  let d = `M${pts[0].x.toFixed(2)},${pts[0].y.toFixed(2)}`;
  for (let i = 0; i < n - 1; i++) {
    const h = dx[i] / 3;
    d += ` C${(pts[i].x + h).toFixed(2)},${(pts[i].y + t[i] * h).toFixed(2)} ${(pts[i + 1].x - h).toFixed(2)},${(
      pts[i + 1].y -
      t[i + 1] * h
    ).toFixed(2)} ${pts[i + 1].x.toFixed(2)},${pts[i + 1].y.toFixed(2)}`;
  }
  return d;
}
