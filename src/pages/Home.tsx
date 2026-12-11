import { motion, useScroll, useTransform, type MotionValue } from "motion/react";
import { useEffect, useRef, useState } from "react";
import Button from "../components/Button";
import ResonanceChart from "../components/ResonanceChart";
import Reveal from "../components/Reveal";
import TideCanvas from "../components/TideCanvas";
import { clamp } from "../lib/dsp";
import { inhaleExhale, levelAt } from "../lib/plan";
import { makeDrive } from "../lib/waves";

/* ------------------------------------------------------------------- hero */

const HEADLINE: { w: string; em?: boolean }[][] = [
  [{ w: "Find" }, { w: "the" }, { w: "pace" }],
  [{ w: "your" }, { w: "heart" }],
  [{ w: "rides", em: true }, { w: "best.", em: true }],
];

function Hero() {
  const drive = useRef(makeDrive({ level: 0.02, wind: 0.75 }));
  const [inhale, setInhale] = useState(true);
  const { scrollY } = useScroll();
  const lift = useTransform(scrollY, [0, 700], [0, -110]);
  const fade = useTransform(scrollY, [0, 520], [1, 0]);

  useEffect(() => {
    let raf = 0;
    let phase = 0;
    let last = performance.now();
    let was = true;
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      phase += (5.5 / 60) * dt;
      const p = phase - Math.floor(phase);
      const prog = clamp(window.scrollY / Math.max(1, window.innerHeight), 0, 1);
      drive.current.level = 0.26 + 0.06 * levelAt(p) - prog * 0.24;
      drive.current.sync = 0.35 + 0.35 * levelAt(p);
      const now_in = p < 0.4;
      if (now_in !== was) {
        was = now_in;
        setInhale(now_in);
      }
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, []);

  let idx = 0;
  return (
    <section className="grain relative h-[100svh] min-h-[620px] overflow-hidden">
      <div className="absolute inset-0">
        <TideCanvas drive={drive} />
      </div>

      <motion.div style={{ y: lift, opacity: fade }} className="relative z-10 mx-auto flex h-full max-w-[1320px] flex-col px-5 pt-[15vh] sm:px-8">
        <h1 className="display text-balance" style={{ fontSize: "clamp(3.1rem, min(8.6vw, 15.5vh), 9.4rem)" }}>
          {HEADLINE.map((line, li) => (
            <span key={li} className="block">
              {line.map((word) => {
                const i = idx++;
                return (
                  <span key={word.w} className="mr-[0.22em] inline-block overflow-hidden pb-[0.14em] align-bottom">
                    <motion.span
                      className={`inline-block ${word.em ? "italic text-bone" : ""}`}
                      initial={{ y: "112%", rotate: 4 }}
                      animate={{ y: 0, rotate: 0 }}
                      transition={{ type: "spring", stiffness: 70, damping: 16, mass: 1.1, delay: 0.35 + i * 0.075 }}
                    >
                      {word.w}
                    </motion.span>
                  </span>
                );
              })}
            </span>
          ))}
        </h1>

        <motion.div
          initial={{ opacity: 0, y: 18 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 1, delay: 1.15, ease: [0.16, 1, 0.3, 1] }}
          className="mt-[3.2vh] flex max-w-[640px] flex-col gap-7"
        >
          <p className="max-w-[30rem] text-[17px] leading-relaxed text-foam/75 sm:text-lg">
            Rest a fingertip on your phone&rsquo;s camera and breathe with the tide for four minutes. You get one number that belongs to you.
          </p>
          <div className="flex flex-wrap items-center gap-3">
            <Button href="#/read" size="lg">
              Begin a reading
            </Button>
            <Button href="#/read?sample=1" size="lg" variant="ghost">
              Try a sample heart
            </Button>
          </div>
        </motion.div>
      </motion.div>

      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ delay: 1.8, duration: 1.2 }}
        className="pointer-events-none absolute inset-x-0 bottom-6 z-10 mx-auto flex max-w-[1320px] items-end justify-between px-5 sm:px-8"
      >
        <p className="label whitespace-nowrap !text-foam/55">Drag through the water</p>
        <p className="label num whitespace-nowrap !text-foam/55">
          <span className="inline-block w-[2.6ch] text-coral">{inhale ? "in" : "out"}</span>
          <span className="ml-3">5.5 / min</span>
        </p>
      </motion.div>
    </section>
  );
}

/* -------------------------------------------------------------- statement */

type Emphasis = "em" | "coral" | undefined;
const STATEMENT: { w: string; style?: Emphasis }[] = [
  ..."Slow breathing is the oldest advice there is. What nobody could tell you, outside a lab, is which slow pace is actually yours."
    .split(" ")
    .map((w): { w: string; style?: Emphasis } => ({ w, style: w === "actually" || w === "yours." ? "em" : undefined })),
  ..."Now a phone can.".split(" ").map((w): { w: string; style?: Emphasis } => ({ w, style: "coral" })),
];

function Word({ w, style, p, start, end }: { w: string; style?: "em" | "coral"; p: MotionValue<number>; start: number; end: number }) {
  const opacity = useTransform(p, [start, end], [0.12, 1]);
  const y = useTransform(p, [start, end], [10, 0]);
  return (
    <motion.span
      style={{ opacity, y }}
      className={`mr-[0.26em] inline-block ${style === "em" ? "italic text-bone" : ""} ${style === "coral" ? "italic text-coral" : ""}`}
    >
      {w}
    </motion.span>
  );
}

function Statement() {
  const ref = useRef<HTMLDivElement>(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start 0.1", "end 0.9"] });
  const n = STATEMENT.length;
  return (
    <section ref={ref} className="relative h-[210vh] bg-ink">
      <div className="sticky top-0 flex h-[100svh] items-center">
        <div className="mx-auto max-w-[1320px] px-5 sm:px-8">
          <p className="display max-w-[17ch] text-balance sm:max-w-[22ch]" style={{ fontSize: "clamp(2.4rem, 6.2vw, 6.4rem)", lineHeight: 1.02 }}>
            {STATEMENT.map((s, i) => {
              const start = (i / n) * 0.82;
              return <Word key={i} w={s.w} style={s.style} p={scrollYProgress} start={start} end={start + 0.1} />;
            })}
          </p>
        </div>
      </div>
    </section>
  );
}

/* ---------------------------------------------------------------- preview */

const SAMPLE = [
  { pace: 6.5, swing: 6.4, valid: true, sync: 0.41 },
  { pace: 6.0, swing: 11.6, valid: true, sync: 0.58 },
  { pace: 5.5, swing: 16.1, valid: true, sync: 0.74 },
  { pace: 5.0, swing: 12.3, valid: true, sync: 0.61 },
  { pace: 4.5, swing: 7.2, valid: true, sync: 0.44 },
];

function Preview() {
  const io = inhaleExhale(5.6);
  return (
    <section className="relative bg-ink py-24 sm:py-36">
      <div className="mx-auto grid max-w-[1320px] gap-14 px-5 sm:px-8 lg:grid-cols-[0.8fr_1.2fr] lg:gap-20">
        <div className="lg:pt-6">
          <Reveal>
            <p className="label mb-6">What you take away</p>
          </Reveal>
          <Reveal delay={0.08}>
            <h2 className="display text-balance" style={{ fontSize: "clamp(2.6rem, 5.2vw, 5rem)" }}>
              One number, and the curve behind it.
            </h2>
          </Reveal>
          <Reveal delay={0.16}>
            <p className="mt-8 max-w-md text-[16.5px] leading-relaxed text-foam/70">
              Your pace in breaths a minute, how sure the reading is, and a practice mode that breathes alongside you at that pace. Every reading stays on your device, so you can watch it move over the weeks.
            </p>
          </Reveal>
          <Reveal delay={0.24}>
            <div className="mt-10">
              <Button href="#/read" variant="ghost">
                Take a reading
              </Button>
            </div>
          </Reveal>
        </div>

        <Reveal delay={0.1}>
          <div className="relative overflow-hidden rounded-[28px] border border-line bg-gradient-to-b from-white/[0.05] to-white/[0.01] p-6 sm:p-10">
            <div className="flex items-start justify-between">
              <p className="label">Sample reading</p>
              <span className="label rounded-full border border-line px-3 py-1 !text-tide">Clear</span>
            </div>
            <div className="mt-7 flex flex-wrap items-end gap-x-6 gap-y-2">
              <span className="display leading-[0.8]" style={{ fontSize: "clamp(6rem, 12vw, 9.5rem)" }}>
                5.6
              </span>
              <div className="pb-2">
                <p className="text-[15px] text-foam/80">breaths a minute</p>
                <p className="num mt-1 text-[12px] text-mute">
                  in {io.inhale.toFixed(1)} s · out {io.exhale.toFixed(1)} s
                </p>
              </div>
            </div>
            <ResonanceChart className="mt-8" stages={SAMPLE} estimate={5.6} delay={0.2} />
            <p className="mt-4 text-[12.5px] text-mute">Move across the curve to read each pace.</p>
          </div>
        </Reveal>
      </div>
    </section>
  );
}

/* --------------------------------------------------------------- pace feel */

function PaceFeel() {
  const [pace, setPace] = useState(6);
  const paceRef = useRef(pace);
  paceRef.current = pace;
  const disc = useRef<HTMLDivElement>(null);
  const ring1 = useRef<HTMLDivElement>(null);
  const ring2 = useRef<HTMLDivElement>(null);
  const word = useRef<HTMLSpanElement>(null);
  const secs = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    let raf = 0;
    let phase = 0;
    let last = performance.now();
    let lastWord = "";
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      phase += (paceRef.current / 60) * dt;
      const p = phase - Math.floor(phase);
      const lv = levelAt(p);
      if (disc.current) disc.current.style.transform = `scale(${0.5 + 0.5 * lv})`;
      if (ring1.current) ring1.current.style.transform = `scale(${0.62 + 0.58 * lv})`;
      if (ring2.current) ring2.current.style.transform = `scale(${0.62 + 0.58 * levelAt((p + 0.93) % 1)})`;
      const inh = p < 0.4;
      const wd = inh ? "in" : "out";
      if (wd !== lastWord && word.current) {
        word.current.textContent = wd;
        lastWord = wd;
      }
      if (secs.current) {
        const cycle = 60 / paceRef.current;
        secs.current.textContent = ((inh ? 0.4 - p : 1 - p) * cycle).toFixed(1);
      }
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, []);

  const io = inhaleExhale(pace);
  return (
    <section className="relative overflow-hidden border-t border-line bg-deep py-24 sm:py-36">
      <div className="mx-auto grid max-w-[1320px] items-center gap-16 px-5 sm:px-8 lg:grid-cols-2">
        <div className="order-2 lg:order-1">
          <div className="relative mx-auto grid aspect-square w-full max-w-[460px] place-items-center">
            <div ref={ring2} className="absolute inset-[6%] rounded-full border border-tide/20 will-change-transform" />
            <div ref={ring1} className="absolute inset-[6%] rounded-full border border-tide/40 will-change-transform" />
            <div
              ref={disc}
              className="absolute inset-[16%] rounded-full will-change-transform"
              style={{ background: "radial-gradient(circle at 35% 30%, rgba(160,235,220,0.95), rgba(63,141,140,0.75) 55%, rgba(8,32,42,0.9))", boxShadow: "0 0 90px rgba(127,208,200,0.25)" }}
            />
            <div className="relative text-center text-ink">
              <span ref={word} className="display block text-[56px] leading-none">in</span>
              <span ref={secs} className="num mt-1 block text-[13px] opacity-70">0.0</span>
            </div>
          </div>
        </div>

        <div className="order-1 lg:order-2">
          <Reveal>
            <p className="label mb-6">Try a pace</p>
          </Reveal>
          <Reveal delay={0.08}>
            <h2 className="display text-balance" style={{ fontSize: "clamp(2.4rem, 4.8vw, 4.6rem)" }}>
              Slower than you think, <em className="text-bone">and not all the same.</em>
            </h2>
          </Reveal>
          <Reveal delay={0.16}>
            <p className="mt-7 max-w-md text-[16.5px] leading-relaxed text-foam/70">
              Drag the pace and breathe with the circle for a few rounds. Somewhere between four and seven breaths a minute, one of these will feel easier than the rest.
            </p>
          </Reveal>
          <Reveal delay={0.24}>
            <div className="mt-10 max-w-md">
              <div className="mb-2 flex items-baseline justify-between">
                <span className="num text-[28px]">{pace.toFixed(1)}</span>
                <span className="num text-[12px] text-mute">
                  in {io.inhale.toFixed(1)} s · out {io.exhale.toFixed(1)} s
                </span>
              </div>
              <input
                type="range"
                className="pace"
                min={4}
                max={8}
                step={0.1}
                value={pace}
                onChange={(e) => setPace(Number(e.target.value))}
                aria-label="Breaths per minute"
              />
              <div className="num mt-1 flex justify-between text-[11px] text-mute">
                <span>4.0</span>
                <span>breaths a minute</span>
                <span>8.0</span>
              </div>
            </div>
          </Reveal>
        </div>
      </div>
    </section>
  );
}

/* -------------------------------------------------------------------- end */

function Closing() {
  return (
    <section className="relative overflow-hidden bg-ink py-32 sm:py-44">
      <div
        className="pointer-events-none absolute inset-x-0 bottom-0 h-[70%]"
        style={{ background: "radial-gradient(60% 80% at 50% 100%, rgba(127,208,200,0.14), transparent 70%)" }}
      />
      <div className="relative mx-auto max-w-[1320px] px-5 text-center sm:px-8">
        <Reveal>
          <h2 className="display mx-auto text-balance" style={{ fontSize: "clamp(3rem, 8vw, 8rem)" }}>
            Four minutes. <em className="text-bone">One number.</em>
          </h2>
        </Reveal>
        <Reveal delay={0.12}>
          <p className="mx-auto mt-8 max-w-md text-[16.5px] leading-relaxed text-foam/70">
            Find somewhere quiet, sit back, and keep your phone within reach.
          </p>
        </Reveal>
        <Reveal delay={0.2}>
          <div className="mt-10 flex flex-wrap items-center justify-center gap-3">
            <Button href="#/read" size="lg">
              Begin a reading
            </Button>
            <Button href="#/practice" size="lg" variant="ghost">
              Just breathe
            </Button>
          </div>
        </Reveal>
      </div>
    </section>
  );
}

export default function Home() {
  return (
    <>
      <Hero />
      <Statement />
      <Preview />
      <PaceFeel />
      <Closing />
    </>
  );
}
