/* Runs in the browser of tools/render-exercise-art.mjs: one still picture per exercise and trainer – the start of the
   movement as a ghost, its goal in full, the way between them as a trail of light, on a transparent ground. */

import { V, poseBody, skinOf } from '/js/skeleton.js';
import { createMovement } from '/js/movement.js';
import { turnNode } from '/js/posture.js';
import { createStage, stageError } from '/js/stage-gl.js';
import { heatOf } from '/js/stage-rig.js';
import { reachOf, bodyPoints, fitCamera, eyeOf, shotsOf, createProps, createTrails, wayTrails } from '/js/stage-view.js';
import { TRAINERS, loadTrainer, linear } from '/js/trainers.js';
import { MOTIONS } from '/js/exercise-motions.js';
import { EXERCISES, categoryMeta } from '/js/exercises.js';

/** Which two postures stand for a movement: where it starts and where it is furthest from there. */
export function endsOf(mv, rig) {
  const { m, cycle } = mv; if (m.pic) return { from: m.pic[0], to: m.pic[1] };
  const P = (name) => poseBody(rig, mv.node(name, 'a').S).P; const a = P(m.start); let best = null; let far = 0;
  for (const p of cycle) { if (p.pass !== 'a' || p.to === m.start) continue; const b = P(p.to); let d = 0; for (const j of ['hand_r', 'hand_l', 'foot_r', 'foot_l', 'pelvis', 'head', 'calf_r', 'calf_l']) d += V.dist(a[rig.ix[j]], b[rig.ix[j]]); if (d > far) { far = d; best = p.to; } }
  return { from: best && far > 0.25 ? m.start : null, to: best || m.start };
}
const stages = {};
async function stageFor(who, w, h) {
  if (!stages[who]) { const canvas = document.createElement('canvas'); const stage = createStage(canvas, { clear: true }); if (!stage) throw new Error(stageError()); const { model, images } = await loadTrainer(who); if (!stage.setModel(model, images)) throw new Error(stageError()); stages[who] = { canvas, stage, rig: model.rig }; }
  stages[who].stage.resize(w, h, 2); return stages[who];
}
export async function picture(id, who, { w = 432, h = 288, quality = 0.8, data = true } = {}) {
  const m = MOTIONS[id]; const { canvas, stage, rig } = await stageFor(who, w, h); const mv = createMovement(rig, m); const turn = -(m.turn || 0); const ex = EXERCISES.find((e) => e.id === id); const tone = linear(categoryMeta(ex ? ex.category : 'strength').color);
  const { from, to } = endsOf(mv, rig); const node = (name) => { const n = mv.node(name, 'a'); return poseBody(rig, turn ? turnNode(n, turn).S : n.S); };
  const end = node(to); const start = from ? node(from) : null; const own = poseBody(rig, mv.node(to, 'a').S);
  // Air between the postures, the equipment too.
  const gearPts = reachOf({ ...mv, rig, m, total: 0, cycle: [], introTotal: 0, at: () => mv.at(0) }, turn, 0); const pts = [...bodyPoints(rig, end), ...(start ? bodyPoints(rig, start) : []), ...gearPts];
  const [yaw, pitch, zoom] = shotsOf(m, reachOf(mv, turn, 8))[0]; const cam = eyeOf(fitCamera(pts, { yaw, pitch, zoom: zoom * 1.0, aspect: w / h })); const trails = createTrails();
  if (start) { let t1 = 0; let t = 0; for (const p of mv.cycle) { if (p.pass === 'a' && p.to === to && !t1) t1 = t + p.dur; t += p.dur; } let t0 = 0; t = 0; for (const p of mv.cycle) { t += p.dur; if (t < t1 - 1e-6 && p.to === from) t0 = t; } for (const x of wayTrails(mv, t0, t1, turn)) trails.add(x, cam.eye, tone); }
  const props = createProps(); props.add({ m, mv, turn }, own, {}); let cx = 0; let cz = 0; for (const p of pts) { cx += p[0] / pts.length; cz += p[2] / pts.length; }
  stage.draw({ cam, tone, time: 0, beat: 0, centre: [cx, 0.7, cz], reach: 1.8, meshes: [props.mesh], trail: trails, figures: [...(start ? [{ dq: skinOf(rig, start), face: [0, 0.4], palette: TRAINERS[who].palette, ghost: 0.3 }] : []), { dq: skinOf(rig, end), face: [0, 0.6], palette: TRAINERS[who].palette, heat: { caps: heatOf(rig, m.muscles || []), level: 0.85 } }] });
  const out = document.createElement('canvas'); out.width = w; out.height = h; const g = out.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(canvas, 0, 0, w, h); return data ? out.toDataURL('image/webp', quality) : out;
}
