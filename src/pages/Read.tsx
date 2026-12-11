import { AnimatePresence, motion } from "motion/react";
import { useCallback, useEffect, useMemo, useRef, useState, type MutableRefObject } from "react";
import Button from "../components/Button";
import { Mark } from "../components/Chrome";
import TideCanvas from "../components/TideCanvas";
import Trace from "../components/Trace";
import { FingerIcon, HandIcon, IconButton, OptionCard, PulseIcon, Segmented, SoundIcon, WaveIcon } from "../components/ui";
import type { Source } from "../lib/analysis";
import { Sound } from "../lib/audio";
import { CameraError, openCamera, type CameraHandle } from "../lib/camera";
import { clamp } from "../lib/dsp";
import { Engine, type Snapshot } from "../lib/engine";
import { haptic, mmss } from "../lib/format";
import { guideAt, inhaleExhale, levelAt, makePracticePlan, makeReadingPlan, MODE_STAGE_SECONDS, PACES, PREP_SECONDS, type Mode } from "../lib/plan";
import { go } from "../lib/route";
import { getPrefs, getReading, saveReading, setPrefs } from "../lib/store";
import { makeDrive } from "../lib/waves";

type Step = "choose" | "prepare" | "run" | "finishing";

const readingMinutes = (m: Mode) => Math.round((PREP_SECONDS + PACES.length * MODE_STAGE_SECONDS[m]) / 60);

/* ------------------------------------------------------------- waveform */

function Waveform({ engine }: { engine: MutableRefObject<Engine | null> }) {
  const ref = useRef<HTMLCanvasElement>(null);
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
    let raf = 0;
    const span = 6;
    const loop = () => {
      raf = requestAnimationFrame(loop);
      ctx.clearRect(0, 0, w, h);
      const e = engine.current;
      ctx.strokeStyle = "rgba(232,242,238,0.12)";
      ctx.setLineDash([2, 6]);
      ctx.beginPath();
      ctx.moveTo(0, h / 2);
      ctx.lineTo(w, h / 2);
      ctx.stroke();
      ctx.setLineDash([]);
      if (!e) return;
      const tr = e.pipeline.trace;
      const t1 = e.clock;
      const win = tr.filter((p) => t1 - p.t <= span);
      if (win.length < 3) return;
      let m = 0.4;
      for (const p of win) m = Math.max(m, Math.abs(p.f));
      const X = (t: number) => w * (1 - (t1 - t) / span);
      const Y = (v: number) => h / 2 - (v / m) * h * 0.42;
      ctx.beginPath();
      win.forEach((p, i) => (i ? ctx.lineTo(X(p.t), Y(p.f)) : ctx.moveTo(X(p.t), Y(p.f))));
      ctx.strokeStyle = e.locked ? "#7fd0c8" : "rgba(127,208,200,0.5)";
      ctx.lineWidth = 1.8;
      ctx.lineJoin = "round";
      ctx.stroke();
      ctx.fillStyle = "#ff6f4d";
      for (let i = e.beats.length - 1; i >= 0 && i > e.beats.length - 14; i--) {
        const b = e.beats[i];
        if (t1 - b.t > span) break;
        let best = win[0];
        for (const p of win) if (Math.abs(p.t - b.t) < Math.abs(best.t - b.t)) best = p;
        ctx.beginPath();
        ctx.arc(X(b.t), Y(best.f), 3.2, 0, 6.283);
        ctx.fill();
      }
    };
    raf = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
    };
  }, [engine]);
  return <canvas ref={ref} className="block h-full w-full" aria-hidden="true" />;
}

/* ----------------------------------------------------------- small parts */

function Status({ label, value, tone }: { label: string; value: string; tone: "ok" | "wait" | "bad" }) {
  const dot = tone === "ok" ? "bg-tide" : tone === "bad" ? "bg-coral" : "bg-foam/30";
  return (
    <div className="flex items-center justify-between gap-6 border-b border-line py-3.5">
      <span className="label">{label}</span>
      <span className="flex items-center gap-2.5 text-[14px]">
        <motion.span
          key={tone}
          initial={{ scale: 2.2, opacity: 0.2 }}
          animate={{ scale: 1, opacity: 1 }}
          transition={{ type: "spring", stiffness: 300, damping: 14 }}
          className={`h-2 w-2 rounded-full ${dot}`}
        />
        <span className="num">{value}</span>
      </span>
    </div>
  );
}

function StageBar({ plan, st }: { plan: Engine["plan"]; st: number }) {
  return (
    <div className="flex w-full max-w-[560px] items-center gap-1.5" role="progressbar" aria-valuemin={0} aria-valuemax={plan.total} aria-valuenow={Math.round(st)}>
      {plan.segments.map((s, i) => {
        const len = s.end - s.start;
        const fill = clamp((st - s.start) / len, 0, 1);
        return (
          <div key={i} className="h-[3px] overflow-hidden rounded-full bg-white/15" style={{ flexGrow: s.kind === "prep" ? 0.45 : 1, flexBasis: 0 }}>
            <div className="h-full origin-left rounded-full bg-bone" style={{ transform: `scaleX(${fill})`, transition: "transform 0.2s linear" }} />
          </div>
        );
      })}
    </div>
  );
}

const camMessages: Record<string, { title: string; body: string }> = {
  denied: { title: "Camera permission was declined", body: "Allow camera access in your browser settings, then try again. Nothing is recorded or sent anywhere." },
  missing: { title: "No camera found", body: "This device has no camera Tideline can use. The sample heart runs the same reading without one." },
  busy: { title: "The camera is busy", body: "Another app is using it. Close it and try again." },
  insecure: { title: "Camera needs a secure page", body: "Browsers only allow camera access over https. Open this page from a secure address, or use the sample heart." },
  unsupported: { title: "This browser cannot reach a camera", body: "Try a recent version of Chrome, Safari or Firefox on a phone." },
  other: { title: "The camera would not start", body: "Close other apps that use the camera and try again." },
};

/* ------------------------------------------------------------------ page */

export default function Read({ practice, query }: { practice: boolean; query: URLSearchParams }) {
  const lastPace = useMemo(() => getReading()?.estimate?.pace, []);
  const [step, setStep] = useState<Step>("choose");
  const [source, setSource] = useState<Source>(() => (practice ? "none" : "camera"));
  const [mode, setMode] = useState<Mode>("quick");
  const [speed, setSpeed] = useState(1);
  const [pace, setPace] = useState(() => clamp(Number(query.get("pace")) || lastPace || 6, 4, 8));
  const [camErr, setCamErr] = useState<CameraError | null>(null);
  const [camBusy, setCamBusy] = useState(false);
  const [torch, setTorch] = useState<boolean | null>(null);
  const [snap, setSnap] = useState<Snapshot | null>(null);
  const [prefs, setPrefsState] = useState(getPrefs);
  const [toast, setToast] = useState<{ key: number; text: string } | null>(null);
  const [confirm, setConfirm] = useState(false);
  const [waited, setWaited] = useState(0);

  const engine = useRef<Engine | null>(null);
  const cam = useRef<CameraHandle | null>(null);
  const drive = useRef(makeDrive({ level: 0.02, wind: 0.5 }));
  const sound = useMemo(() => new Sound(), []);
  const stepRef = useRef(step);
  stepRef.current = step;
  const prefsRef = useRef(prefs);
  prefsRef.current = prefs;
  const timers = useRef<number[]>([]);
  const wake = useRef<{ release(): Promise<void> } | null>(null);
  const toastKey = useRef(0);

  const later = (fn: () => void, ms: number) => {
    timers.current.push(window.setTimeout(fn, ms));
  };

  /* ---- teardown ---- */
  const dispose = useCallback(() => {
    cam.current?.stop();
    cam.current = null;
    engine.current?.dispose();
    engine.current = null;
    sound.silence();
    wake.current?.release().catch(() => {});
    wake.current = null;
  }, [sound]);

  useEffect(
    () => () => {
      dispose();
      sound.dispose();
      timers.current.forEach(clearTimeout);
    },
    [dispose, sound],
  );

  /* ---- animation + engine driver ---- */
  useEffect(() => {
    let raf = 0;
    let last = performance.now();
    let idle = 0;
    const loop = (now: number) => {
      raf = requestAnimationFrame(loop);
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      idle += (5.5 / 60) * dt;
      const d = drive.current;
      const e = engine.current;
      if (e) e.tick(now);
      if (e && stepRef.current === "run") {
        const g = guideAt(e.plan, e.st);
        const tall = window.innerHeight / window.innerWidth > 1.25;
        d.level = tall ? 0.17 + 0.4 * g.level : 0.15 + 0.36 * g.level;
        d.buoy = e.source !== "none";
        const target = e.liveSync !== null ? clamp((e.liveSync - 0.12) / 0.5, 0, 1) : 0.15;
        d.sync += (target - d.sync) * Math.min(1, dt * 1.2);
        d.wind = 0.35;
        sound.pad(g.level, !e.paused && e.speed === 1 && prefsRef.current.sound);
      } else {
        d.level = 0.17 + 0.05 * levelAt(idle - Math.floor(idle));
        d.buoy = false;
        d.sync += (0.3 - d.sync) * Math.min(1, dt);
        d.wind = 0.55;
        sound.pad(0, false);
      }
    };
    raf = requestAnimationFrame(loop);
    const poll = window.setInterval(() => {
      if (engine.current) setSnap(engine.current.snapshot());
    }, 125);
    return () => {
      cancelAnimationFrame(raf);
      clearInterval(poll);
    };
  }, [sound]);

  /* ---- build an engine and wire it up ---- */
  const build = useCallback(
    (src: Source, spd: number) => {
      const e = new Engine({
        source: src,
        plan: practice ? makePracticePlan(pace) : makeReadingPlan(mode),
        mode,
        speed: src === "sim" ? spd : 1,
        practice,
      });
      e.onBeat = () => {
        if (e.state !== "running") return;
        drive.current.beat++;
        if (e.speed === 1) {
          sound.beat();
          if (prefsRef.current.haptics) haptic(9);
        }
      };
      e.onSegment = (seg, first) => {
        toastKey.current++;
        const text =
          seg.kind === "stage"
            ? `Stage ${seg.index + 1} of ${PACES.length}  ·  ${seg.pace.toFixed(1)} a minute`
            : seg.kind === "prep"
              ? "Settle in and breathe with the tide"
              : `${seg.pace.toFixed(1)} breaths a minute`;
        setToast({ key: toastKey.current, text });
        later(() => setToast((t) => (t && t.key === toastKey.current ? null : t)), 3600);
        if (!first && e.speed === 1) {
          sound.bell(1 + seg.index * 0.06);
          if (prefsRef.current.haptics) haptic([16, 60, 16]);
        }
      };
      e.onPauseChange = (p) => {
        if (p) sound.silence();
      };
      e.onDone = (result) => {
        sound.bell(0.75, 1.5);
        if (prefsRef.current.haptics) haptic([30, 90, 30, 90, 70]);
        wake.current?.release().catch(() => {});
        wake.current = null;
        if (result) {
          saveReading(result);
          setStep("finishing");
          later(() => go(`/result/${result.id}`), 2200);
        } else {
          go("/result");
        }
      };
      return e;
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [practice, pace, mode, sound],
  );

  const proceed = useCallback(
    async (src: Source = source, spd: number = speed) => {
      dispose();
      setCamErr(null);
      setTorch(null);
      setSnap(null);
      setWaited(0);
      setSource(src);
      const e = build(src, spd);
      engine.current = e;
      if (src === "none") {
        void sound.unlock();
        e.start();
        setStep("run");
        requestWake();
        return;
      }
      setStep("prepare");
      if (src === "camera") {
        setCamBusy(true);
        try {
          const h = await openCamera((t, r, g, b) => engine.current?.frame(t, r, g, b));
          if (engine.current !== e) {
            h.stop();
            return;
          }
          cam.current = h;
          setTorch(h.torch);
        } catch (err) {
          if (engine.current === e) setCamErr(err instanceof CameraError ? err : new CameraError("other", "camera"));
        } finally {
          setCamBusy(false);
        }
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [source, speed, build, dispose, sound],
  );

  // Straight in with a sample heart when asked to
  useEffect(() => {
    if (!practice && query.get("sample")) void proceed("sim");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const requestWake = () => {
    const nav = navigator as Navigator & { wakeLock?: { request(t: "screen"): Promise<{ release(): Promise<void> }> } };
    nav.wakeLock?.request("screen").then((l) => (wake.current = l)).catch(() => {});
  };

  const begin = () => {
    const e = engine.current;
    if (!e) return;
    void sound.unlock();
    e.start();
    setStep("run");
    requestWake();
  };

  const backToChoose = () => {
    dispose();
    setSnap(null);
    setStep("choose");
  };

  const leave = () => {
    dispose();
    if (practice && getReading()) go("/result");
    else go("/");
  };

  /* ---- keys ---- */
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (stepRef.current === "run") setConfirm((c) => !c);
      else if (stepRef.current === "prepare") backToChoose();
      else if (stepRef.current === "choose") go("/");
    };
    window.addEventListener("keydown", on);
    return () => window.removeEventListener("keydown", on);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // How long we have been waiting for a pulse, to offer help
  useEffect(() => {
    if (step !== "prepare") return;
    const id = setInterval(() => setWaited((w) => (engine.current?.locked ? 0 : w + 1)), 1000);
    return () => clearInterval(id);
  }, [step]);

  const toggleSound = () => {
    const next = !prefs.sound;
    setPrefs({ sound: next });
    setPrefsState(getPrefs());
    sound.enabled = next;
    if (next) void sound.unlock();
  };
  const toggleHaptics = () => {
    setPrefs({ haptics: !prefs.haptics });
    setPrefsState(getPrefs());
  };
  sound.enabled = prefs.sound;

  const g = snap?.guide;
  const io = inhaleExhale(practice ? pace : 6);
  const showScrim = step === "choose" || step === "prepare";

  return (
    <div className="fixed inset-0 overflow-hidden bg-ink text-foam">
      <div className="absolute inset-0">
        <TideCanvas
          drive={drive}
          onSplash={(s) => {
            if (stepRef.current === "run" && prefsRef.current.sound) sound.plink(s);
            if (prefsRef.current.haptics) haptic(6);
          }}
        />
      </div>

      <motion.div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 z-[5] bg-gradient-to-b from-ink/80 via-ink/55 to-ink/10 sm:bg-gradient-to-r sm:from-ink/85 sm:via-ink/55 sm:to-transparent"
        animate={{ opacity: showScrim ? 1 : 0 }}
        transition={{ duration: 0.9 }}
      />

      {/* ------------------------------------------------- setup + prepare */}
      <AnimatePresence mode="wait">
        {(step === "choose" || step === "prepare") && (
          <motion.div
            key={step}
            className="absolute inset-0 z-10 overflow-y-auto"
            initial={{ opacity: 0, y: 24, filter: "blur(10px)" }}
            animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
            exit={{ opacity: 0, y: -16, filter: "blur(8px)" }}
            transition={{ duration: 0.6, ease: [0.16, 1, 0.3, 1] }}
          >
            <div className="mx-auto flex min-h-full w-full max-w-[1320px] flex-col px-5 pb-10 pt-5 sm:px-8">
              <div className="flex items-center justify-between">
                <a href="#/" className="flex items-center gap-2.5" aria-label="Tideline, home" onClick={dispose}>
                  <Mark />
                  <span className="display text-[26px] leading-none">Tideline</span>
                </a>
                <a href="#/" onClick={dispose} className="label transition-colors hover:text-foam">
                  Close
                </a>
              </div>

              <div className="flex flex-1 items-center py-10">
                {step === "choose" ? (
                  <div className="w-full max-w-[600px]">
                    <p className="label mb-5">{practice ? "Practice" : "New reading"}</p>
                    <h1 className="display text-balance" style={{ fontSize: "clamp(2.5rem, 5.4vw, 4.8rem)" }}>
                      {practice ? "Breathe with the tide." : "How should we find your pulse?"}
                    </h1>

                    {practice && (
                      <div className="mt-9 max-w-md">
                        <div className="mb-1 flex items-baseline justify-between">
                          <span className="num text-[32px]">{pace.toFixed(1)}</span>
                          <span className="num text-[12px] text-foam/55">
                            in {io.inhale.toFixed(1)} s · out {io.exhale.toFixed(1)} s
                          </span>
                        </div>
                        <input type="range" className="pace" min={4} max={8} step={0.1} value={pace} onChange={(e) => setPace(Number(e.target.value))} aria-label="Breaths per minute" />
                        <p className="num mt-1 flex justify-between text-[11px] text-foam/50">
                          <span>4.0</span>
                          <span>{lastPace ? `your last reading: ${lastPace.toFixed(1)}` : "breaths a minute"}</span>
                          <span>8.0</span>
                        </p>
                      </div>
                    )}

                    <div className="mt-9 grid gap-3" role="radiogroup" aria-label="Pulse source">
                      {practice && (
                        <OptionCard selected={source === "none"} onClick={() => setSource("none")} icon={<WaveIcon />} title="Just the guide" body="The tide and your breath. No sensor, no measurement." />
                      )}
                      <OptionCard
                        selected={source === "camera"}
                        onClick={() => setSource("camera")}
                        icon={<FingerIcon />}
                        title="Fingertip"
                        body={practice ? "Watch your heart follow the tide while you breathe." : "Your phone's rear camera and flash read your pulse. This is the real thing."}
                      />
                      <OptionCard
                        selected={source === "sim"}
                        onClick={() => setSource("sim")}
                        icon={<PulseIcon />}
                        title="Sample heart"
                        body="A simulated pulse, so you can see the whole reading without a sensor."
                      />
                    </div>

                    {!practice && (
                      <div className="mt-6 flex flex-wrap items-center gap-4">
                        <Segmented
                          label="Reading length"
                          value={mode}
                          onChange={setMode}
                          options={[
                            { value: "quick", label: "Quick", hint: `${readingMinutes("quick")} min` },
                            { value: "standard", label: "Standard", hint: `${readingMinutes("standard")} min` },
                          ]}
                        />
                        <p className="max-w-[16rem] text-[12.5px] leading-snug text-foam/50">Standard holds each pace longer and settles closer on your number.</p>
                      </div>
                    )}

                    <div className="mt-10 flex items-center gap-3">
                      <Button size="lg" onClick={() => void proceed()}>
                        {practice && source === "none" ? "Start breathing" : "Continue"}
                      </Button>
                      <Button size="lg" variant="ghost" href="#/">
                        Cancel
                      </Button>
                    </div>
                  </div>
                ) : (
                  <div className="grid w-full items-center gap-12 lg:grid-cols-[1fr_minmax(0,460px)]">
                    <div className="max-w-[600px]">
                      {camErr ? (
                        <>
                          <p className="label mb-5 !text-coral">Camera</p>
                          <h1 className="display text-balance" style={{ fontSize: "clamp(2.3rem, 4.8vw, 4.2rem)" }}>
                            {camMessages[camErr.kind]?.title ?? camMessages.other.title}
                          </h1>
                          <p className="mt-6 max-w-md text-[16px] leading-relaxed text-foam/70">{camMessages[camErr.kind]?.body ?? camMessages.other.body}</p>
                          <div className="mt-9 flex flex-wrap gap-3">
                            <Button onClick={() => void proceed("sim")}>Use a sample heart</Button>
                            <Button variant="ghost" onClick={() => void proceed("camera")}>
                              Try again
                            </Button>
                            <Button variant="ghost" onClick={backToChoose}>
                              Back
                            </Button>
                          </div>
                        </>
                      ) : (
                        <>
                          <p className="label mb-5">{source === "camera" ? "Step 2 of 2 · Find the pulse" : "Sample heart"}</p>
                          <h1 className="display text-balance" style={{ fontSize: "clamp(2.4rem, 5vw, 4.6rem)" }}>
                            {source === "camera" ? (
                              <>
                                Cover the lens and flash with <em className="text-bone">a fingertip.</em>
                              </>
                            ) : (
                              <>
                                A sample heart <em className="text-bone">is warming up.</em>
                              </>
                            )}
                          </h1>
                          <p className="mt-6 max-w-md text-[16px] leading-relaxed text-foam/70">
                            {source === "camera"
                              ? "Rest it lightly, not pressed hard. Support your arm on a table and keep still. Most phones have the camera and flash side by side on the back."
                              : "It breathes and beats like a person, with a pace of its own hidden inside. Tideline has to find it the same way it would for you."}
                          </p>

                          {source === "sim" && (
                            <div className="mt-7 flex flex-wrap items-center gap-4">
                              <Segmented
                                label="Playback speed"
                                value={speed}
                                onChange={(v) => {
                                  setSpeed(v);
                                  void proceed("sim", v);
                                }}
                                options={[
                                  { value: 1, label: "Real time", hint: `${readingMinutes(mode)} min` },
                                  { value: 4, label: "Fast forward", hint: `${(readingMinutes(mode) / 4).toFixed(0)} min` },
                                ]}
                              />
                              <p className="max-w-[15rem] text-[12.5px] leading-snug text-foam/50">Fast forward runs the clock four times quicker, breathing guide included.</p>
                            </div>
                          )}

                          <div className="mt-9 flex flex-wrap items-center gap-3">
                            <Button size="lg" variant="coral" disabled={!snap?.locked} onClick={begin}>
                              {snap?.locked ? "Start the reading" : "Waiting for a pulse"}
                            </Button>
                            <Button size="lg" variant="ghost" onClick={backToChoose}>
                              Back
                            </Button>
                          </div>
                          {source === "camera" && !camBusy && waited > 12 && !snap?.locked && (
                            <motion.p initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="mt-6 max-w-md text-[13.5px] leading-relaxed text-foam/60">
                              {!snap?.covered
                                ? "No finger detected yet. Cover both the lens and the flash fully."
                                : snap?.saturated
                                  ? "The image is washed out. Press a little more lightly, or move into slightly dimmer light."
                                  : "Finger found, pulse not yet. Relax your hand, rest your arm, and try not to squeeze."}{" "}
                              On a laptop, a phone works much better than the webcam.
                            </motion.p>
                          )}
                        </>
                      )}
                    </div>

                    {!camErr && (
                      <div className="rounded-3xl border border-line bg-ink/55 p-6 backdrop-blur-xl">
                        <div className="h-28">
                          <Waveform engine={engine} />
                        </div>
                        <div className="mt-3">
                          {source === "camera" && (
                            <Status
                              label="Camera"
                              value={camBusy ? "Opening" : torch ? "Flash on" : torch === false ? "No flash" : "Idle"}
                              tone={camBusy ? "wait" : torch ? "ok" : "wait"}
                            />
                          )}
                          {source === "camera" && <Status label="Contact" value={snap?.covered ? (snap.saturated ? "Too bright" : "Found") : "Searching"} tone={snap?.covered ? (snap.saturated ? "bad" : "ok") : "wait"} />}
                          <Status
                            label="Pulse"
                            value={snap?.locked ? `Locked · ${snap.hr ? Math.round(snap.hr) : "--"} bpm` : "Searching"}
                            tone={snap?.locked ? "ok" : "wait"}
                          />
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* --------------------------------------------------------- the run */}
      {step === "run" && snap && g && (
        <div className="absolute inset-0 z-10 flex flex-col">
          <div className="flex items-start justify-between gap-4 px-5 pt-5 sm:px-8">
            <button onClick={() => setConfirm(true)} className="label rounded-full border border-line bg-black/20 px-4 py-2.5 backdrop-blur-md transition-colors hover:border-white/40 hover:text-foam">
              End
            </button>
            <div className="flex flex-1 justify-center pt-3.5">
              {practice ? (
                <p className="num text-[13px] text-foam/60">{mmss(snap.st)}</p>
              ) : (
                <StageBar plan={engine.current!.plan} st={snap.st} />
              )}
            </div>
            <div className="flex gap-2">
              <IconButton label={prefs.sound ? "Mute sound" : "Turn sound on"} on={prefs.sound} onClick={toggleSound}>
                <SoundIcon off={!prefs.sound} />
              </IconButton>
              <IconButton label={prefs.haptics ? "Turn vibration off" : "Turn vibration on"} on={prefs.haptics} onClick={toggleHaptics}>
                <HandIcon off={!prefs.haptics} />
              </IconButton>
            </div>
          </div>

          <div className="mx-auto mt-[3vh] flex w-full max-w-[1100px] flex-col items-center px-5 text-center sm:px-8">
            <p className="label !text-foam/60" aria-live="polite">
              {practice
                ? `Practice · ${g.pace.toFixed(1)} breaths a minute`
                : g.seg.kind === "prep"
                  ? "Settling in"
                  : `Stage ${g.seg.index + 1} of ${PACES.length} · ${g.pace.toFixed(1)} breaths a minute`}
            </p>
            <div className="relative mt-3 h-[clamp(4rem,11vh,7rem)] w-full">
              <AnimatePresence mode="popLayout">
                <motion.p
                  key={g.inhale ? "in" : "out"}
                  className="display absolute inset-0 flex items-center justify-center"
                  style={{ fontSize: "clamp(3.4rem, 9.5vh, 6.8rem)" }}
                  initial={{ opacity: 0, y: g.inhale ? 28 : -28, filter: "blur(12px)" }}
                  animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
                  exit={{ opacity: 0, y: g.inhale ? -28 : 28, filter: "blur(12px)" }}
                  transition={{ duration: 0.7, ease: [0.16, 1, 0.3, 1] }}
                >
                  {g.inhale ? "Breathe in" : "Breathe out"}
                </motion.p>
              </AnimatePresence>
            </div>
            <p className="num mt-1 h-5 text-[13px] text-foam/55">{Math.max(1, Math.ceil(g.toTurn))}</p>

            {source !== "none" && (
              <div className="mt-[2.2vh] h-[clamp(76px,12vh,118px)] w-full max-w-[1000px]">
                <Trace engine={engine} />
              </div>
            )}
          </div>

          <div className="flex-1" />

          <div className="relative grid grid-cols-3 items-end gap-3 px-5 pb-6 sm:px-10 sm:pb-9">
            <div>
              <p className="label !text-foam/60">Heart rate</p>
              <p className="num mt-1 text-[clamp(1.6rem,4vw,2.6rem)] leading-none">
                {snap.hr ? Math.round(snap.hr) : "--"}
                <span className="ml-1.5 text-[12px] text-foam/55">bpm</span>
              </p>
            </div>
            <div className="text-center">
              {source === "none" ? (
                <>
                  <p className="label !text-foam/60">Pace</p>
                  <p className="num mt-1 text-[clamp(1.6rem,4vw,2.6rem)] leading-none">{g.pace.toFixed(1)}</p>
                </>
              ) : practice ? (
                <>
                  <p className="label !text-foam/60">In step</p>
                  <p className="num mt-1 text-[clamp(1.6rem,4vw,2.6rem)] leading-none">{snap.sync !== null ? `${Math.round(snap.sync * 100)}%` : "..."}</p>
                </>
              ) : (
                <>
                  <p className="label !text-foam/60">Swing</p>
                  <p className="num mt-1 text-[clamp(1.6rem,4vw,2.6rem)] leading-none">
                    {snap.swing !== null ? snap.swing.toFixed(0) : "..."}
                    <span className="ml-1.5 text-[12px] text-foam/55">bpm</span>
                  </p>
                </>
              )}
            </div>
            <div className="text-right">
              <p className="label !text-foam/60">{practice ? "Elapsed" : "Remaining"}</p>
              <p className="num mt-1 text-[clamp(1.6rem,4vw,2.6rem)] leading-none">{practice ? mmss(snap.st) : mmss((snap.total - snap.st) / snap.speed)}</p>
            </div>
          </div>

          {snap.speed > 1 && (
            <p className="label num absolute left-1/2 top-[54px] -translate-x-1/2 rounded-full border border-line bg-black/30 px-3 py-1 backdrop-blur">{snap.speed}× fast forward</p>
          )}

          <AnimatePresence>
            {toast && (
              <motion.div
                key={toast.key}
                initial={{ opacity: 0, y: -14, scale: 0.96 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: -10 }}
                transition={{ type: "spring", stiffness: 220, damping: 20 }}
                className="num pointer-events-none absolute left-1/2 top-[42%] -translate-x-1/2 whitespace-pre rounded-full border border-white/20 bg-black/40 px-5 py-2.5 text-[12.5px] backdrop-blur-xl"
              >
                {toast.text}
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      )}

      {/* --------------------------------------------------- overlays */}
      <AnimatePresence>
        {step === "run" && snap?.paused && (
          <motion.div key="paused" className="absolute inset-0 z-20 grid place-items-center bg-ink/70 px-6 backdrop-blur-md" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
            <div className="max-w-sm text-center">
              <p className="label mb-4 !text-coral">Clock held</p>
              <p className="display text-[44px]">Lost the pulse.</p>
              <p className="mt-4 text-[15px] leading-relaxed text-foam/70">Cover the lens and flash with your fingertip again. The reading picks up where it stopped.</p>
            </div>
          </motion.div>
        )}
        {confirm && (
          <motion.div key="confirm" className="absolute inset-0 z-30 grid place-items-center bg-ink/75 px-6 backdrop-blur-md" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
            <motion.div initial={{ scale: 0.94, y: 12 }} animate={{ scale: 1, y: 0 }} transition={{ type: "spring", stiffness: 260, damping: 22 }} className="w-full max-w-md rounded-3xl border border-line bg-deep p-8">
              <p className="display text-[38px]">{practice ? "Finish here?" : "Stop this reading?"}</p>
              <p className="mt-3 text-[15px] leading-relaxed text-foam/65">
                {practice ? "Your session ends. Nothing is saved." : "A partial reading cannot give you a number. You would need to start again."}
              </p>
              <div className="mt-8 flex gap-3">
                <Button onClick={() => setConfirm(false)}>Keep going</Button>
                <Button variant="ghost" onClick={leave}>
                  {practice ? "Finish" : "Stop"}
                </Button>
              </div>
            </motion.div>
          </motion.div>
        )}
        {step === "finishing" && (
          <motion.div key="finishing" className="absolute inset-0 z-30 grid place-items-center bg-ink/80 px-6 backdrop-blur-lg" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.9 }}>
            <div className="text-center">
              <p className="label mb-5">Reading complete</p>
              <p className="display text-[clamp(2.6rem,6vw,5rem)]">
                Finding your <em className="text-bone">tide.</em>
              </p>
              <div className="mx-auto mt-8 h-px w-48 overflow-hidden bg-white/10">
                <motion.div className="h-full w-1/3 bg-coral" animate={{ x: ["-100%", "320%"] }} transition={{ duration: 1.3, repeat: Infinity, ease: "easeInOut" }} />
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
