/* The movements of the exercises as data: every exercise has one, the sequences are consistent in themselves (postures
   present, the loop ends in its start posture, cues short), equipment and muscles are known. What the bodies do with
   them is checked in movement.test.js. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { EXERCISES } from '../js/exercises.js';
import { MOTIONS, motionFor } from '../js/exercise-motions.js';
import { cycleOf, introOf, phaseAt } from '../js/motion-timeline.js';
import { MUSCLE_NAMES } from '../js/stage-rig.js';

const FOCUS = new Set(['torso', 'thigh', 'shin', 'foot', 'upper', 'fore', 'hip']);

test('every exercise has a sequence – and every sequence belongs to an exercise', () => {
  const ids = new Set(EXERCISES.map((e) => e.id));
  for (const e of EXERCISES) assert.ok(motionFor(e.id), `sequence missing: ${e.id}`);
  for (const id of Object.keys(MOTIONS)) assert.ok(ids.has(id), `sequence without exercise: ${id}`);
  assert.ok(EXERCISES.length >= 90, `${EXERCISES.length} exercises`);
});

test('Sequences are consistent: keys, loop, tempo, cues, highlighting', () => {
  for (const [id, m] of Object.entries(MOTIONS)) {
    assert.ok(m.keys[m.start], `${id}: start pose`);
    assert.ok((m.reps != null) !== (m.holdS != null), `${id}: exactly repetitions OR seconds`);
    assert.ok(m.seq.length > 0, `${id}: sequence empty`);
    let cur = m.start;
    for (const ph of m.seq) {
      if (ph.to) assert.ok(m.keys[ph.to], `${id}: pose ${ph.to}`);
      const dur = ph.hold != null ? ph.hold : ph.s;
      assert.ok(dur > 0 && dur <= 30, `${id}: duration ${dur}`);
      assert.ok(!ph.cue || ph.cue.length <= 44, `${id}: cue too long ("${ph.cue}")`);
      assert.ok(!ph.breath || ['ein', 'aus', 'steady', 'calm'].includes(ph.breath), `${id}: breathing ${ph.breath}`);
      cur = ph.to || cur;
    }
    assert.equal(cur, m.start, `${id}: pass does not end in the start pose`);
    if (m.intro) {
      assert.ok(m.keys[m.intro.from], `${id}: intro without a pose`);
      let c = m.intro.from; for (const ph of m.intro.seq) c = ph.to || c;
      assert.equal(c, m.start, `${id}: intro does not end in the start pose`);
    }
    assert.ok((m.focus || []).every((f) => FOCUS.has(f)), `${id}: highlighting ${m.focus}`);
    assert.ok(!m.sides || ['alternate', 'each'].includes(m.sides), `${id}: sides`);
  }
});

test('Hold exercises in the catalogue = sequences with seconds', () => {
  for (const e of EXERCISES) assert.equal(e.hold, MOTIONS[e.id].holdS != null, e.id);
});

test('Working muscles: every movement names some, and each name is one the figure can light up', () => {
  for (const [id, m] of Object.entries(MOTIONS)) {
    assert.ok((m.muscles || []).length > 0, `${id}: no muscles`);
    for (const x of m.muscles) { const [name, side, weight] = x.split(':'); assert.ok(MUSCLE_NAMES.includes(name), `${id}: muscle ${name}`); assert.ok(!side || ['r', 'l', 'b'].includes(side), `${id}: side ${side}`); assert.ok(weight == null || (Number(weight) > 0 && Number(weight) <= 1), `${id}: weight ${weight}`); }
  }
});

test('Side change: "alternating" goes through both sides in one pass, "per side" keeps to its own', () => {
  assert.deepEqual([...new Set(cycleOf(MOTIONS.lunge).map((p) => p.pass))], ['a', 'b']);
  assert.deepEqual([...new Set(cycleOf(MOTIONS.side_plank, 'b').map((p) => p.pass))], ['b']);
});

test('phaseAt: the section at a time, round and round, with the hint and the breath of that section', () => {
  const list = cycleOf(MOTIONS.squat); const total = list.reduce((s, p) => s + p.dur, 0);
  assert.equal(phaseAt(list, 0).index, 0); assert.equal(phaseAt(list, total + 1e-6).index, 0, 'starts again');
  let at = 0; list.forEach((p, i) => { const f = phaseAt(list, at + p.dur / 2); assert.equal(f.phase, p); assert.equal(f.index, i); assert.ok(Math.abs(f.k - 0.5) < 1e-9); at += p.dur; });
  assert.ok(introOf(MOTIONS.hip_flexor_stretch).length > 0);
});
