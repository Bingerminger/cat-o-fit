/* =========================================================================
   motion-timeline.js — the clock of an exercise (pure logic, DOM-free): the sections
   of one repetition with their durations, labels and cues. Counters, music and voice
   hang on it; what the body does in a section comes from movement.js.
   ========================================================================= */

import { t as tr } from './i18n.js';

/**
 * One pass as a list of sections: [{ from, to, pass, dur, hold, label, cue, breath, src }].
 * `alternate`: right and left take turns within one pass; otherwise `side` ('a' | 'b') says which side it is.
 */
export function cycleOf(m, side = 'a') {
  const passes = m.sides === 'alternate' ? ['a', 'b'] : [side]; const out = [];
  for (const pass of passes) phasesOf(m.seq, m.start, pass, out);
  return out;
}

/** One-off path into the starting position (`intro`) as a section list – empty if there is none. */
export function introOf(m, side = 'a') {
  return m.intro ? phasesOf(m.intro.seq, m.intro.from, side, []) : [];
}

function phasesOf(seq, from, pass, out) {
  let cur = from;
  for (const ph of seq) {
    const to = ph.to || cur;
    out.push({ from: cur, to, pass, dur: ph.hold != null ? ph.hold : ph.s, hold: ph.hold != null, label: ph.label || (ph.hold != null ? tr('motionRig.hold') : ''), cue: ph.cue || '', breath: ph.breath || '', src: ph });
    cur = to;
  }
  return out;
}

/** Duration of one pass in seconds. */
export function cycleDuration(m) { return cycleOf(m).reduce((s, p) => s + p.dur, 0); }

/** Where a time falls in a list of sections: { phase, index, k (0…1 within it) }; after the last one it starts again. */
export function phaseAt(list, t) {
  const total = list.reduce((s, p) => s + p.dur, 0) || 1; let rest = ((t % total) + total) % total;
  for (let i = 0; i < list.length; i++) { if (rest < list[i].dur || i === list.length - 1) return { phase: list[i], index: i, k: list[i].dur > 0 ? Math.min(1, Math.max(0, rest / list[i].dur)) : 1 }; rest -= list[i].dur; }
  return { phase: list[0], index: 0, k: 0 };
}
