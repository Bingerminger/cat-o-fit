/* Runs in the browser of tools/motion-sheet.mjs: one row per exercise – its movement in even steps, as the stage
   shows it, with the name of the phase and the time under every step. */

import { poseBody, skinOf, turnSkin } from '/js/skeleton.js';
import { createMovement } from '/js/movement.js';
import { createStage, stageError } from '/js/stage-gl.js';
import { heatOf } from '/js/stage-rig.js';
import { reachOf, fitCamera, eyeOf, shotsOf, createProps } from '/js/stage-view.js';
import { TRAINERS, loadTrainer, linear } from '/js/trainers.js';
import { MOTIONS } from '/js/exercise-motions.js';
import { EXERCISES, categoryMeta } from '/js/exercises.js';

let on = null;
export async function sheet(ids, { who = 'blond', steps = 8, size = 240, shot = 0 } = {}) {
  const w = size; const h = Math.round(size * 0.86); const line = 20;
  if (!on || on.who !== who) { const canvas = document.createElement('canvas'); const stage = createStage(canvas); if (!stage) throw new Error(stageError()); const { model, images } = await loadTrainer(who); if (!stage.setModel(model, images)) throw new Error(stageError()); on = { who, canvas, stage, rig: model.rig }; }
  const { canvas, stage, rig } = on; stage.resize(w, h, 1);
  const out = document.createElement('canvas'); out.width = w * steps; out.height = (h + line) * ids.length; const g = out.getContext('2d'); g.fillStyle = '#12161c'; g.fillRect(0, 0, out.width, out.height); g.font = '12px system-ui'; g.fillStyle = '#eef2f6';
  ids.forEach((id, row) => {
    const m = MOTIONS[id]; const mv = createMovement(rig, m); const turn = -(m.turn || 0); const ex = EXERCISES.find((e) => e.id === id); const tone = linear(categoryMeta(ex ? ex.category : 'strength').color);
    const pts = reachOf(mv, turn); const shots = shotsOf(m, pts); const [yaw, pitch, zoom] = shots[shot % shots.length]; const cam = eyeOf(fitCamera(pts, { yaw, pitch, zoom, aspect: w / h }));
    let cx = 0; let cz = 0; for (const p of pts) { cx += p[0] / pts.length; cz += p[2] / pts.length; }
    const props = createProps(); const heat = { caps: heatOf(rig, m.muscles || []), level: 0.7 };
    for (let i = 0; i < steps; i++) {
      const t = (mv.total * i) / steps; const at = mv.at(t); const body = poseBody(rig, at.S); const { phase } = mv.phaseAt(t);
      props.reset(); props.add({ m, mv, turn }, body, { t, swap: phase.pass === 'b' });
      stage.draw({ cam, world: 'studio', tone, time: t, beat: 0, centre: [cx, 0.7, cz], reach: 1.8, meshes: [props.mesh], figures: [{ dq: turnSkin(skinOf(rig, body), turn), face: [0, 0.3], palette: TRAINERS[who].palette, heat }] });
      g.drawImage(canvas, w * i, (h + line) * row, w, h); g.fillText(`${i ? '' : `${id} · `}${t.toFixed(1)} s ${phase.label || ''}`, w * i + 6, (h + line) * row + h + 14, w - 10);
    }
  });
  return out.toDataURL('image/png');
}
