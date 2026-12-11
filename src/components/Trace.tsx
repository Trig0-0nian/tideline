import { useEffect, useRef, type MutableRefObject } from "react";
import type { Engine } from "../lib/engine";
import { guideAt } from "../lib/plan";
import { clamp } from "../lib/dsp";

/**
 * Scrolling strip: the tide you are asked to follow (pale line) against your own
 * heart rate (coral). When the two rise and fall together, you can see it.
 */
export default function Trace({ engine, span = 48, className = "" }: { engine: MutableRefObject<Engine | null>; span?: number; className?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    let w = 0;
    let h = 0;
    const fit = () => {
      const r = canvas.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      w = r.width;
      h = r.height;
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(canvas);

    let mid = 70;
    let range = 10;
    let raf = 0;
    let lastDraw = 0;
    const padY = 14;

    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      if (now - lastDraw < 30 || document.hidden) return;
      lastDraw = now;
      const e = engine.current;
      ctx.clearRect(0, 0, w, h);
      if (!e) return;

      const clock = e.clock;
      const x0 = clock - span;
      const X = (t: number) => ((t - x0) / span) * w;

      // fade the left edge into nothing
      const fade = ctx.createLinearGradient(0, 0, w, 0);
      fade.addColorStop(0, "rgba(0,0,0,0)");
      fade.addColorStop(0.18, "rgba(0,0,0,1)");
      fade.addColorStop(1, "rgba(0,0,0,1)");

      // tide
      if (e.startedAt !== null) {
        ctx.beginPath();
        let started = false;
        for (let px = 0; px <= w; px += 3) {
          const t = x0 + (px / w) * span;
          const st = t - e.startedAt;
          if (st < 0) continue;
          const lv = guideAt(e.plan, st).level;
          const y = padY + (1 - lv) * (h - padY * 2);
          if (!started) {
            ctx.moveTo(px, y);
            started = true;
          } else ctx.lineTo(px, y);
        }
        ctx.strokeStyle = "rgba(232,242,238,0.34)";
        ctx.lineWidth = 1.25;
        ctx.stroke();
      }

      // heart rate
      const pts = e.points.filter((p) => p.t >= x0 - 2);
      if (pts.length > 1) {
        let lo = Infinity;
        let hi = -Infinity;
        let sum = 0;
        for (const p of pts) {
          lo = Math.min(lo, p.hr);
          hi = Math.max(hi, p.hr);
          sum += p.hr;
        }
        const targetMid = sum / pts.length;
        const targetRange = Math.max(9, (hi - lo) * 0.62);
        mid += (targetMid - mid) * 0.06;
        range += (targetRange - range) * 0.06;
        const Y = (hr: number) => h / 2 - ((hr - mid) / range) * (h / 2 - padY);

        const path = () => {
          ctx.beginPath();
          ctx.moveTo(X(pts[0].t), Y(pts[0].hr));
          for (let i = 1; i < pts.length; i++) {
            const a = pts[i - 1];
            const b = pts[i];
            const mx = (X(a.t) + X(b.t)) / 2;
            const my = (Y(a.hr) + Y(b.hr)) / 2;
            ctx.quadraticCurveTo(X(a.t), Y(a.hr), mx, my);
          }
          const last = pts[pts.length - 1];
          ctx.lineTo(X(last.t), Y(last.hr));
        };
        path();
        ctx.strokeStyle = "rgba(255,111,77,0.18)";
        ctx.lineWidth = 6;
        ctx.lineJoin = "round";
        ctx.stroke();
        path();
        ctx.strokeStyle = "#ff6f4d";
        ctx.lineWidth = 1.7;
        ctx.stroke();
        const last = pts[pts.length - 1];
        const lx = clamp(X(last.t), 0, w);
        ctx.beginPath();
        ctx.arc(lx, Y(last.hr), 3.2, 0, 6.283);
        ctx.fillStyle = "#ff6f4d";
        ctx.fill();
      }

      // left-edge fade via destination-in
      ctx.globalCompositeOperation = "destination-in";
      ctx.fillStyle = fade;
      ctx.fillRect(0, 0, w, h);
      ctx.globalCompositeOperation = "source-over";
    };
    raf = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
    };
  }, [engine, span]);

  return <canvas ref={ref} className={`block h-full w-full ${className}`} aria-hidden="true" />;
}
