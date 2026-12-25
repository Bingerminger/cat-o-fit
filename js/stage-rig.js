/* =========================================================================
   stage-rig.js — what hangs on the trainer's skeleton (pure logic, DOM-free): the grip
   of the hands for the equipment, the places a band runs round, and the muscles that
   glow while they work – as capsules in the resting body, so that they sit right on
   every model.
   ========================================================================= */

import { V, Q, sg, SIDES, poseBody } from './skeleton.js';

/** Per hand what it can hold: middle of the closed fist, what runs through it, direction of the forearm. */
export function gripOf(rig, b) {
  const g = {};
  for (const s of SIDES) {
    const j = rig.ix[`hand_${s}`]; const f = b.F[j]; const m = sg(s);
    g[s] = { at: V.add(b.P[j], Q.rot(f, [0, -rig.palm + 0.008, -m * 0.026])), axis: Q.rot(f, [1, 0, 0]), along: V.norm(V.sub(b.P[j], b.P[rig.ix[`farm_${s}`]])) };
  }
  return g;
}
/**
 * What moves by itself at a time of the cycle: { ball: where a thrown ball is (null while it is in the hands), rope: how far a
 * skipping rope has gone round (0…1, 0 = under the feet) }.
 */
export function looseGear(mv, t) {
  const out = { ball: null, rope: null }; const { phase, k } = mv.phaseAt(t); const src = phase.src || {};
  if (src.toss) {
    // Out of the hands up to the target, back down into them.
    const [x, y] = src.toss; const start = t - k * phase.dur; const mid = (at) => { const g = gripOf(mv.rig, poseBody(mv.rig, mv.at(at).S)); return V.add(V.lerp(g.r.at, g.l.at, 0.5), [0.02, 0, 0]); };
    const hit = 0.4; const back = 0.94; const a = mid(start); const c = mid(start + back * phase.dur); const top = [x, y, 0];
    if (k < hit) { const u = k / hit; const p = V.lerp(a, top, u); out.ball = [p[0], a[1] + (y - a[1]) * (1 - (1 - u) ** 2), p[2]]; } else if (k < back) { const u = (k - hit) / (back - hit); const p = V.lerp(top, c, u); out.ball = [p[0], y + (c[1] - y) * u * u, p[2]]; }
  }
  if (mv.m.gear && mv.m.gear.rope) out.rope = ((((t / mv.total) + 0.5) % 1) + 1) % 1;
  return out;
}
/** Places a band runs between or round. */
export function bandPoints(rig, b) {
  const P = (n) => b.P[rig.ix[n]]; const g = gripOf(rig, b); const front = Q.rot(b.F[rig.ix.pelvis], [1, 0, 0]);
  const thigh = (s) => V.lerp(P(`calf_${s}`), P(`thigh_${s}`), 0.2); const shin = (s) => V.lerp(P(`foot_${s}`), P(`calf_${s}`), 0.14);
  return { hands: { r: g.r.at, l: g.l.at }, thighs: { r: thigh('r'), l: thigh('l'), radius: 0.078, front }, ankles: { r: shin('r'), l: shin('l'), radius: 0.056, front } };
}

/**
 * The muscles, as capsules [from, to, radius] in the resting body: `j(joint, dx, dy, out)` is a place next to a joint
 * (metres to the front, up, outwards on the own side), `on(a, b, k, front, out)` one along a limb.
 */
const MUSCLES = {
  quads: (r, s) => [[on(r, s, 'thigh', 'calf', 0.18, 0.045, 0.012), on(r, s, 'thigh', 'calf', 0.92, 0.035, 0.005), 0.07]],
  hams: (r, s) => [[on(r, s, 'thigh', 'calf', 0.24, -0.05, 0), on(r, s, 'thigh', 'calf', 0.95, -0.035, 0), 0.062]],
  glutes: (r, s) => [[at(r, s, 'thigh', -0.085, 0.045, -0.02), at(r, s, 'thigh', -0.07, -0.035, 0.01), 0.088]],
  abductors: (r, s) => [[at(r, s, 'thigh', -0.02, 0.09, 0.045), at(r, s, 'thigh', -0.01, 0.01, 0.075), 0.06]],
  adductors: (r, s) => [[on(r, s, 'thigh', 'calf', 0.12, 0, -0.045), on(r, s, 'thigh', 'calf', 0.62, 0, -0.035), 0.055]],
  calves: (r, s) => [[on(r, s, 'calf', 'foot', 0.1, -0.035, 0), on(r, s, 'calf', 'foot', 0.55, -0.03, 0), 0.052]],
  shins: (r, s) => [[on(r, s, 'calf', 'foot', 0.12, 0.035, 0.012), on(r, s, 'calf', 'foot', 0.72, 0.028, 0.006), 0.036]],
  hipflexors: (r, s) => [[at(r, s, 'thigh', 0.06, 0.07, -0.02), on(r, s, 'thigh', 'calf', 0.16, 0.055, 0), 0.05]],
  abs: (r) => [[mid(r, 'pelvis', 0.1, 0.06), mid(r, 'spine3', 0.12, 0.03), 0.075]],
  obliques: (r, s) => [[at(r, s, 'pelvis', 0.045, 0.09, 0.105), at(r, s, 'spine3', 0.05, 0.02, 0.105), 0.055]],
  back: (r, s) => [[at(r, s, 'pelvis', -0.09, 0.06, 0.035), at(r, s, 'spine3', -0.08, 0.05, 0.035), 0.05]],
  lats: (r, s) => [[at(r, s, 'spine2', -0.05, 0.03, 0.085), at(r, s, 'spine4', -0.06, 0.02, 0.115), 0.07]],
  upperback: (r, s) => [[at(r, s, 'spine4', -0.09, -0.03, 0.05), at(r, s, 'spine4', -0.085, 0.07, 0.07), 0.06]],
  chest: (r, s) => [[at(r, s, 'spine4', 0.09, 0.06, 0.03), at(r, s, 'uarm', 0.05, -0.025, -0.045), 0.06]],
  delts: (r, s) => [[on(r, s, 'uarm', 'farm', -0.06, 0.005, 0.015), on(r, s, 'uarm', 'farm', 0.42, 0.005, 0.012), 0.064]],
  biceps: (r, s) => [[on(r, s, 'uarm', 'farm', 0.38, 0.03, 0), on(r, s, 'uarm', 'farm', 0.92, 0.026, 0), 0.04]],
  triceps: (r, s) => [[on(r, s, 'uarm', 'farm', 0.32, -0.032, 0), on(r, s, 'uarm', 'farm', 0.92, -0.024, 0), 0.042]],
  forearms: (r, s) => [[on(r, s, 'farm', 'hand', 0.06, 0, 0), on(r, s, 'farm', 'hand', 0.62, 0, 0), 0.05]],
  neck: (r, s) => [[at(r, s, 'neck', 0, 0.01, 0.045), at(r, s, 'head', -0.02, 0, 0.04), 0.045]],
};
export const MUSCLE_NAMES = Object.keys(MUSCLES);
const ONE = new Set(['abs']);
/** On the front of a bright top a full glow looks like a patch on the cloth: the chest only warms it. */
const SOFT = { chest: 0.25 };
const mid = (r, j, dx, dy) => V.add(r.rest[r.ix[j]], [dx, dy, 0]);
const at = (r, s, j, dx, dy, dz) => { const p = r.rest[r.ix[`${j}_${s}`] ?? r.ix[j]]; return [p[0] + dx, p[1] + dy, p[2] + dz * sg(s)]; };
/** A place along a limb at rest: k from joint a to b, then towards its front and outwards (in the frame of the limb). */
const on = (r, s, a, b, k, front, out) => { const p = V.lerp(r.rest[r.ix[`${a}_${s}`]], r.rest[r.ix[`${b}_${s}`]], k); const f = r.frame[r.ix[`${a}_${s}`]]; return V.add(p, Q.rot(f, [front, 0, out * sg(s)])); };

/**
 * The capsules for a list of muscles: 'quads' works on both sides, 'quads:r' on one; `swap` for the other pass.
 * Each: [ax, ay, az, radius, bx, by, bz, strength].
 */
export function heatOf(rig, list, swap = false) {
  const caps = [];
  for (const item of list || []) {
    const [name, which, power] = item.split(':'); const make = MUSCLES[name]; if (!make) throw new Error(`muscle “${name}”`);
    const w = (power ? +power : 1) * (SOFT[name] || 1); const flip = (s) => (swap ? (s === 'r' ? 'l' : 'r') : s);
    for (const s of ONE.has(name) ? ['r'] : which && which !== 'b' ? [flip(which)] : SIDES) for (const [a, b, r] of make(rig, s)) caps.push([...a, r, ...b, w]);
  }
  return caps.slice(0, 16);
}
