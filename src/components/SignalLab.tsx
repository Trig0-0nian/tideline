import { useEffect, useRef, useState } from "react";
import { BeatPipeline, type Beat } from "../lib/pipeline";
import { SimHeart } from "../lib/sim";
import { levelAt } from "../lib/plan";
import type { HrPoint } from "../lib/analysis";

/**
 * A live look at the measurement chain: a sample heart's raw signal, the filtered
 * signal with the beats the detector found, and the heart rate that falls out.
 * The slider sets the breathing pace; the sample heart swings widest near 5.5.
 */
export default function SignalLab() {
  const ref = useRef<HTMLCanvasElement>(null);
  const [pace, setPace] = useState(6.5);
  const [swing, setSwing] = useState<number | null>(null);
  const paceRef = useRef(pace);
  paceRef.current = pace;

  useEffect(() => {
    const canvas = ref.current!;
    const ctx = canvas.getContext("2d")!;
    let w = 0;
    let h = 0;
    const fit = () => {
      const r = canvas.getBoundingClientRect();
      const dpr = Math.min(devicePixelRatio || 1, 2);
      w = r.width;
      h = r.height;
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(canvas);

    const beats: Beat[] = [];
    const pts: HrPoint[] = [];
    const pipe = new BeatPipeline((b) => {
      beats.push(b);
      if (b.ok && b.ibi) pts.push({ t: b.t - b.ibi / 2, hr: 60 / b.ibi });
      while (pts.length > 80) pts.shift();
      while (beats.length > 80) beats.shift();
    });
    const heart = new SimHeart(7, { resonance: 5.5, peak: 9.5, floor: 1.4, width: 0.7, hr0: 68 });

    const dt = 1 / 30;
    const span = 14;
    let t = 0;
    let phase = 0;
    let acc = 0;
    let last = performance.now();
    let raf = 0;
    const levels: { t: number; v: number }[] = [];
    let readout = 0;

    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      const real = Math.min(0.1, (now - last) / 1000);
      last = now;
      if (document.hidden) return;
      acc += real;
      while (acc >= dt) {
        acc -= dt;
        t += dt;
        phase += (paceRef.current / 60) * dt;
        pipe.feedUniform(t, heart.step(dt, phase, paceRef.current));
        levels.push({ t, v: levelAt(phase - Math.floor(phase)) });
        while (levels.length && t - levels[0].t > span) levels.shift();
      }

      ctx.clearRect(0, 0, w, h);
      const laneH = h / 3;
      const X = (tt: number) => w * (1 - (t - tt) / span);
      const lanes = ["01  RAW RED CHANNEL", "02  FILTERED, BEATS FOUND", "03  HEART RATE, BEAT TO BEAT"];
      lanes.forEach((txt, i) => {
        ctx.fillStyle = "#7d969b";
        ctx.font = "10px 'Geist Mono Variable', monospace";
        ctx.fillText(txt, 0, i * laneH + 12);
        if (i) {
          ctx.strokeStyle = "rgba(232,242,238,0.09)";
          ctx.beginPath();
          ctx.moveTo(0, i * laneH);
          ctx.lineTo(w, i * laneH);
          ctx.stroke();
        }
      });

      const tr = pipe.trace;
      if (tr.length > 4) {
        // lane 1
        let mean = 0;
        for (const p of tr) mean += p.raw;
        mean /= tr.length;
        let m1 = 1;
        for (const p of tr) m1 = Math.max(m1, Math.abs(p.raw - mean));
        ctx.beginPath();
        tr.forEach((p, i) => {
          const x = X(p.t);
          const y = laneH * 0.58 - ((p.raw - mean) / m1) * laneH * 0.3;
          if (i) ctx.lineTo(x, y);
          else ctx.moveTo(x, y);
        });
        ctx.strokeStyle = "rgba(232,242,238,0.55)";
        ctx.lineWidth = 1.2;
        ctx.stroke();

        // lane 2
        let m2 = 0.3;
        for (const p of tr) m2 = Math.max(m2, Math.abs(p.f));
        const y2 = (v: number) => laneH * 1.58 - (v / m2) * laneH * 0.3;
        ctx.beginPath();
        tr.forEach((p, i) => (i ? ctx.lineTo(X(p.t), y2(p.f)) : ctx.moveTo(X(p.t), y2(p.f))));
        ctx.strokeStyle = "#7fd0c8";
        ctx.lineWidth = 1.6;
        ctx.stroke();
        ctx.fillStyle = "#ff6f4d";
        for (const b of beats) {
          if (t - b.t > span) continue;
          let best = tr[0];
          for (const p of tr) if (Math.abs(p.t - b.t) < Math.abs(best.t - b.t)) best = p;
          ctx.globalAlpha = b.ok ? 1 : 0.35;
          ctx.beginPath();
          ctx.arc(X(b.t), y2(best.f), 3.4, 0, 6.283);
          ctx.fill();
        }
        ctx.globalAlpha = 1;
      }

      // lane 3: tide behind, heart rate in front
      ctx.beginPath();
      levels.forEach((p, i) => {
        const x = X(p.t);
        const y = laneH * 3 - 14 - p.v * (laneH - 34);
        if (i) ctx.lineTo(x, y);
        else ctx.moveTo(x, y);
      });
      ctx.strokeStyle = "rgba(232,242,238,0.22)";
      ctx.lineWidth = 1.2;
      ctx.stroke();

      const win = pts.filter((p) => t - p.t <= span);
      if (win.length > 1) {
        const lo = 52;
        const hi = 86;
        const Y = (v: number) => laneH * 3 - 14 - ((v - lo) / (hi - lo)) * (laneH - 34);
        ctx.beginPath();
        win.forEach((p, i) => (i ? ctx.lineTo(X(p.t), Y(p.hr)) : ctx.moveTo(X(p.t), Y(p.hr))));
        ctx.strokeStyle = "#ff6f4d";
        ctx.lineWidth = 1.9;
        ctx.lineJoin = "round";
        ctx.stroke();
        if (now - readout > 400) {
          readout = now;
          let a = Infinity;
          let b = -Infinity;
          for (const p of win) {
            a = Math.min(a, p.hr);
            b = Math.max(b, p.hr);
          }
          setSwing(b - a);
        }
      }
    };
    raf = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
    };
  }, []);

  return (
    <div className="rounded-[28px] border border-line bg-gradient-to-b from-white/[0.04] to-transparent p-5 sm:p-8">
      <div className="h-[340px] sm:h-[400px]">
        <canvas ref={ref} className="block h-full w-full" aria-label="Live signal chain for a sample heart" />
      </div>
      <div className="mt-6 grid items-center gap-6 sm:grid-cols-[1fr_auto]">
        <div>
          <div className="mb-1 flex items-baseline justify-between">
            <span className="num text-[24px]">{pace.toFixed(1)}</span>
            <span className="num text-[12px] text-mute">breaths a minute</span>
          </div>
          <input type="range" className="pace" min={4.5} max={6.5} step={0.1} value={pace} onChange={(e) => setPace(Number(e.target.value))} aria-label="Breathing pace for the sample heart" />
          <div className="num flex justify-between text-[11px] text-mute">
            <span>4.5</span>
            <span>6.5</span>
          </div>
        </div>
        <div className="sm:text-right">
          <p className="label">Swing, last 14 s</p>
          <p className="num mt-1 text-[32px] leading-none">
            {swing !== null ? swing.toFixed(0) : "…"}
            <span className="ml-1.5 text-[12px] text-mute">bpm</span>
          </p>
        </div>
      </div>
    </div>
  );
}
