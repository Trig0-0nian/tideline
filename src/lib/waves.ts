import { clamp, lerp } from "./dsp";

/** What the page wants the water to do. Mutated freely; the field reads it every frame. */
export interface TideDrive {
  /** fraction of the viewport height covered by water, 0..1 */
  level: number;
  /** 0..1, warms the water toward teal as heart and breath lock together */
  sync: number;
  /** increments on every heartbeat */
  beat: number;
  /** ambient wind, 0..1 */
  wind: number;
  /** show the coral buoy that rides the surface and flares on each beat */
  buoy: boolean;
  /** let the pointer disturb the water */
  touch: boolean;
}

export const makeDrive = (over: Partial<TideDrive> = {}): TideDrive => ({
  level: 0.4,
  sync: 0,
  beat: 0,
  wind: 0.6,
  buoy: false,
  touch: true,
  ...over,
});

interface Drop {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  coral: boolean;
  life: number;
}
interface Ring {
  x: number;
  age: number;
}
interface Plankton {
  x: number;
  d: number;
  s: number;
  sp: number;
  ph: number;
}

const COLD: [number, number, number] = [112, 158, 190];
const WARM: [number, number, number] = [122, 228, 204];

const mix = (a: [number, number, number], b: [number, number, number], t: number) =>
  `${Math.round(lerp(a[0], b[0], t))},${Math.round(lerp(a[1], b[1], t))},${Math.round(lerp(a[2], b[2], t))}`;

export class TideField {
  private w = 0;
  private h = 0;
  private dpr = 1;
  private n = 0;
  private dx = 1;
  private height = new Float32Array(0);
  private vel = new Float32Array(0);
  private acc = 0;
  private time = 0;
  private levelPos: number;
  private levelVel = 0;
  private drops: Drop[] = [];
  private rings: Ring[] = [];
  private plankton: Plankton[] = [];
  private lastBeat = -1;
  private pulse = 0;
  private windClock = 0;
  private bg: CanvasGradient | null = null;
  private ptr = { x: 0, y: 0, t: 0, has: false };
  private reduce: boolean;
  private rng = Math.random;
  /** surface y at the buoy, exposed so the page can place labels */
  buoyY = 0;
  buoyX = 0;

  constructor(
    private canvas: HTMLCanvasElement,
    initialLevel: number,
    private onSplash?: (strength: number) => void,
  ) {
    this.levelPos = initialLevel;
    this.reduce = typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
    for (let i = 0; i < 70; i++)
      this.plankton.push({ x: this.rng(), d: this.rng(), s: 0.6 + this.rng() * 1.6, sp: 0.01 + this.rng() * 0.03, ph: this.rng() * 6.28 });
  }

  resize(cssW: number, cssH: number, dpr: number) {
    this.w = Math.max(1, cssW);
    this.h = Math.max(1, cssH);
    this.dpr = dpr;
    this.canvas.width = Math.round(this.w * dpr);
    this.canvas.height = Math.round(this.h * dpr);
    const n = clamp(Math.round(this.w / 5), 60, 260);
    if (n !== this.n) {
      this.n = n;
      this.height = new Float32Array(n);
      this.vel = new Float32Array(n);
    }
    this.dx = this.w / (this.n - 1);
    this.bg = null;
    this.buoyX = this.w * 0.5;
  }

  /* --------------------------------------------------------- interaction */

  private col(x: number) {
    return clamp(Math.round(x / this.dx), 0, this.n - 1);
  }

  private disturb(x: number, amount: number, sigmaPx: number) {
    const c = this.col(x);
    const r = Math.ceil((sigmaPx * 2.4) / this.dx);
    for (let i = Math.max(1, c - r); i <= Math.min(this.n - 2, c + r); i++) {
      const d = ((i - c) * this.dx) / sigmaPx;
      this.vel[i] += amount * Math.exp(-d * d);
    }
  }

  pointerMove(x: number, y: number, now: number, touch: boolean) {
    if (!touch) {
      this.ptr.has = false;
      return;
    }
    if (this.ptr.has) {
      const dt = Math.max(0.008, (now - this.ptr.t) / 1000);
      const vx = (x - this.ptr.x) / dt;
      const vy = (y - this.ptr.y) / dt;
      const surfaceY = this.h * (1 - this.levelPos);
      const depth = y - surfaceY; // > 0 means finger is below the surface line
      const near = depth > -70 && depth < 260;
      if (near) {
        const gain = clamp(1 - Math.abs(depth - 30) / 300, 0.15, 1);
        const push = clamp(-vy * 0.0042, -5, 5) * gain;
        const wake = -clamp(Math.abs(vx) * 0.0022, 0, 3.2) * gain;
        this.disturb(x, push + wake, 26);
        if (Math.abs(vy) + Math.abs(vx) > 1400 && this.rng() < 0.35 && depth > -30 && depth < 60) this.spray(x, surfaceY, 2, vx * 0.25);
      }
    }
    this.ptr = { x, y, t: now, has: true };
  }

  pointerLeave() {
    this.ptr.has = false;
  }

  splash(x: number, strength = 1) {
    const surfaceY = this.h * (1 - this.levelPos);
    this.disturb(x, -9 * strength, 30);
    this.spray(x, surfaceY, Math.round(14 * strength), 0);
    this.onSplash?.(strength);
  }

  release(x: number) {
    this.disturb(x, 4.5, 40);
  }

  private spray(x: number, y: number, count: number, vx0: number, coral = false) {
    for (let i = 0; i < count && this.drops.length < 140; i++) {
      const a = -Math.PI / 2 + (this.rng() - 0.5) * 1.5;
      const sp = 160 + this.rng() * 380;
      this.drops.push({
        x: x + (this.rng() - 0.5) * 16,
        y,
        vx: Math.cos(a) * sp * 0.55 + vx0,
        vy: Math.sin(a) * sp,
        r: 0.8 + this.rng() * 1.9,
        coral,
        life: 1,
      });
    }
  }

  /* ------------------------------------------------------------ simulate */

  private stepPhysics() {
    const { n, height: h, vel: v } = this;
    const K = 0.2;
    const damp = 0.9935;
    const pull = 0.0006;
    for (let i = 1; i < n - 1; i++) {
      v[i] += K * (h[i - 1] + h[i + 1] - 2 * h[i]) - pull * h[i];
    }
    for (let i = 1; i < n - 1; i++) {
      v[i] *= damp;
      h[i] += v[i];
    }
    // Open-ish edges: absorb a little so waves do not ring forever in a box
    h[0] = h[1] * 0.9;
    h[n - 1] = h[n - 2] * 0.9;
    v[0] = v[1] * 0.9;
    v[n - 1] = v[n - 2] * 0.9;
  }

  frame(dtRaw: number, drive: TideDrive, nowMs: number) {
    const dt = Math.min(dtRaw, 0.05);
    this.time += dt;

    // Level follows its target like a heavy, well-damped spring.
    const k = 38;
    const c = 2 * Math.sqrt(k) * 0.95;
    this.levelVel += (k * (drive.level - this.levelPos) - c * this.levelVel) * dt;
    this.levelPos += this.levelVel * dt;

    // Wind: tiny random impulses keep the surface alive
    this.windClock += dt;
    const windGain = drive.wind * (this.reduce ? 0.25 : 1);
    while (this.windClock > 0.09) {
      this.windClock -= 0.09;
      const x = this.rng() * this.w;
      this.disturb(x, (this.rng() - 0.5) * 0.9 * windGain, 10 + this.rng() * 22);
    }

    if (drive.beat !== this.lastBeat) {
      if (this.lastBeat !== -1 && drive.buoy) this.onBeat();
      this.lastBeat = drive.beat;
    }
    this.pulse *= Math.exp(-dt * 4.2);
    for (const r of this.rings) r.age += dt;
    this.rings = this.rings.filter((r) => r.age < 1.7);

    this.acc += dt;
    const step = 1 / 120;
    let guard = 0;
    while (this.acc >= step && guard++ < 12) {
      this.stepPhysics();
      this.acc -= step;
    }
    if (guard >= 12) this.acc = 0;

    const surfaceY = this.h * (1 - this.levelPos);
    for (const d of this.drops) {
      d.vy += 1500 * dt;
      d.x += d.vx * dt;
      d.y += d.vy * dt;
      d.life -= dt * 0.35;
      const sy = surfaceY - this.height[this.col(d.x)];
      if (d.vy > 0 && d.y >= sy) {
        d.life = 0;
        if (!d.coral) this.vel[this.col(d.x)] -= 0.5 * d.r;
      }
    }
    this.drops = this.drops.filter((d) => d.life > 0 && d.x > -20 && d.x < this.w + 20);

    this.draw(drive, nowMs);
  }

  private onBeat() {
    this.pulse = 1;
    this.rings.push({ x: this.buoyX, age: 0 });
    this.disturb(this.buoyX, -2.6, 16);
    const surfaceY = this.h * (1 - this.levelPos) - this.height[this.col(this.buoyX)];
    this.spray(this.buoyX, surfaceY, 4, 0, true);
  }

  /* ---------------------------------------------------------------- draw */

  private surfaceAt(i: number, base: number) {
    return base - this.height[i];
  }

  private layerY(x: number, t: number, base: number, amp: number, speed: number, ph: number, follow: number) {
    const i = this.col(x);
    return (
      base +
      amp * Math.sin(x * 0.009 + t * speed + ph) +
      amp * 0.6 * Math.sin(x * 0.021 - t * speed * 1.37 + ph * 2.1) -
      this.height[i] * follow
    );
  }

  private draw(drive: TideDrive, nowMs: number) {
    void nowMs;
    const ctx = this.canvas.getContext("2d");
    if (!ctx) return;
    const { w, h, dpr } = this;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    if (!this.bg) {
      const g = ctx.createLinearGradient(0, 0, 0, h);
      g.addColorStop(0, "#03080b");
      g.addColorStop(0.55, "#06141a");
      g.addColorStop(1, "#08202a");
      this.bg = g;
    }
    ctx.fillStyle = this.bg;
    ctx.fillRect(0, 0, w, h);

    const base = h * (1 - this.levelPos);
    const sync = clamp(drive.sync, 0, 1);
    const tint = mix(COLD, WARM, sync);

    // Light on the horizon, brighter as the tide comes in
    const glow = ctx.createRadialGradient(w / 2, base, 0, w / 2, base, Math.max(w, h) * 0.7);
    glow.addColorStop(0, `rgba(${tint},${0.1 + 0.07 * sync})`);
    glow.addColorStop(1, `rgba(${tint},0)`);
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, w, h);

    const t = this.time;
    const step = Math.max(4, this.dx);

    // Two quiet layers behind the live surface
    const layers: [number, number, number, number, number, string][] = [
      [-20, 5.5, 0.55, 0.0, 0.35, `rgba(${tint},0.10)`],
      [-9, 4, 0.8, 2.2, 0.6, `rgba(${tint},0.14)`],
    ];
    for (const [off, amp, sp, ph, follow, fill] of layers) {
      ctx.beginPath();
      ctx.moveTo(0, h);
      for (let x = 0; x <= w + step; x += step) ctx.lineTo(x, this.layerY(x, t, base + off, amp, sp, ph, follow));
      ctx.lineTo(w, h);
      ctx.closePath();
      ctx.fillStyle = fill;
      ctx.fill();
    }

    // The live surface
    const surf = ctx.createLinearGradient(0, base - 30, 0, h);
    surf.addColorStop(0, `rgba(${tint},0.34)`);
    surf.addColorStop(0.25, `rgba(${mix(COLD, WARM, sync * 0.6)},0.13)`);
    surf.addColorStop(1, "rgba(4,16,22,0.96)");
    ctx.beginPath();
    ctx.moveTo(0, h);
    ctx.lineTo(0, this.surfaceAt(0, base));
    for (let i = 1; i < this.n - 1; i++) {
      const x0 = (i - 1) * this.dx;
      const x1 = i * this.dx;
      const xm = (x0 + x1) / 2;
      const ym = (this.surfaceAt(i - 1, base) + this.surfaceAt(i, base)) / 2;
      ctx.quadraticCurveTo(x0, this.surfaceAt(i - 1, base), xm, ym);
    }
    ctx.lineTo(w, this.surfaceAt(this.n - 1, base));
    ctx.lineTo(w, h);
    ctx.closePath();
    ctx.fillStyle = surf;
    ctx.fill();

    // Plankton rides inside the water column
    const depth = h - base;
    if (depth > 20) {
      for (const p of this.plankton) {
        p.d -= p.sp * 0.016;
        if (p.d < 0.02) {
          p.d = 1;
          p.x = this.rng();
        }
        const x = p.x * w + Math.sin(t * 0.4 + p.ph) * 14;
        const y = base + 14 + p.d * (depth - 14);
        const a = 0.1 + 0.22 * Math.sin(t * 0.8 + p.ph) ** 2;
        ctx.fillStyle = `rgba(232,242,238,${a * Math.min(1, p.d * 3)})`;
        ctx.beginPath();
        ctx.arc(x, y, p.s * (0.6 + p.d * 0.6), 0, 6.283);
        ctx.fill();
      }
    }

    // Crest line: broad soft stroke, then a fine bright one
    const crest = () => {
      ctx.beginPath();
      ctx.moveTo(0, this.surfaceAt(0, base));
      for (let i = 1; i < this.n - 1; i++) {
        const x0 = (i - 1) * this.dx;
        const x1 = i * this.dx;
        const xm = (x0 + x1) / 2;
        const ym = (this.surfaceAt(i - 1, base) + this.surfaceAt(i, base)) / 2;
        ctx.quadraticCurveTo(x0, this.surfaceAt(i - 1, base), xm, ym);
      }
      ctx.lineTo(w, this.surfaceAt(this.n - 1, base));
    };
    crest();
    ctx.lineWidth = 7;
    ctx.strokeStyle = `rgba(${tint},0.08)`;
    ctx.stroke();
    crest();
    ctx.lineWidth = 1.25;
    ctx.strokeStyle = "rgba(232,242,238,0.62)";
    ctx.stroke();

    // Heartbeat rings on the surface
    for (const r of this.rings) {
      const k = r.age / 1.7;
      const e = 1 - (1 - k) ** 3;
      const rx = 14 + e * Math.min(420, w * 0.42);
      ctx.beginPath();
      ctx.ellipse(r.x, base - this.height[this.col(r.x)], rx, rx * 0.085, 0, 0, 6.283);
      ctx.strokeStyle = `rgba(255,111,77,${0.55 * (1 - k) ** 1.6})`;
      ctx.lineWidth = 1.4;
      ctx.stroke();
    }

    // Droplets
    for (const d of this.drops) {
      ctx.fillStyle = d.coral ? `rgba(255,132,102,${clamp(d.life, 0, 1)})` : `rgba(232,242,238,${clamp(d.life * 0.9, 0, 0.9)})`;
      ctx.beginPath();
      ctx.arc(d.x, d.y, d.r, 0, 6.283);
      ctx.fill();
    }

    // Buoy
    if (drive.buoy) {
      const i = this.col(this.buoyX);
      const bx = this.buoyX;
      const by = base - this.height[i];
      const slope = (this.height[Math.min(this.n - 1, i + 2)] - this.height[Math.max(0, i - 2)]) / (this.dx * 4);
      this.buoyY = by;
      const p = this.pulse;
      const halo = ctx.createRadialGradient(bx, by - 6, 0, bx, by - 6, 70 + 40 * p);
      halo.addColorStop(0, `rgba(255,111,77,${0.2 + 0.4 * p})`);
      halo.addColorStop(1, "rgba(255,111,77,0)");
      ctx.fillStyle = halo;
      ctx.fillRect(bx - 130, by - 140, 260, 260);
      ctx.save();
      ctx.translate(bx, by - 5);
      ctx.rotate(-slope * 1.4);
      ctx.beginPath();
      ctx.arc(0, 0, 6.5 + 2.2 * p, 0, 6.283);
      ctx.fillStyle = "#ff6f4d";
      ctx.fill();
      ctx.beginPath();
      ctx.arc(-1.8, -2, 2, 0, 6.283);
      ctx.fillStyle = "rgba(255,255,255,0.55)";
      ctx.fill();
      ctx.restore();
    }
  }
}
