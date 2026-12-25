/* What the 3D stage is made of besides the body (movement.test.js): equipment in the hands, the camera that keeps
   everybody in the picture, the working muscles, the cat – all pure functions, checked without a graphics chip. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { MOTIONS } from '../js/exercise-motions.js';
import { MODELS, loadRig } from '../tools/motion-audit.mjs';
import { createMovement } from '../js/movement.js';
import { V, poseBody } from '../js/skeleton.js';
import { cycleOf } from '../js/motion-timeline.js';
import { buildShow, programForWorkout, showStateAt } from '../js/show-program.js';
import { buildPlan, stateAt } from '../js/motion-player.js';
import { previewShow, planShow, stateIn } from '../js/motion-stage.js';
import { WORKOUTS } from '../js/workouts.js';
import { createMesh, buildCat, STRIDE } from '../js/stage-mesh.js';
import { heatOf, MUSCLE_NAMES } from '../js/stage-rig.js';
import { cameraOf, projectPoint } from '../js/stage-gl.js';
import { reachOf, fitCamera, eyeOf, shotsOf, seatFor, createProps, createTrails, wayTrails, bodyPoints } from '../js/stage-view.js';
import { catWay } from '../js/stage-show.js';

const RIGS = Object.fromEntries(Object.entries(MODELS).map(([who, base]) => [who, loadRig(base).rig])); const rig = RIGS.woman;
const near = (a, b, eps, msg) => assert.ok(Math.abs(a - b) <= eps, `${msg}: ${a} vs ${b}`);
const whole = (mesh, what) => { for (let k = 0; k < mesh.nv * STRIDE; k++) if (!Number.isFinite(mesh.v[k])) assert.fail(`${what}: vertex value ${k} is not a number`); for (let k = 0; k < mesh.ni; k++) if (mesh.i[k] >= mesh.nv) assert.fail(`${what}: an index outside the mesh`); assert.ok(mesh.nv * STRIDE < mesh.v.length && mesh.ni < mesh.i.length, `${what}: the mesh is full`); };

test('Equipment: every exercise that names some gets a surface, the others none', () => {
  const seen = new Set(); const props = createProps();
  for (const [id, m] of Object.entries(MOTIONS)) {
    const mv = createMovement(rig, m); for (const k of Object.keys(m.gear || {})) seen.add(k);
    for (let i = 0; i < 4; i++) for (const swap of [false, true]) { const t = (i / 4) * mv.total; props.reset(); props.add({ m, mv, turn: -(m.turn || 0) }, poseBody(rig, mv.at(t).S), { t, swap }); assert.equal(props.mesh.nv > 0, Object.keys(m.gear || {}).length > 0, `${id}: ${props.mesh.nv} vertices`); whole(props.mesh, id); }
  }
  assert.ok(seen.size >= 5, `only ${[...seen]} – the check would prove nothing`);
});

test('The camera keeps the whole movement in the free part of the picture, for both bodies, on every screen', () => {
  const screens = [[{ x: 0, y: 0, w: 1, h: 1 }, 1.5], [{ x: 0.02, y: 0.05, w: 0.66, h: 0.8 }, 4 / 3], [{ x: 0.03, y: 0.04, w: 0.94, h: 0.5 }, 0.46]];
  for (const [who, r] of Object.entries(RIGS)) for (const [id, m] of Object.entries(MOTIONS)) {
    const mv = createMovement(r, m); const turn = -(m.turn || 0); const pts = reachOf(mv, turn, 10); const shots = shotsOf(m, pts); assert.ok(shots.length >= 2, `${id}: one place only`);
    for (const [area, aspect] of screens) for (const [yaw, pitch, zoom] of shots) {
      const { vp } = cameraOf(eyeOf(fitCamera(pts, { yaw, pitch, zoom, area, aspect })), aspect); let big = 0; let x0 = 1; let x1 = 0; let y0 = 1; let y1 = 0;
      for (const p of pts) { const q = projectPoint(vp, p); assert.ok(q.front, `${who} ${id}: behind the camera`); x0 = Math.min(x0, q.x); x1 = Math.max(x1, q.x); y0 = Math.min(y0, q.y); y1 = Math.max(y1, q.y); }
      const e = 0.012; assert.ok(x0 > area.x - e && x1 < area.x + area.w + e && y0 > area.y - e && y1 < area.y + area.h + e, `${who} ${id} from ${yaw}°: ${[x0, x1, y0, y1].map((x) => x.toFixed(2))}`);
      big = Math.max((x1 - x0) / area.w, (y1 - y0) / area.h); assert.ok(big > 0.55, `${who} ${id} from ${yaw}°: fills only ${(big * 100).toFixed(0)} %`);
    }
  }
});

test('Camera: the target lands in the middle of the picture, or where the picture is shifted to', () => {
  const cam = { eye: [1.6, 1.1, 4], target: [0.07, 0.8, -0.13], fov: 33 }; const mid = projectPoint(cameraOf(cam, 4 / 3).vp, cam.target);
  near(mid.x, 0.5, 1e-6, 'x'); near(mid.y, 0.5, 1e-6, 'y'); assert.ok(mid.front);
  const off = projectPoint(cameraOf({ ...cam, shift: [-0.3, 0.2] }, 4 / 3).vp, cam.target); near(off.x, 0.35, 1e-6, 'shifted x'); near(off.y, 0.4, 1e-6, 'shifted y');
  assert.equal(projectPoint(cameraOf(cam, 4 / 3).vp, [3.2, 1.3, 8.3]).front, false, 'a point behind the camera');
});

test('Working muscles: every name lies on the body, on the side that works', () => {
  for (const r of Object.values(RIGS)) for (const name of MUSCLE_NAMES) { const caps = heatOf(r, [`${name}:r`]); assert.ok(caps.length > 0, name); for (const c of caps) for (const x of Object.values(c).flat()) assert.ok(typeof x !== 'number' || Number.isFinite(x), `${name}: not a number`); }
  assert.notDeepEqual(heatOf(rig, ['quads:r']), heatOf(rig, ['quads:l'])); assert.deepEqual(heatOf(rig, ['quads:r'], true), heatOf(rig, ['quads:l']), 'the other side after the change');
});

test('Trails of light: along the way of hands and feet, none where nothing moves far', () => {
  const eye = [2, 1, 4]; const lines = (id) => { const mv = createMovement(rig, MOTIONS[id]); return wayTrails(mv, 0, mv.total / 2); };
  assert.ok(lines('jumping_jack').length >= 1); assert.equal(lines('plank').length, 0);
  const trails = createTrails(); for (const x of lines('jumping_jack')) trails.add(x, eye, [1, 0.5, 0.2]); assert.ok(Object.values(trails).some((v) => typeof v === 'number' && v > 0));
});

test('The cat is a whole surface in every mood, and has a place of its own beside every exercise', () => {
  const mesh = createMesh(7000, 40000);
  for (const fx of [{}, { tail: 0.5, look: [0, 110, 0], hop: 4, paw: 1, stretch: 1, blink: 1 }, { sit: 0.2, tail: -1 }]) { mesh.reset(); buildCat(mesh, [90, 0, 60], [-0.6, 0, 0.8], fx); assert.ok(mesh.nv > 2000); whole(mesh, 'cat'); }
  for (const [id, m] of Object.entries(MOTIONS)) {
    const mv = createMovement(rig, m); const turn = -(m.turn || 0); const pts = reachOf(mv, turn, 10); const spot = seatFor(pts, shotsOf(m, pts).slice(0, 2).map(([yaw, pitch, zoom]) => fitCamera(pts, { yaw, pitch, zoom, aspect: 4 / 3 })));
    for (let i = 0; i < 12; i++) for (const p of bodyPoints(rig, poseBody(rig, mv.at((i / 12) * mv.total).S))) { const a = (turn * Math.PI) / 180; const x = p[0] * Math.cos(a) + p[2] * Math.sin(a); const z = -p[0] * Math.sin(a) + p[2] * Math.cos(a); assert.ok(p[1] > 0.6 || Math.hypot(x - spot[0], z - spot[2]) > 0.14, `${id}: the cat sits in the way`); }
  }
});

test('The cat changes sides round the end of the mat – never across it, and it arrives', () => {
  const onMat = (p) => p[0] > -1.36 && p[0] < 0.88 && Math.abs(p[2]) <= 0.4;
  const walk = (from, to, way = catWay) => {
    let at = [...from]; let crossed = false;
    for (let i = 0; i < 4000; i++) { const aim = way(at, to); const d = V.sub(aim, at); const far = V.len(d); if (far < 0.007 && aim === to) return { arrived: true, crossed }; if (far > 1e-9) at = V.mad(at, d, Math.min(far, 1.05 / 60) / far); if (onMat(at)) crossed = true; }
    return { arrived: false, crossed };
  };
  for (const [from, to] of [[[0.45, 0, -1.07], [0.45, 0, 1.07]], [[0.98, 0, -0.6], [0.45, 0, 1.07]], [[0.45, 0, 1.07], [0.98, 0, -0.6]], [[0.98, 0, 0.6], [0.98, 0, -0.6]]]) { const r = walk(from, to); assert.ok(r.arrived, `from ${from} to ${to}: it never gets there`); assert.ok(!r.crossed, `from ${from} to ${to}: it walks over the mat`); }
  assert.deepEqual(catWay([0.45, 0, -1.07], [0.98, 0, -0.6]), [0.98, 0, -0.6], 'on the same side it goes straight');
  assert.ok(walk([0.45, 0, -1.07], [0.45, 0, 1.07], (at, to) => to).crossed, 'a straight line would not cross – the check would prove nothing');
});

test('The stage of the player runs on the clock of the training block: same section, same time', () => {
  for (const id of ['squat', 'side_plank', 'hip_flexor_stretch']) {
    const m = MOTIONS[id]; const plan = buildPlan(m, { reps: m.holdS ? null : 4, holdS: m.holdS ? 12 : null, sets: 2, rest: 10 }); const show = planShow(m, plan); assert.equal(show.total, plan.total);
    for (let t = 0.05; t < plan.total; t += 0.7) { const a = stateAt(plan, t); const b = stateIn(show, t); assert.equal(b.index, a.index); near(b.local, a.local, 1e-9, id); assert.equal(b.seg.side, a.seg.side); if (a.seg.kind === 'rest') assert.equal(b.anim.clip.speed, 0, 'she waits in the rest'); }
    assert.equal(stateIn(show, plan.total + 1).done, true);
    const pre = previewShow(m); assert.equal(stateIn(pre, 1e5).seg.kind, 'work', 'the preview goes on for ever');
  }
});

test('Pace: a brisk session moves quicker than written, and still on the beat', () => {
  const w = WORKOUTS[0]; const calm = buildShow(programForWorkout(w)); const brisk = buildShow({ ...programForWorkout(w), pace: 1.4 }); const cyc = (show, i) => show.segs.find((s) => s.kind === 'work' && s.i === i).cyc; let quicker = 0;
  programForWorkout(w).items.forEach((it, i) => { assert.ok(cyc(brisk, i) <= cyc(calm, i) + 1e-9, `${it.id}: brisk is slower than calm`); if (cyc(brisk, i) < cyc(calm, i) * 0.85) quicker += 1; });
  assert.ok(quicker >= 3, `only ${quicker} exercises got clearly quicker`);
  for (const s of brisk.segs) { if (s.kind !== 'work' || !s.cyc) continue; const beats = s.cyc / (60 / s.bpm); near(beats * 2, Math.round(beats * 2), 1e-6, 'a repetition lasts whole or half beats'); }
  assert.ok(showStateAt(brisk, 1).seg && cycleOf(MOTIONS.squat).length > 0);
});
