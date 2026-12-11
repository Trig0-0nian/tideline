import { motion } from "motion/react";
import { useEffect, useMemo, useRef, useState } from "react";
import { clamp, monotonePath } from "../lib/dsp";

export interface ChartStage {
  pace: number;
  swing: number;
  valid: boolean;
  sync?: number;
  meanHr?: number;
}

const M = { l: 46, r: 22, t: 38, b: 52 };

export default function ResonanceChart({
  stages,
  estimate,
  truth,
  className = "",
  delay = 0,
}: {
  stages: ChartStage[];
  estimate?: number | null;
  truth?: number;
  className?: string;
  delay?: number;
}) {
  const [hover, setHover] = useState<number | null>(null);
  const [W, setW] = useState(760);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const fit = () => setW(Math.max(300, Math.round(el.getBoundingClientRect().width)));
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const H = Math.round(clamp(W * 0.4, 250, 360));

  const geo = useMemo(() => {
    const sorted = [...stages].sort((a, b) => a.pace - b.pace);
    const lo = Math.min(...sorted.map((s) => s.pace)) - 0.25;
    const hi = Math.max(...sorted.map((s) => s.pace)) + 0.25;
    const top = Math.max(8, Math.max(...sorted.map((s) => s.swing)) * 1.22);
    const X = (p: number) => M.l + ((p - lo) / (hi - lo)) * (W - M.l - M.r);
    const Y = (v: number) => H - M.b - (v / top) * (H - M.t - M.b);
    const valid = sorted.filter((s) => s.valid);
    const pts = valid.map((s) => ({ x: X(s.pace), y: Y(s.swing) }));
    const line = monotonePath(pts);
    const area = pts.length ? `${line} L${pts[pts.length - 1].x},${Y(0)} L${pts[0].x},${Y(0)} Z` : "";
    const gridVals = [0.25, 0.5, 0.75].map((f) => Math.round(top * f));
    return { sorted, X, Y, line, area, gridVals, top, lo, hi };
  }, [stages, W, H]);

  const { sorted, X, Y } = geo;
  const active = hover !== null ? sorted[hover] : null;

  const onMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const px = ((e.clientX - r.left) / r.width) * W;
    let best = 0;
    let bd = Infinity;
    sorted.forEach((s, i) => {
      const d = Math.abs(X(s.pace) - px);
      if (d < bd) {
        bd = d;
        best = i;
      }
    });
    setHover(best);
  };

  return (
    <div ref={box} className={`relative ${className}`}>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        className="block h-auto w-full touch-pan-y overflow-visible"
        onPointerMove={onMove}
        onPointerDown={onMove}
        onPointerLeave={() => setHover(null)}
        role="img"
        aria-label="Heart-rate swing at each breathing pace"
      >
        <defs>
          <linearGradient id="areaFill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#7fd0c8" stopOpacity="0.38" />
            <stop offset="1" stopColor="#7fd0c8" stopOpacity="0" />
          </linearGradient>
        </defs>

        {geo.gridVals.map((v) => (
          <g key={v}>
            <line x1={M.l} x2={W - M.r} y1={Y(v)} y2={Y(v)} stroke="rgba(232,242,238,0.09)" strokeDasharray="2 6" />
            <text x={M.l - 10} y={Y(v) + 4} textAnchor="end" className="fill-mute" style={{ font: "10.5px var(--font-mono)" }}>
              {v}
            </text>
          </g>
        ))}
        <line x1={M.l} x2={W - M.r} y1={Y(0)} y2={Y(0)} stroke="rgba(232,242,238,0.22)" />

        {sorted.map((s) => (
          <text key={s.pace} x={X(s.pace)} y={H - M.b + 24} textAnchor="middle" className="fill-mute" style={{ font: "11px var(--font-mono)" }}>
            {s.pace.toFixed(1)}
          </text>
        ))}
        <text x={W - M.r} y={H - 6} textAnchor="end" className="fill-mute" style={{ font: "10px var(--font-mono)", letterSpacing: "0.12em" }}>
          BREATHS PER MINUTE
        </text>
        <text x={M.l - 36} y={M.t - 18} className="fill-mute" style={{ font: "10px var(--font-mono)", letterSpacing: "0.12em" }}>
          SWING, BPM
        </text>

        <motion.path
          d={geo.area}
          fill="url(#areaFill)"
          initial={{ opacity: 0 }}
          whileInView={{ opacity: 1 }}
          viewport={{ once: true, amount: 0.4 }}
          transition={{ duration: 1.2, delay: delay + 0.9 }}
        />
        <motion.path
          d={geo.line}
          fill="none"
          stroke="#7fd0c8"
          strokeWidth="2.4"
          strokeLinecap="round"
          initial={{ pathLength: 0 }}
          whileInView={{ pathLength: 1 }}
          viewport={{ once: true, amount: 0.4 }}
          transition={{ duration: 1.5, delay, ease: [0.65, 0, 0.2, 1] }}
        />

        {truth !== undefined && (
          <g>
            <line x1={X(truth)} x2={X(truth)} y1={M.t} y2={Y(0)} stroke="rgba(232,242,238,0.5)" strokeDasharray="1 5" strokeLinecap="round" />
            <text x={X(truth)} y={M.t - 8} textAnchor="middle" className="fill-foam/60" style={{ font: "10px var(--font-mono)", letterSpacing: "0.1em" }}>
              BUILT-IN {truth.toFixed(1)}
            </text>
          </g>
        )}

        {estimate != null && (
          <motion.g initial={{ opacity: 0 }} whileInView={{ opacity: 1 }} viewport={{ once: true, amount: 0.4 }} transition={{ delay: delay + 1.2, duration: 0.8 }}>
            <line x1={X(estimate)} x2={X(estimate)} y1={M.t + 4} y2={Y(0)} stroke="#ff6f4d" strokeWidth="1.2" />
            <circle cx={X(estimate)} cy={M.t + 4} r="3.5" fill="#ff6f4d" />
            <text x={X(estimate) + 10} y={M.t + 8} className="fill-coral" style={{ font: "12px var(--font-mono)" }}>
              {estimate.toFixed(1)}
            </text>
          </motion.g>
        )}

        {sorted.map((s, i) => (
          <motion.g key={s.pace} initial={{ scale: 0, opacity: 0 }} whileInView={{ scale: 1, opacity: 1 }} viewport={{ once: true, amount: 0.4 }} transition={{ type: "spring", stiffness: 260, damping: 16, delay: delay + 0.5 + i * 0.16 }} style={{ transformOrigin: `${X(s.pace)}px ${Y(s.swing)}px`, transformBox: "view-box" }}>
            <circle cx={X(s.pace)} cy={Y(s.swing)} r={hover === i ? 9 : 5} fill={s.valid ? "#04090c" : "none"} stroke={s.valid ? "#e8f2ee" : "rgba(232,242,238,0.35)"} strokeWidth="1.8" style={{ transition: "r 0.25s cubic-bezier(0.16,1,0.3,1)" }} />
          </motion.g>
        ))}

        {active && (
          <line x1={X(active.pace)} x2={X(active.pace)} y1={Y(active.swing) + 12} y2={Y(0)} stroke="rgba(232,242,238,0.25)" />
        )}
      </svg>

      {active && (
        <div
          className="pointer-events-none absolute z-10 -translate-x-1/2 -translate-y-full rounded-xl border border-line bg-deep/95 px-3.5 py-2.5 shadow-2xl backdrop-blur"
          style={{ left: `${(X(active.pace) / W) * 100}%`, top: `${(Y(active.swing) / H) * 100}%`, marginTop: -16 }}
        >
          <p className="num text-[12px] text-foam">{active.pace.toFixed(1)} breaths / min</p>
          <p className="num mt-0.5 text-[12px] text-mute">
            {active.valid ? `${active.swing.toFixed(1)} bpm swing` : "not enough clean pulse"}
            {active.valid && active.sync !== undefined ? ` · ${Math.round(active.sync * 100)}% in step` : ""}
          </p>
        </div>
      )}
    </div>
  );
}
