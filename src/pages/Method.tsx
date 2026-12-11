import { useEffect, useState, type ReactNode } from "react";
import Button from "../components/Button";
import Reveal from "../components/Reveal";
import SignalLab from "../components/SignalLab";
import { clearReadings, useReadings } from "../lib/store";

const SECTIONS = [
  { id: "signal", n: "01", title: "The pulse" },
  { id: "swing", n: "02", title: "The swing" },
  { id: "protocol", n: "03", title: "The protocol" },
  { id: "estimate", n: "04", title: "The estimate" },
  { id: "lab", n: "05", title: "Signal lab" },
  { id: "tests", n: "06", title: "Checked against" },
  { id: "limits", n: "07", title: "Accuracy and limits" },
  { id: "privacy", n: "08", title: "Privacy" },
  { id: "sources", n: "09", title: "Sources" },
];

function Block({ id, n, title, children }: { id: string; n: string; title: string; children: ReactNode }) {
  return (
    <section id={id} className="scroll-mt-28 border-t border-line py-14 first:border-0 sm:py-20">
      <Reveal>
        <p className="num mb-4 text-[12px] text-coral">{n}</p>
        <h2 className="display mb-8 text-balance" style={{ fontSize: "clamp(2.2rem, 4.2vw, 3.8rem)" }}>
          {title}
        </h2>
      </Reveal>
      <Reveal delay={0.06}>
        <div className="max-w-[44rem] space-y-5 text-[16.5px] leading-[1.75] text-foam/75 [&_strong]:font-medium [&_strong]:text-foam">{children}</div>
      </Reveal>
    </section>
  );
}

function Steps({ items }: { items: string[] }) {
  return (
    <ol className="!mt-7 space-y-0 border-y border-line">
      {items.map((t, i) => (
        <li key={i} className="flex gap-5 border-b border-line py-3.5 text-[15px] leading-relaxed last:border-0">
          <span className="num w-6 shrink-0 text-[12px] leading-[1.9] text-mute">{String(i + 1).padStart(2, "0")}</span>
          <span>{t}</span>
        </li>
      ))}
    </ol>
  );
}

export default function Method({ section }: { section?: string }) {
  const [active, setActive] = useState(SECTIONS[0].id);
  const readings = useReadings();

  useEffect(() => {
    if (!section) {
      window.scrollTo({ top: 0 });
      return;
    }
    const t = setTimeout(() => document.getElementById(section)?.scrollIntoView({ behavior: "smooth", block: "start" }), 120);
    return () => clearTimeout(t);
  }, [section]);

  useEffect(() => {
    const io = new IntersectionObserver(
      (entries) => {
        const vis = entries.filter((e) => e.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0];
        if (vis) setActive(vis.target.id);
      },
      { rootMargin: "-20% 0px -65% 0px" },
    );
    SECTIONS.forEach((s) => {
      const el = document.getElementById(s.id);
      if (el) io.observe(el);
    });
    return () => io.disconnect();
  }, []);

  return (
    <main className="relative">
      <div className="pointer-events-none absolute inset-x-0 top-0 h-[60svh]" style={{ background: "radial-gradient(60% 70% at 85% 0%, rgba(127,208,200,0.10), transparent 70%)" }} />
      <header className="relative mx-auto max-w-[1320px] px-5 pb-10 pt-36 sm:px-8 sm:pt-44">
        <p className="label mb-6">Method</p>
        <h1 className="display max-w-[16ch] text-balance" style={{ fontSize: "clamp(3.2rem, 8vw, 7.4rem)" }}>
          How a fingertip becomes <em className="text-bone">a number.</em>
        </h1>
        <p className="mt-8 max-w-[40rem] text-[18px] leading-relaxed text-foam/70">
          Everything Tideline does happens in your browser, from the first camera frame to the final figure. This page walks through each step, shows the signal chain running live, and is plain about where the method stops being reliable.
        </p>
      </header>

      <div className="relative mx-auto grid max-w-[1320px] gap-16 px-5 pb-28 sm:px-8 lg:grid-cols-[220px_1fr]">
        <nav className="sticky top-28 hidden h-fit lg:block" aria-label="Sections">
          <ul className="space-y-1 border-l border-line">
            {SECTIONS.map((s) => (
              <li key={s.id}>
                <a
                  href={`#/method/${s.id}`}
                  className={`-ml-px flex gap-3 border-l py-1.5 pl-4 text-[13.5px] transition-all duration-300 ${
                    active === s.id ? "border-coral text-foam" : "border-transparent text-foam/50 hover:text-foam/90"
                  }`}
                >
                  <span className="num text-[11px] leading-[1.7] text-mute">{s.n}</span>
                  {s.title}
                </a>
              </li>
            ))}
          </ul>
        </nav>

        <div>
          <Block id="signal" n="01" title="The pulse">
            <p>
              Each heartbeat pushes a small wave of blood into your fingertip. Blood absorbs red light, so as the wave arrives the tip gets a fraction darker. The phone&rsquo;s flash lights the finger from behind and the camera watches the change. For every frame, Tideline averages the red channel over the central part of the image into <strong>one number</strong>, about thirty times a second. The frame itself is never drawn, kept or sent anywhere.
            </p>
            <p>That stream of numbers is noisy and drifts as your hand settles. It goes through six stages before a beat is counted.</p>
            <Steps
              items={[
                "Resample to an even 30 Hz. Camera frames arrive unevenly and some are dropped, so each is placed on a fixed grid by linear interpolation. A gap longer than 0.4 s restarts the stream instead of inventing signal.",
                "Band-pass from 0.5 to 3.2 Hz with two high-pass and two low-pass biquad sections. Breathing sway and slow drift go; the pulse stays.",
                "Threshold against a running RMS of the last 2.5 s. A single violent movement is clipped so it cannot blind the detector afterwards.",
                "Take the local maximum and refine its time with a parabola through three samples, giving timing finer than a frame.",
                "Reject echoes. A refractory window of 55% of the recent beat interval, and a height floor of half the typical peak, remove the secondary bump in each pulse.",
                "Check the interval. A beat counts only if it falls within 30% of the median of the last eight. Four misses in a row mean the history is wrong and it is discarded.",
              ]}
            />
          </Block>

          <Block id="swing" n="02" title="The swing">
            <p>
              Your heart speeds up a little when you breathe in and slows when you breathe out. This is respiratory sinus arrhythmia, and it is a sign of a healthy, responsive system. How large the swing gets depends on how fast you breathe.
            </p>
            <p>
              At most paces it is modest. But blood pressure is regulated by a slow feedback loop, the baroreflex, that has a rhythm of its own near <strong>0.1 Hz, about six breaths a minute</strong>. When your breathing matches that rhythm the two reinforce each other and the swing grows. The pace where this happens is your resonance frequency. It sits close to six for many people but is individual, usually somewhere from 4.5 to 6.5.
            </p>
            <p>
              Clinicians who train heart-rate-variability biofeedback find it by having a person breathe at a series of paces and seeing which gives the biggest swing. Tideline runs the same sweep with the camera in place of an ECG.
            </p>
          </Block>

          <Block id="protocol" n="03" title="The protocol">
            <p>
              A reading starts with a 15-second settle at 6.5 breaths a minute, then visits five paces: <strong>6.5, 6.0, 5.5, 5.0 and 4.5</strong>. Quick holds each for 45 seconds and Standard for 90. Clinical protocols usually hold each pace longer still, so Standard is the nearer of the two.
            </p>
            <p>
              Inhaling takes 40% of each breath and exhaling 60%. The tide follows a cosine easing in each direction so there is no hard edge to breathe against. The first quarter of every stage, and never less than 10 seconds, is thrown away, because the body needs time to follow a new rhythm and the swing is still building.
            </p>
          </Block>

          <Block id="estimate" n="04" title="The estimate">
            <p>
              Each valid beat interval becomes a heart-rate point placed at the middle of that interval. The points are resampled to 4 Hz and the swing at the breathing frequency is measured directly: the series is detrended, windowed with a Hann window, and projected onto a sine and a cosine at exactly that frequency. The result is the amplitude of the heart-rate wave that matches your breath. Peak-to-trough swing is twice that.
            </p>
            <p>
              A second figure, <strong>in step</strong>, is the share of power between 0.04 and 0.4 Hz that sits within 0.015 Hz of the breathing frequency. It shows how clean the rhythm is, not just how large.
            </p>
            <p>
              The pace with the largest swing wins. When both neighbouring paces are usable, a parabola through the three points places the peak between them and the result is rounded to 0.1. A stage needs at least 70% of its time covered by clean pulse to count, and at least three stages must count for there to be an answer at all.
            </p>
            <p>
              Confidence blends three things: how far the peak stands above the median of the other stages, how many stages were usable, and how complete the pulse record was. A peak at the first or last pace is marked down, because the true peak may lie outside the range tested.
            </p>
          </Block>

          <section id="lab" className="scroll-mt-28 border-t border-line py-14 sm:py-20">
            <Reveal>
              <p className="num mb-4 text-[12px] text-coral">05</p>
              <h2 className="display mb-6 text-balance" style={{ fontSize: "clamp(2.2rem, 4.2vw, 3.8rem)" }}>
                Signal lab
              </h2>
              <p className="mb-10 max-w-[40rem] text-[16.5px] leading-[1.75] text-foam/75">
                This is the real pipeline, running now on a sample heart with movement noise added. Slide the breathing pace and watch the bottom lane. The swing is widest near 5.5 for this heart.
              </p>
            </Reveal>
            <Reveal delay={0.08}>
              <SignalLab />
            </Reveal>
          </section>

          <Block id="tests" n="06" title="Checked against">
            <p>
              There is no way to know the true resonance pace of a person at home, so the measurement chain is tested the one honest way available: against virtual hearts whose pace is known. The simulator is not a recording. Heart rate follows a baseline, slow drift, a 0.1 Hz wave, and a breathing component whose size depends on pace and peaks at a hidden value. The pulse shape is drawn from the heart&rsquo;s phase, then degraded with sensor noise, baseline wander and random movement.
            </p>
            <p>
              Across <strong>160 simulated Quick readings</strong>, half fed straight in and half through the camera path with jittered frame times, dropped frames and 24 and 30 fps devices, the estimate landed within 0.3 breaths a minute of the built-in pace <strong>96%</strong> of the time and within 0.5 every time. The median error was 0.07.
            </p>
            <p>
              That checks the code, not the physiology. Real fingertips are messier than a simulator, and the number you see after a real reading carries that uncertainty. The test ships with the source and runs headless with <code className="num rounded bg-white/10 px-1.5 py-0.5 text-[13px] text-foam">npx tsx scripts/selftest.ts</code>.
            </p>
          </Block>

          <Block id="limits" n="07" title="Accuracy and limits">
            <p>
              <strong>Tideline is a wellness tool, not a medical device.</strong> It does not diagnose, treat or monitor any condition, and its output should not replace advice from a clinician.
            </p>
            <ul className="!mt-6 list-none space-y-3 border-l border-line pl-6 [&>li]:relative [&>li]:before:absolute [&>li]:before:-left-[27px] [&>li]:before:top-[0.8em] [&>li]:before:h-1 [&>li]:before:w-1 [&>li]:before:rounded-full [&>li]:before:bg-coral">
              <li>A phone camera is not an ECG. Beat timing is limited by the frame rate, which is fine for measuring a swing of several beats a minute and not good enough for fine-grained variability. The variability column on the results page is indicative only.</li>
              <li>Movement, pressing too hard, a cold finger and direct sunlight all damage the signal. The reading pauses its clock if the finger comes off.</li>
              <li>Your resonance pace is not a fixed trait. It shifts a little with rest, fitness and the time of day. Two or three readings tell you more than one.</li>
              <li>Irregular rhythms break the assumption that beats are evenly spaced. If you have an arrhythmia or any heart condition, talk to your clinician before using breathing practice.</li>
              <li>If you feel dizzy or lightheaded, stop and breathe normally.</li>
              <li>The sample heart is simulated and is always labelled as such on its results.</li>
            </ul>
          </Block>

          <Block id="privacy" n="08" title="Privacy">
            <p>
              There is no account and no server. After the page loads it makes no network requests of its own, so there is nowhere for your data to go.
            </p>
            <ul className="!mt-6 list-none space-y-3 border-l border-line pl-6 [&>li]:relative [&>li]:before:absolute [&>li]:before:-left-[27px] [&>li]:before:top-[0.8em] [&>li]:before:h-1 [&>li]:before:w-1 [&>li]:before:rounded-full [&>li]:before:bg-tide">
              <li>Camera frames are reduced to three averages in memory and thrown away. They are never shown, recorded or uploaded.</li>
              <li>Finished readings are kept in this browser&rsquo;s local storage, at most fourteen, as numbers: paces, swings and a heart-rate trace.</li>
              <li>No analytics, no cookies, no third-party scripts, no remote fonts.</li>
            </ul>
            <div className="pt-4">
              <Button variant="ghost" disabled={!readings.length} onClick={() => clearReadings()}>
                {readings.length ? `Delete ${readings.length} saved reading${readings.length > 1 ? "s" : ""}` : "No saved readings"}
              </Button>
            </div>
          </Block>

          <Block id="sources" n="09" title="Sources">
            <ol className="!mt-0 space-y-5 text-[15px] leading-relaxed">
              <li>Lehrer, P. M., &amp; Gevirtz, R. (2014). Heart rate variability biofeedback: how and why does it work? <em>Frontiers in Psychology</em>, 5, 756.</li>
              <li>Vaschillo, E. G., Vaschillo, B., &amp; Lehrer, P. M. (2006). Characteristics of resonance in heart rate variability stimulated by biofeedback. <em>Applied Psychophysiology and Biofeedback</em>, 31(2), 129–142.</li>
              <li>Lehrer, P. M., Vaschillo, E., Vaschillo, B., et al. (2003). Heart rate variability biofeedback increases baroreflex gain and peak expiratory flow. <em>Psychosomatic Medicine</em>, 65(5), 796–805.</li>
              <li>Task Force of the European Society of Cardiology and the North American Society of Pacing and Electrophysiology (1996). Heart rate variability: standards of measurement, physiological interpretation and clinical use. <em>Circulation</em>, 93(5), 1043–1065.</li>
              <li>Allen, J. (2007). Photoplethysmography and its application in clinical physiological measurement. <em>Physiological Measurement</em>, 28(3), R1–R39.</li>
            </ol>
            <p className="pt-6 text-[14px] text-foam/55">
              Built with React 19, TypeScript, Vite, Tailwind CSS 4 and Motion. The filters, beat detector, simulator and spectral measurement are written from scratch with no signal-processing library.
            </p>
          </Block>
        </div>
      </div>
    </main>
  );
}
