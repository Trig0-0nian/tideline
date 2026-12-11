import { animate, motion } from "motion/react";
import { useEffect, useMemo, useRef, useState } from "react";
import Button from "../components/Button";
import ResonanceChart from "../components/ResonanceChart";
import Reveal from "../components/Reveal";
import type { ReadingResult } from "../lib/analysis";
import { median } from "../lib/dsp";
import { fmtDate, fmtTime } from "../lib/format";
import { guideAt, inhaleExhale, makeReadingPlan } from "../lib/plan";
import { go } from "../lib/route";
import { clearReadings, removeReading, useReadings } from "../lib/store";

/* ---------------------------------------------------------------- helpers */

function Counter({ value, className = "" }: { value: number; className?: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const c = animate(0, value, {
      duration: 2.4,
      ease: [0.16, 1, 0.3, 1],
      onUpdate: (v) => {
        if (ref.current) ref.current.textContent = v.toFixed(1);
      },
    });
    return () => c.stop();
  }, [value]);
  return (
    <span ref={ref} className={className}>
      {value.toFixed(1)}
    </span>
  );
}

const sourceName = (s: ReadingResult["source"]) => (s === "camera" ? "Fingertip" : s === "sim" ? "Sample heart" : "Guide only");

const explain = {
  Clear: "The peak stands well clear of the other paces.",
  Probable: "The peak is visible but not by a wide margin. A Standard reading would firm it up.",
  Faint: "The curve is nearly flat. Try again when you are rested, with a steadier hand.",
} as const;

/* ---------------------------------------------------------- session ribbon */

function Ribbon({ r }: { r: ReadingResult }) {
  const W = 1000;
  const H = 210;
  const m = { l: 8, r: 8, t: 34, b: 14 };
  const plan = useMemo(() => makeReadingPlan(r.mode), [r.mode]);
  const total = plan.total;
  const X = (t: number) => m.l + (t / total) * (W - m.l - m.r);

  const { hrPath, tidePath, lo, hi } = useMemo(() => {
    const vals = r.trace.filter((v) => v > 0);
    const lo = vals.length ? Math.min(...vals) - 3 : 50;
    const hi = vals.length ? Math.max(...vals) + 3 : 90;
    const Y = (v: number) => H - m.b - ((v - lo) / (hi - lo)) * (H - m.t - m.b);
    let d = "";
    let pen = false;
    r.trace.forEach((v, i) => {
      if (v <= 0) {
        pen = false;
        return;
      }
      d += `${pen ? "L" : "M"}${X(i / 2).toFixed(1)},${Y(v).toFixed(1)} `;
      pen = true;
    });
    let td = "";
    for (let t = 0; t <= total; t += 0.5) {
      const lv = guideAt(plan, t).level;
      const y = H - m.b - (0.1 + lv * 0.8) * (H - m.t - m.b);
      td += `${t === 0 ? "M" : "L"}${X(t).toFixed(1)},${y.toFixed(1)} `;
    }
    return { hrPath: d, tidePath: td, lo, hi };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [r, plan, total]);

  return (
    <div>
      <svg viewBox={`0 0 ${W} ${H}`} className="block h-auto w-full overflow-visible" role="img" aria-label="Heart rate across the session against the breathing guide">
        {plan.segments.map((s, i) => (
          <g key={i}>
            <rect x={X(s.start)} y={m.t - 8} width={X(s.end) - X(s.start)} height={H - m.t - m.b + 8} fill={s.kind === "prep" ? "rgba(255,255,255,0.015)" : i % 2 ? "rgba(127,208,200,0.045)" : "rgba(127,208,200,0.0)"} />
            <text x={X(s.start) + 6} y={m.t - 16} fill="#7d969b" style={{ font: "10px var(--font-mono)", letterSpacing: "0.08em" }}>
              {s.kind === "prep" ? "SETTLE" : s.pace.toFixed(1)}
            </text>
            {i > 0 && <line x1={X(s.start)} x2={X(s.start)} y1={m.t - 8} y2={H - m.b} stroke="rgba(232,242,238,0.1)" />}
          </g>
        ))}
        <motion.path d={tidePath} fill="none" stroke="rgba(232,242,238,0.3)" strokeWidth="1.2" initial={{ pathLength: 0 }} whileInView={{ pathLength: 1 }} viewport={{ once: true }} transition={{ duration: 2.2, ease: "easeInOut" }} />
        <motion.path d={hrPath} fill="none" stroke="#ff6f4d" strokeWidth="1.8" strokeLinejoin="round" initial={{ pathLength: 0 }} whileInView={{ pathLength: 1 }} viewport={{ once: true }} transition={{ duration: 2.6, delay: 0.3, ease: "easeInOut" }} />
      </svg>
      <div className="num mt-3 flex items-center gap-6 text-[11px] text-mute">
        <span className="flex items-center gap-2">
          <i className="inline-block h-px w-5 bg-foam/40" />
          Breathing guide
        </span>
        <span className="flex items-center gap-2">
          <i className="inline-block h-[2px] w-5 bg-coral" />
          Heart rate, {Math.round(lo + 3)}–{Math.round(hi - 3)} bpm
        </span>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------- share card */

async function renderCard(r: ReadingResult): Promise<Blob | null> {
  const est = r.estimate;
  if (!est) return null;
  try {
    await Promise.all([document.fonts.load('220px "Instrument Serif"'), document.fonts.load('italic 40px "Instrument Serif"'), document.fonts.load('22px "Geist Mono Variable"')]);
  } catch {
    /* fall back to system fonts */
  }
  const W = 1080;
  const H = 1350;
  const c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  const x = c.getContext("2d")!;

  const bg = x.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, "#03080b");
  bg.addColorStop(1, "#08202a");
  x.fillStyle = bg;
  x.fillRect(0, 0, W, H);

  // water
  const layers: [number, number, string, number][] = [
    [930, 14, "rgba(127,208,200,0.10)", 0],
    [965, 11, "rgba(127,208,200,0.16)", 2],
    [1000, 9, "rgba(127,208,200,0.26)", 4],
  ];
  for (const [base, amp, fill, ph] of layers) {
    x.beginPath();
    x.moveTo(0, H);
    for (let px = 0; px <= W; px += 6) x.lineTo(px, base + amp * Math.sin(px * 0.012 + ph) + amp * 0.6 * Math.sin(px * 0.027 + ph * 2));
    x.lineTo(W, H);
    x.closePath();
    x.fillStyle = fill;
    x.fill();
  }

  x.fillStyle = "#7d969b";
  x.font = '22px "Geist Mono Variable", ui-monospace, monospace';
  x.letterSpacing = "4px";
  x.fillText("TIDELINE", 80, 110);
  x.textAlign = "right";
  x.fillText(fmtDate(r.at).toUpperCase(), W - 80, 110);
  x.textAlign = "left";

  x.fillStyle = "#e8f2ee";
  x.font = 'italic 54px "Instrument Serif", Georgia, serif';
  x.letterSpacing = "0px";
  x.fillText("Your tide", 80, 270);

  x.font = '470px "Instrument Serif", Georgia, serif';
  x.fillStyle = "#efe6d4";
  x.letterSpacing = "-10px";
  x.fillText(est.pace.toFixed(1), 66, 650);
  x.letterSpacing = "0px";

  const io = inhaleExhale(est.pace);
  x.fillStyle = "#e8f2ee";
  x.font = '40px "Geist Variable", system-ui, sans-serif';
  x.fillText("breaths a minute", 84, 735);
  x.fillStyle = "#7d969b";
  x.font = '26px "Geist Mono Variable", ui-monospace, monospace';
  x.fillText(`in ${io.inhale.toFixed(1)} s   out ${io.exhale.toFixed(1)} s`, 84, 790);

  // mini curve
  const pts = r.stages.filter((s) => s.valid);
  if (pts.length > 1) {
    const sorted = [...pts].sort((a, b) => a.pace - b.pace);
    const maxS = Math.max(...sorted.map((s) => s.swing));
    const cx0 = 80;
    const cx1 = W - 80;
    const cy0 = 880;
    const cy1 = 820;
    const lo = sorted[0].pace;
    const hi = sorted[sorted.length - 1].pace;
    x.beginPath();
    sorted.forEach((s, i) => {
      const px = cx0 + ((s.pace - lo) / (hi - lo)) * (cx1 - cx0);
      const py = cy0 - (s.swing / maxS) * (cy0 - cy1) * 1.0;
      if (i === 0) x.moveTo(px, py);
      else x.lineTo(px, py);
    });
    x.strokeStyle = "#7fd0c8";
    x.lineWidth = 3;
    x.lineJoin = "round";
    x.stroke();
    const ex = cx0 + ((est.pace - lo) / (hi - lo)) * (cx1 - cx0);
    x.fillStyle = "#ff6f4d";
    x.beginPath();
    x.arc(ex, cy1 - 4, 9, 0, 6.283);
    x.fill();
  }

  x.fillStyle = "#e8f2ee";
  x.font = '26px "Geist Mono Variable", ui-monospace, monospace';
  x.letterSpacing = "3px";
  x.fillText(`${est.label.toUpperCase()} READING  ·  ${sourceName(r.source).toUpperCase()}`, 80, 1240);
  x.letterSpacing = "0px";

  return new Promise((res) => c.toBlob((b) => res(b), "image/png"));
}

/* ------------------------------------------------------------------- page */

export default function Result({ id }: { id?: string }) {
  const readings = useReadings();
  const r = id ? readings.find((x) => x.id === id) : readings[0];
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [id]);

  if (!r) {
    return (
      <main className="mx-auto flex min-h-[80svh] max-w-[1320px] flex-col justify-center px-5 pb-24 pt-36 sm:px-8">
        <p className="label mb-6">Readings</p>
        <h1 className="display max-w-3xl text-balance" style={{ fontSize: "clamp(3rem, 7vw, 6.5rem)" }}>
          Nothing here yet.
        </h1>
        <p className="mt-7 max-w-md text-[17px] leading-relaxed text-foam/70">Readings you take are kept on this device and listed here.</p>
        <div className="mt-10 flex gap-3">
          <Button href="#/read" size="lg">
            Begin a reading
          </Button>
          <Button href="#/read?sample=1" size="lg" variant="ghost">
            Try a sample heart
          </Button>
        </div>
      </main>
    );
  }

  const est = r.estimate;
  const others = est ? r.stages.filter((s) => s.valid && s.swing !== est.swing).map((s) => s.swing) : [];
  const medOthers = others.length ? median(others) : 0;
  const io = est ? inhaleExhale(est.pace) : null;
  const best = est ? r.stages.reduce((b, s) => (s.valid && Math.abs(s.pace - est.pace) < Math.abs(b.pace - est.pace) ? s : b), r.stages[0]) : null;
  const validCount = r.stages.filter((s) => s.valid).length;

  const save = async () => {
    setSaving(true);
    const blob = await renderCard(r);
    setSaving(false);
    if (!blob) return;
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `tideline-${est!.pace.toFixed(1)}.png`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  };

  const past = readings.filter((x) => x.id !== r.id);

  return (
    <main className="relative">
      <div className="pointer-events-none absolute inset-x-0 top-0 h-[70svh]" style={{ background: "radial-gradient(70% 60% at 20% 0%, rgba(127,208,200,0.12), transparent 70%)" }} />

      <section className="relative mx-auto max-w-[1320px] px-5 pb-16 pt-32 sm:px-8 sm:pt-40">
        <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.1 }} className="label num">
          {fmtDate(r.at)} · {fmtTime(r.at)} · {sourceName(r.source)} · {r.mode === "quick" ? "Quick" : "Standard"}
        </motion.p>

        {est && io ? (
          <div className="mt-8 grid gap-12 lg:grid-cols-[auto_1fr] lg:items-end lg:gap-20">
            <div>
              <p className="display mb-5 text-[clamp(1.6rem,3vw,2.4rem)] italic text-bone">Your tide</p>
              <p className="display leading-[0.8] tracking-[-0.04em]" style={{ fontSize: "clamp(8rem, 24vw, 19rem)" }}>
                <Counter value={est.pace} />
              </p>
              <p className="mt-4 text-[18px] text-foam/85">breaths a minute</p>
              <p className="num mt-1.5 text-[13px] text-mute">
                in {io.inhale.toFixed(1)} s · out {io.exhale.toFixed(1)} s
              </p>
            </div>

            <div className="max-w-xl pb-3">
              <div className="mb-6 inline-flex items-center gap-2.5 rounded-full border border-line px-4 py-1.5">
                <span className={`h-2 w-2 rounded-full ${est.label === "Clear" ? "bg-tide" : est.label === "Probable" ? "bg-bone" : "bg-coral"}`} />
                <span className="label !text-foam">{est.label} reading</span>
              </div>
              <p className="text-[19px] leading-relaxed text-foam/85">
                At this pace your heart rate swung <span className="num text-foam">{est.swing.toFixed(0)} bpm</span> from low to high
                {medOthers > 0 && (
                  <>
                    , against <span className="num text-foam">{medOthers.toFixed(0)} bpm</span> at the other paces
                  </>
                )}
                . {explain[est.label]}
              </p>
              {est.edge && (
                <p className="mt-4 border-l border-coral/60 pl-4 text-[14.5px] leading-relaxed text-foam/65">
                  Your peak sat at the edge of the range tested. The real pace may lie a little beyond it, so read this as a direction rather than a verdict.
                </p>
              )}
              {r.truth !== undefined && (
                <p className="num mt-5 text-[12.5px] leading-relaxed text-mute">
                  Sample heart. Its built-in pace was {r.truth.toFixed(1)}, so the reading is off by {Math.abs(est.pace - r.truth).toFixed(1)}.
                </p>
              )}
              <div className="mt-9 flex flex-wrap gap-3">
                <Button variant="coral" size="lg" href={`#/practice?pace=${est.pace.toFixed(1)}`}>
                  Breathe at {est.pace.toFixed(1)}
                </Button>
                <Button variant="ghost" size="lg" onClick={save} disabled={saving}>
                  {saving ? "Preparing" : "Save as image"}
                </Button>
              </div>
            </div>
          </div>
        ) : (
          <div className="mt-8 max-w-3xl">
            <h1 className="display text-balance" style={{ fontSize: "clamp(3rem, 8vw, 7rem)" }}>
              No clear tide <em className="text-bone">this time.</em>
            </h1>
            <p className="mt-7 max-w-xl text-[17.5px] leading-relaxed text-foam/75">
              Only {validCount} of {r.stages.length} stages had a clean enough pulse to measure. That usually means the finger moved, pressed too hard, or slipped off the flash. Nothing is wrong with you.
            </p>
            <ul className="mt-6 max-w-xl space-y-2 text-[15px] text-foam/65">
              <li>Rest your forearm on a table and let the hand go heavy.</li>
              <li>Cover the lens and flash fully, pressing as if on a sleeping child&rsquo;s cheek.</li>
              <li>Try the Standard length for a steadier read.</li>
            </ul>
            <div className="mt-9 flex flex-wrap gap-3">
              <Button size="lg" href="#/read">
                Try again
              </Button>
              <Button size="lg" variant="ghost" href="#/method/limits">
                What affects accuracy
              </Button>
            </div>
          </div>
        )}
      </section>

      {/* curve */}
      <section className="relative mx-auto max-w-[1320px] px-5 pb-8 sm:px-8">
        <Reveal>
          <div className="rounded-[28px] border border-line bg-gradient-to-b from-white/[0.04] to-transparent p-6 sm:p-10">
            <div className="mb-8 flex flex-wrap items-end justify-between gap-3">
              <div>
                <p className="label mb-3">The curve</p>
                <h2 className="display" style={{ fontSize: "clamp(2rem, 3.6vw, 3.2rem)" }}>
                  How far your heart swung at each pace
                </h2>
              </div>
              <p className="max-w-xs text-[13px] leading-relaxed text-mute">Higher means your heart rate rose and fell more with the breath. The peak is your tide.</p>
            </div>
            <ResonanceChart stages={r.stages.map((s) => ({ pace: s.pace, swing: s.swing, valid: s.valid, sync: s.sync, meanHr: s.meanHr }))} estimate={est?.pace} truth={r.truth} />
          </div>
        </Reveal>
      </section>

      {/* ribbon */}
      <section className="mx-auto max-w-[1320px] px-5 py-8 sm:px-8">
        <Reveal>
          <div className="rounded-[28px] border border-line p-6 sm:p-10">
            <p className="label mb-3">The session</p>
            <h2 className="display mb-8" style={{ fontSize: "clamp(2rem, 3.6vw, 3.2rem)" }}>
              Heart rate against the tide
            </h2>
            <Ribbon r={r} />
          </div>
        </Reveal>
      </section>

      {/* table */}
      <section className="mx-auto max-w-[1320px] px-5 py-8 sm:px-8">
        <Reveal>
          <div className="overflow-x-auto rounded-[28px] border border-line">
            <table className="w-full min-w-[640px] text-left text-[14px]">
              <thead>
                <tr className="label border-b border-line">
                  <th className="px-6 py-5 font-normal">Pace</th>
                  <th className="px-6 py-5 font-normal">Swing</th>
                  <th className="px-6 py-5 font-normal">In step</th>
                  <th className="px-6 py-5 font-normal">Mean rate</th>
                  <th className="px-6 py-5 font-normal">Beat variability</th>
                  <th className="px-6 py-5 font-normal">Signal</th>
                </tr>
              </thead>
              <tbody className="num">
                {r.stages.map((s) => {
                  const hit = best && s.pace === best.pace && est;
                  return (
                    <tr key={s.pace} className={`border-b border-line last:border-0 ${hit ? "bg-coral/[0.07]" : ""}`}>
                      <td className="px-6 py-4">
                        {s.pace.toFixed(1)} <span className="text-mute">/ min</span>
                      </td>
                      <td className="px-6 py-4">{s.valid ? `${s.swing.toFixed(1)} bpm` : "—"}</td>
                      <td className="px-6 py-4">{s.valid ? `${Math.round(s.sync * 100)}%` : "—"}</td>
                      <td className="px-6 py-4">{Number.isFinite(s.meanHr) && s.valid ? `${Math.round(s.meanHr)} bpm` : "—"}</td>
                      <td className="px-6 py-4">{Number.isFinite(s.rmssd) ? `${Math.round(s.rmssd)} ms` : "—"}</td>
                      <td className={`px-6 py-4 ${s.valid ? "text-tide" : "text-coral"}`}>{s.valid ? `Usable · ${Math.round(s.coverage * 100)}%` : "Too noisy"}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Reveal>
        <div className="mt-5 flex flex-wrap items-center justify-between gap-4 px-1">
          <button onClick={() => (removeReading(r.id), go("/result"))} className="text-[13px] text-foam/45 underline-offset-4 transition-colors hover:text-coral hover:underline">
            Delete this reading
          </button>
          <a href="#/method" className="text-[13px] text-foam/55 underline-offset-4 transition-colors hover:text-foam hover:underline">
            How this number was worked out
          </a>
        </div>
      </section>

      {/* history */}
      {past.length > 0 && (
        <section className="mx-auto max-w-[1320px] px-5 pb-20 pt-12 sm:px-8">
          <div className="mb-6 flex items-end justify-between">
            <h2 className="display" style={{ fontSize: "clamp(2rem, 3.6vw, 3.2rem)" }}>
              Earlier readings
            </h2>
            <button onClick={() => (clearReadings(), go("/result"))} className="text-[13px] text-foam/45 underline-offset-4 transition-colors hover:text-coral hover:underline">
              Clear all
            </button>
          </div>
          <ul className="divide-y divide-line border-y border-line">
            {past.map((p) => (
              <li key={p.id}>
                <a href={`#/result/${p.id}`} className="group flex items-center justify-between gap-4 py-5 transition-colors hover:bg-white/[0.02]">
                  <span className="num w-40 text-[13px] text-foam/70">{fmtDate(p.at)}</span>
                  <span className="hidden flex-1 text-[14px] text-mute sm:block">{sourceName(p.source)}</span>
                  <span className="label w-24">{p.estimate?.label ?? "No result"}</span>
                  <span className="display w-20 text-right text-[34px] transition-transform duration-500 ease-[var(--ease-out-expo)] group-hover:-translate-x-1">{p.estimate ? p.estimate.pace.toFixed(1) : "—"}</span>
                </a>
              </li>
            ))}
          </ul>
        </section>
      )}

      <div className="h-16" />
    </main>
  );
}
