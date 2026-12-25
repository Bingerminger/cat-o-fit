/* The movements on the trainers' bodies, frame by frame (tools/motion-audit.mjs): joints stay within what healthy ones
   allow, feet and hands that stand do not slide, nobody sinks into the floor or hovers over it, the weight is over what
   carries it, nothing jerks. For every exercise, on her body and on his. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MOTIONS } from '../js/exercise-motions.js';
import { MODELS, RANGE, loadRig, auditMotion } from '../tools/motion-audit.mjs';
import { createMovement, createPath } from '../js/movement.js';
import { V, poseBody, lowOf, SIDES } from '../js/skeleton.js';
import { hubsOf, wayTo, familyOf, createDirector } from '../js/stage-flow.js';
import { turnNode } from '../js/posture.js';
import { programForWorkout, buildShow, showStateAt } from '../js/show-program.js';
import { WORKOUTS } from '../js/workouts.js';

const RIGS = Object.fromEntries(Object.entries(MODELS).map(([who, base]) => [who, loadRig(base).rig]));
const JOINTS = ['pelvis', 'spine4', 'head', 'hand_r', 'hand_l', 'calf_r', 'calf_l', 'foot_r', 'foot_l'];
const say = (notes) => notes.map((n) => `${n.what} ${n.value.toFixed(1)} at ${n.t.toFixed(2)} s`).join(' · ');

for (const [who, rig] of Object.entries(RIGS)) {
  test(`Every exercise is a clean movement (${who})`, () => {
    const bad = []; for (const [id, m] of Object.entries(MOTIONS)) { const { notes } = auditMotion(rig, m); if (notes.length) bad.push(`${id}: ${say(notes)}`); }
    assert.deepEqual(bad, []);
  });
}

test('The check bites: a jerk, a sunken body and a hip beyond its range are found', () => {
  const rig = RIGS.woman; const notes = (id, change) => { const m = structuredClone(MOTIONS[id]); change(m); return auditMotion(rig, m).notes.map((n) => n.what).join(' | '); };
  assert.match(notes('squat', (m) => { m.seq.forEach((p) => { if (p.s) p.s = 0.12; }); }), /jerks/);
  assert.match(notes('plank', (m) => { for (const k of Object.values(m.keys)) { delete k.fit; k.y = 0.05; } }), /in the floor/);
  assert.match(notes('leg_swings', (m) => { for (const k of Object.values(m.keys)) for (const l of Object.values(k.legs || {})) if (l.kind === 'leg') l.flex = 170; }), /hip flexion/);
  assert.ok(RANGE.knee[1] <= 155 && RANGE.elbow[1] <= 150, 'the limits are those of people');
});

test('Both sides are the same movement in the mirror', () => {
  const rig = RIGS.woman; const { ix } = rig;
  for (const id of ['side_plank', 'hip_flexor_stretch', 'single_leg_bridge']) {
    const m = MOTIONS[id]; const a = createMovement(rig, m, 'a'); const b = createMovement(rig, m, 'b'); assert.ok(Math.abs(a.total - b.total) < 1e-9);
    for (let i = 0; i < 6; i++) { const t = (i / 6) * a.total; const A = poseBody(rig, a.at(t).S); const B = poseBody(rig, b.at(t).S); for (const j of ['hand', 'foot', 'calf']) { const p = A.P[ix[`${j}_r`]]; const q = B.P[ix[`${j}_l`]]; assert.ok(V.dist(p, [q[0], q[1], -q[2]]) < 0.012, `${id}: ${j} at ${t.toFixed(1)} s`); } }
  }
});

/** The fastest a joint moves and the deepest a part sinks between two times. */
function follow(rig, bodyAt, from, to, step = 1 / 30) {
  let last = null; let fast = [0, '']; let deep = [0, ''];
  for (let t = from; t <= to; t += step) {
    const b = poseBody(rig, bodyAt(t)); const P = JOINTS.map((j) => b.P[rig.ix[j]]); for (const p of P) for (const x of p) assert.ok(Number.isFinite(x), `not a number at ${t.toFixed(2)} s`);
    if (last) P.forEach((p, k) => { const v = V.dist(p, last[k]) / step; if (v > fast[0]) fast = [v, `${JOINTS[k]} at ${t.toFixed(2)} s`]; }); last = P;
    for (const part of ['pelvis', 'chest', 'head', ...SIDES, 'knee_r', 'knee_l']) { const y = lowOf(rig, b, part); if (y < deep[0]) deep = [y, `${part} at ${t.toFixed(2)} s`]; }
  }
  return { fast, deep };
}

test('From any position to any other: a way a person would take, never through the floor, never a jump', () => {
  for (const [who, rig] of Object.entries(RIGS)) {
    const hub = hubsOf(rig); const groups = {};
    for (const [id, m] of Object.entries(MOTIONS)) { const mv = createMovement(rig, m); const first = m.intro ? mv.node(m.intro.from) : mv.startNode(); const deg = -(m.turn || 0); (groups[familyOf(first)] ||= []).push({ id, deg, from: turnNode(mv.startNode(), deg), to: turnNode(first, deg) }); }
    const some = Object.values(groups).map((g) => g[0]); assert.ok(some.length >= 8, `only ${some.length} kinds of positions`);
    for (const a of some) for (const b of some) {
      if (a === b) continue; const way = wayTo(rig, { deg: a.deg, node: a.from }, { deg: b.deg, node: b.to }, hub); const path = createPath(rig, way.knots, {}); const { fast, deep } = follow(rig, (t) => path.at(t).S, 0, path.total, 1 / 20);
      assert.ok(path.total > 0.3 && path.total < 8, `${who} ${a.id} → ${b.id}: ${path.total.toFixed(1)} s`);
      assert.ok(fast[0] < 4.5, `${who} ${a.id} → ${b.id}: ${fast[1]} ${fast[0].toFixed(1)} m/s`); assert.ok(deep[0] > -0.05, `${who} ${a.id} → ${b.id}: ${deep[1]} ${(deep[0] * 100).toFixed(1)} cm`);
    }
  }
});

test('A whole session is one movement: no jump between its sections, at any tempo', () => {
  for (const [n, w] of WORKOUTS.filter((x) => ['ganzkoerper', 'bauch', 'hiit'].includes(x.id)).concat(WORKOUTS.slice(0, 2)).entries()) {
    const rig = n % 2 ? RIGS.man : RIGS.woman; const show = buildShow({ ...programForWorkout(w), rounds: 1, pace: n % 2 ? 1.8 : 1.4 }); const director = createDirector(rig, show); let last = null; let lastAt = '';
    // Closely around every change of section, where it could break; loosely in between.
    for (const s of show.segs) for (const t of [s.t0 - 0.034, s.t0, s.t0 + 0.034, s.t0 + 0.067, s.t0 + s.dur * 0.3, s.t0 + s.dur * 0.7]) {
      if (t < 0) continue; const b = poseBody(rig, director.bodyAt(showStateAt(show, t)).S); const P = JOINTS.map((j) => b.P[rig.ix[j]]); P.flat().forEach((x) => assert.ok(Number.isFinite(x)));
      if (last && t - last.t < 0.05) P.forEach((p, k) => assert.ok(V.dist(p, last.P[k]) < 0.3, `${w.id}: ${JOINTS[k]} jumps ${V.dist(p, last.P[k]).toFixed(2)} m at ${lastAt} (${t.toFixed(2)} s)`)); last = { t, P }; lastAt = `${s.kind} ${programForWorkout(w).items[s.i].id}`;
    }
  }
});

test('At the end she cheers: into the air – and with both feet on the floor for those who asked for less motion', () => {
  const rig = RIGS.woman; const show = buildShow({ ...programForWorkout(WORKOUTS[0]), rounds: 1 });
  const highest = (calm) => { const d = createDirector(rig, show, { calm }); let top = 0; for (let t = 0; t < 12; t += 0.05) { const b = poseBody(rig, d.cheerAt(t).S); if (t > 6) top = Math.max(top, Math.min(lowOf(rig, b, 'r'), lowOf(rig, b, 'l'))); } return top; };
  assert.ok(highest(false) > 0.08); assert.ok(highest(true) < 0.03);
});
