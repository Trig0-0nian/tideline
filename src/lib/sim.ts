import { TAU, clamp, gaussian, mulberry32 } from "./dsp";

/**
 * A synthetic fingertip. It is not a canned recording: the heart rate follows a
 * respiratory-sinus-arrhythmia model whose amplitude depends on how fast the
 * "person" is breathing, peaking at a hidden resonance pace. The pulse waveform is
 * then drawn from the instantaneous heart phase and degraded with baseline wander,
 * sensor noise and the occasional motion artefact, so the real pipeline has real
 * work to do.
 */
export interface SimProfile {
  /** hidden resonance pace in breaths per minute */
  resonance: number;
  /** peak heart-rate swing (bpm, amplitude) at resonance */
  peak: number;
  /** floor swing (bpm) far from resonance */
  floor: number;
  /** width of the resonance in breaths/min */
  width: number;
  hr0: number;
}

export function randomProfile(seed: number): SimProfile {
  const r = mulberry32(seed ^ 0x9e3779b9);
  return {
    resonance: 4.9 + r() * 1.5,
    peak: 5 + r() * 6,
    floor: 1 + r() * 1.2,
    width: 0.6 + r() * 0.5,
    hr0: 58 + r() * 22,
  };
}

export class SimHeart {
  readonly profile: SimProfile;
  private rand: () => number;
  private theta = 0;
  private amp: number;
  private drift = 0;
  private artefact = 0;
  private t = 0;

  constructor(
    public readonly seed: number,
    profile?: SimProfile,
  ) {
    this.profile = profile ?? randomProfile(seed);
    this.rand = mulberry32(seed);
    this.amp = this.profile.floor;
    this.theta = this.rand();
  }

  swingFor(paceBpm: number) {
    const p = this.profile;
    return p.floor + (p.peak - p.floor) * Math.exp(-(((paceBpm - p.resonance) / p.width) ** 2));
  }

  /** Advance by dt seconds. breathPhase is cumulative breaths (1.0 = one full breath). */
  step(dt: number, breathPhase: number, paceBpm: number): number {
    const p = this.profile;
    this.t += dt;
    // Physiology adapts to a new pace over several seconds, not instantly.
    this.amp += (this.swingFor(paceBpm) - this.amp) * (dt / 5);
    // Slow wandering of the baseline rate
    this.drift += (-this.drift * dt) / 25 + 0.32 * Math.sqrt(dt) * gaussian(this.rand);
    const hr =
      p.hr0 + this.drift + this.amp * Math.sin(TAU * (breathPhase - 0.12)) + 0.6 * Math.sin(TAU * 0.1 * this.t);
    this.theta += (hr / 60) * dt + 0.0016 * gaussian(this.rand);
    const x = this.theta - Math.floor(this.theta);

    const pulse = Math.exp(-(((x - 0.16) / 0.075) ** 2)) + 0.32 * Math.exp(-(((x - 0.46) / 0.1) ** 2));

    // Occasional movement: a step that relaxes back
    if (this.rand() < dt / 75) this.artefact = (this.rand() < 0.5 ? -1 : 1) * (6 + this.rand() * 8);
    this.artefact *= Math.exp(-dt / 0.35);

    const wander = 1.2 * Math.sin(TAU * breathPhase) + 0.8 * Math.sin(TAU * 0.031 * this.t);
    const noise = 0.14 * gaussian(this.rand);
    // Brightness falls a little with each pulse of blood
    return clamp(205 - 3.0 * pulse + wander + noise + this.artefact, 0, 255);
  }
}
