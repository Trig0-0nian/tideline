import { clamp } from "./dsp";

export type Mode = "quick" | "standard";

/** Breathing paces visited during a reading, in breaths per minute. */
export const PACES = [6.5, 6.0, 5.5, 5.0, 4.5];
export const PREP_SECONDS = 15;
export const INHALE_RATIO = 0.4;

export const MODE_STAGE_SECONDS: Record<Mode, number> = { quick: 45, standard: 90 };

export interface Segment {
  kind: "prep" | "stage" | "practice";
  pace: number;
  start: number;
  end: number;
  /** stage number from 0; -1 for prep and practice */
  index: number;
}

export interface Plan {
  segments: Segment[];
  total: number;
  /** cumulative breaths completed at the start of each segment */
  cum: number[];
}

function finish(segments: Segment[]): Plan {
  const cum: number[] = [];
  let acc = 0;
  for (const s of segments) {
    cum.push(acc);
    if (Number.isFinite(s.end)) acc += (s.pace / 60) * (s.end - s.start);
  }
  return { segments, total: segments[segments.length - 1].end, cum };
}

export function makeReadingPlan(mode: Mode): Plan {
  const len = MODE_STAGE_SECONDS[mode];
  const segs: Segment[] = [{ kind: "prep", pace: PACES[0], start: 0, end: PREP_SECONDS, index: -1 }];
  PACES.forEach((pace, i) => {
    const start = PREP_SECONDS + i * len;
    segs.push({ kind: "stage", pace, start, end: start + len, index: i });
  });
  return finish(segs);
}

export function makePracticePlan(pace: number): Plan {
  return finish([{ kind: "practice", pace, start: 0, end: Infinity, index: -1 }]);
}

/** Breathing level 0..1 for a position p (0..1) within one breath. */
export function levelAt(p: number): number {
  const r = INHALE_RATIO;
  return p < r ? 0.5 - 0.5 * Math.cos((Math.PI * p) / r) : 0.5 + 0.5 * Math.cos((Math.PI * (p - r)) / (1 - r));
}

export interface Guide {
  /** cumulative breaths */
  phase: number;
  level: number;
  inhale: boolean;
  seg: Segment;
  segIndex: number;
  pace: number;
  /** seconds until the next turn between in and out */
  toTurn: number;
}

export function guideAt(plan: Plan, t: number): Guide {
  const segs = plan.segments;
  let i = 0;
  const tt = Math.max(0, t);
  while (i < segs.length - 1 && tt >= segs[i].end) i++;
  const seg = segs[i];
  const local = Math.min(tt, Number.isFinite(seg.end) ? seg.end : tt) - seg.start;
  const phase = plan.cum[i] + (seg.pace / 60) * local;
  const p = phase - Math.floor(phase);
  const cycle = 60 / seg.pace;
  const inhale = p < INHALE_RATIO;
  const toTurn = inhale ? (INHALE_RATIO - p) * cycle : (1 - p) * cycle;
  return { phase, level: levelAt(p), inhale, seg, segIndex: i, pace: seg.pace, toTurn: clamp(toTurn, 0, cycle) };
}

export function inhaleExhale(pace: number) {
  const cycle = 60 / pace;
  return { inhale: cycle * INHALE_RATIO, exhale: cycle * (1 - INHALE_RATIO) };
}
