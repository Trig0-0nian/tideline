/**
 * Quiet audio for eyes-closed breathing: a low two-voice drone whose pitch follows the
 * tide (a fifth up on the inhale, back down on the exhale), a soft thump for each
 * heartbeat, and a bell between stages. Created lazily from a user gesture.
 */
export class Sound {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private padGain!: GainNode;
  private o1!: OscillatorNode;
  private o2!: OscillatorNode;
  private o3!: OscillatorNode;
  private filter!: BiquadFilterNode;
  enabled = true;
  private padOn = false;

  /** Must be called from a click or key handler the first time. */
  async unlock() {
    if (this.ctx) {
      if (this.ctx.state === "suspended") await this.ctx.resume().catch(() => {});
      return;
    }
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    const ctx = new AC();
    this.ctx = ctx;
    this.master = ctx.createGain();
    this.master.gain.value = 0.9;
    this.master.connect(ctx.destination);

    this.filter = ctx.createBiquadFilter();
    this.filter.type = "lowpass";
    this.filter.frequency.value = 700;
    this.filter.Q.value = 0.4;
    this.padGain = ctx.createGain();
    this.padGain.gain.value = 0;
    this.o1 = ctx.createOscillator();
    this.o2 = ctx.createOscillator();
    this.o3 = ctx.createOscillator();
    this.o1.type = "sine";
    this.o2.type = "triangle";
    this.o3.type = "sine";
    this.o1.frequency.value = 110;
    this.o2.frequency.value = 165;
    this.o3.frequency.value = 220.6;
    const g2 = ctx.createGain();
    g2.gain.value = 0.35;
    const g3 = ctx.createGain();
    g3.gain.value = 0.2;
    this.o1.connect(this.filter);
    this.o2.connect(g2).connect(this.filter);
    this.o3.connect(g3).connect(this.filter);
    this.filter.connect(this.padGain).connect(this.master);
    this.o1.start();
    this.o2.start();
    this.o3.start();
    if (ctx.state === "suspended") await ctx.resume().catch(() => {});
  }

  /** level 0..1 of the tide. Call every frame while a reading runs. */
  pad(level: number, on: boolean) {
    const ctx = this.ctx;
    if (!ctx) return;
    const now = ctx.currentTime;
    const want = on && this.enabled;
    const f = 110 * Math.pow(1.5, level);
    this.o1.frequency.setTargetAtTime(f, now, 0.12);
    this.o2.frequency.setTargetAtTime(f * 1.5, now, 0.12);
    this.o3.frequency.setTargetAtTime(f * 2.005, now, 0.12);
    this.filter.frequency.setTargetAtTime(420 + 900 * level, now, 0.15);
    this.padGain.gain.setTargetAtTime(want ? 0.03 + 0.05 * level : 0, now, want ? 0.25 : 0.1);
    this.padOn = want;
  }

  silence() {
    if (this.ctx && this.padOn) this.padGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.1);
    this.padOn = false;
  }

  beat() {
    const ctx = this.ctx;
    if (!ctx || !this.enabled) return;
    const t = ctx.currentTime;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = "sine";
    o.frequency.setValueAtTime(96, t);
    o.frequency.exponentialRampToValueAtTime(48, t + 0.14);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.1, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.18);
    o.connect(g).connect(this.master);
    o.start(t);
    o.stop(t + 0.2);
  }

  bell(pitch = 1, strength = 1) {
    const ctx = this.ctx;
    if (!ctx || !this.enabled) return;
    const t = ctx.currentTime;
    for (const [ratio, vol, decay] of [
      [1, 0.05, 2.4],
      [1.5, 0.028, 1.9],
      [2.01, 0.014, 1.2],
    ] as const) {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = "sine";
      o.frequency.value = 523.25 * pitch * ratio;
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(vol * strength, t + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, t + decay);
      o.connect(g).connect(this.master);
      o.start(t);
      o.stop(t + decay + 0.05);
    }
  }

  plink(strength = 1) {
    const ctx = this.ctx;
    if (!ctx || !this.enabled) return;
    const t = ctx.currentTime;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = "sine";
    o.frequency.setValueAtTime(380 + Math.random() * 260, t);
    o.frequency.exponentialRampToValueAtTime(180, t + 0.25);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.035 * strength, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.3);
    o.connect(g).connect(this.master);
    o.start(t);
    o.stop(t + 0.32);
  }

  dispose() {
    const ctx = this.ctx;
    this.ctx = null;
    if (!ctx) return;
    try {
      this.padGain.gain.setTargetAtTime(0, ctx.currentTime, 0.05);
      setTimeout(() => ctx.close().catch(() => {}), 200);
    } catch {
      /* context already closed */
    }
  }
}
