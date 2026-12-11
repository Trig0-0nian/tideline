# Tideline

Find the breathing pace your heart responds to best, using a fingertip over a phone camera.

Entered in the **Healthcare & Environmental** track, GenHacks 2026.

Tideline leads you through five slow breathing paces (6.5 down to 4.5 breaths a minute) while the camera reads your pulse. The pace at which your heart rate swings widest with your breath is your resonance frequency, the pace heart-rate-variability biofeedback is trained at. Normally that takes an ECG and a clinician. Here it takes a phone and four minutes.

Everything runs in the browser. There is no backend, no account and no network request after the page loads.

## Run it

```bash
npm install
npm run dev        # development
npm run build      # single-file build in dist/index.html
npx tsx scripts/selftest.ts 80 quick   # headless accuracy check
```

The camera needs a secure context, so open the built page over `https://` or `localhost`. Without a camera, choose **Sample heart** to run the entire reading on a simulated pulse (with a fast-forward option for a one-minute demo).

## What is in the box

| Path | What it does |
| --- | --- |
| `src/lib/pipeline.ts` | Streaming PPG beat detector: band-pass, adaptive threshold, parabolic peak refinement, refractory and plausibility gating |
| `src/lib/analysis.ts` | Heart-rate resampling, single-frequency Hann-windowed projection, in-step ratio, parabolic peak estimate, confidence |
| `src/lib/sim.ts` | Virtual heart with a hidden resonance pace, adaptation lag, drift, noise and movement artefacts |
| `src/lib/engine.ts` | Session clock, contact-loss pause, live metrics, segment events |
| `src/lib/plan.ts` | Reading protocol and breathing guide maths |
| `src/lib/camera.ts` | Rear camera, torch, per-frame mean colour (frames are never stored or shown) |
| `src/lib/waves.ts` | Spring-based water surface: momentum, wakes, splashes, heartbeat rings |
| `src/lib/audio.ts` | Pitch-following drone, heartbeat thump and bell, via Web Audio |
| `scripts/selftest.ts` | Runs complete simulated readings through both the direct and the camera-style path and compares with the hidden truth |

## Verification

Across 160 simulated Quick readings the estimate landed within 0.3 breaths a minute of the built-in pace 96% of the time and within 0.5 every time (median error 0.07). That tests the code, not the physiology; real fingertips are noisier. The Method page in the app says so.

## Not a medical device

Tideline is a wellness tool. It does not diagnose, treat or monitor any condition.
