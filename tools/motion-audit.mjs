/* Checks the movements of the exercise library on a trainer's body, frame by frame:
   node --import ./test-setup.js tools/motion-audit.mjs [id,id…]
   What it looks at is what makes a movement look wrong: joints beyond their range, feet and hands that slide although they
   stand, a body in the floor or over it, a stance out of balance, jerks. `auditMotion` is used by test/movement.test.js. */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { V, Q, SIDES, sg, parseModel, poseBody, massCentre, lowOf, PARTS, angleBetween } from '../js/skeleton.js';
import { createMovement } from '../js/movement.js';

export const MODELS = { woman: 'assets/trainer/', man: 'assets/trainer-m/' };
export function loadRig(base) {
  const at = (f) => fileURLToPath(new URL(`../${base}${f}`, import.meta.url)); const b = readFileSync(at('trainer.bin'));
  return parseModel(JSON.parse(readFileSync(at('trainer.json'), 'utf8')), b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength));
}
/** What healthy joints allow (degrees). Stretches go to the end of the range, not beyond. */
export const RANGE = { knee: [-1, 153], elbow: [-1, 149], hipFlex: [-38, 142], hipSide: [-40, 88], ankleUp: 46, ankleDown: 76, wrist: 120, neck: 72, backSeg: 34 };
const DEG = 180 / Math.PI;
const asin = (x) => Math.asin(Math.max(-1, Math.min(1, x))) * DEG;
const FOLLOW = ['pelvis', 'spine4', 'head', 'calf_r', 'calf_l', 'foot_r', 'foot_l', 'farm_r', 'farm_l', 'hand_r', 'hand_l'];
const STAND = [['leg', 'foot', 'ball'], ['arm', 'palm', 'hand'], ['leg', 'knee', 'calf']];

/** Whether a limb stands still at time t: both postures around it hold it at the same place. */
function lockedAt(mv, t, part, s, kind) {
  const k = mv.knotsAt(t); const a = k[0].node.C[part][s]; const b = k[1].node.C[part][s];
  return !!a && !!b && a.kind === kind && b.kind === kind && V.dist(a.at, b.at) <= 0.006 && !k[1].air && !k[0].air;
}

export function auditMotion(rig, m, side = 'a', fps = 60) {
  const mv = createMovement(rig, m, side); const { ix } = rig; const notes = [];
  const note = (what, value, t) => { const o = notes.find((n) => n.what === what); if (!o) notes.push({ what, value, t }); else if (Math.abs(value) > Math.abs(o.value)) { o.value = value; o.t = t; } };
  // What one stands on: the floor, or the top of a box.
  const boxes = (m.gear && (m.gear.boxes || (m.gear.box ? [m.gear.box] : []))) || [];
  const under = (p) => { let h = 0; for (const [x0, x1, y, w, z = 0] of boxes) if (p[0] > x0 - 0.06 && p[0] < x1 + 0.06 && Math.abs(p[2] - z) < w + 0.06 && p[1] > y - 0.05) h = Math.max(h, y); return h; };
  for (const k of Object.keys(m.keys)) { const n = mv.node(k, 'a'); if (n.error > 0.008) note(`posture ${k} not solved (cm)`, n.error * 100, 0); }
  const n = Math.round(mv.total * fps); const dt = mv.total / n; const track = [];
  for (let i = 0; i < n; i++) {
    const t = i * dt; const { S, phase } = mv.at(t); const b = poseBody(rig, S); const src = mv.phaseAt(t).phase.src || {}; const air = !!src.air;
    const now = { P: FOLLOW.map((j) => b.P[ix[j]]), air, phase, lock: {} }; track.push(now);
    const at = mv.phaseAt(t); const still = src.hold != null || (at.k < 0.02 && !src.via) || at.k > 0.98;
    for (const s of SIDES) {
      const L = S.leg[s]; const A = S.arm[s];
      if (L.knee < RANGE.knee[0] || L.knee > RANGE.knee[1]) note(`knee ${s}`, L.knee, t);
      if (A.el < RANGE.elbow[0] || A.el > RANGE.elbow[1]) note(`elbow ${s}`, A.el, t);
      const d = Q.rot(L.hip, [0, -1, 0]); let flex = Math.atan2(d[0], -d[1]) * DEG; if (flex < -100) flex += 360; const abd = asin(d[2] * sg(s));
      if (Math.hypot(d[0], d[1]) > 0.3 && (flex < RANGE.hipFlex[0] || flex > RANGE.hipFlex[1])) note(`hip flexion ${s}`, flex, t);
      if (abd < RANGE.hipSide[0] || abd > RANGE.hipSide[1]) note(`hip sideways ${s}`, abd, t);
      const toe = Q.rot(L.ank, [1, 0, 0]); const up = asin(toe[1]); const turn = Math.atan2(toe[2] * sg(s), toe[0]) * DEG;
      if (up > RANGE.ankleUp || up < -RANGE.ankleDown) note(`ankle ${s}`, up, t);
      if (Math.abs(up) < 55 && Math.abs(turn) > 40) note(`foot twisted in the ankle ${s}`, turn, t);
      const w = angleBetween(Q.rot(A.wr, [0, -1, 0]), [0, -1, 0]); if (w > RANGE.wrist) note(`wrist ${s}`, w, t);
      const wt = Math.abs(Q.twist(A.wr, 1)); if (wt > 46) note(`hand twisted in the wrist ${s}`, wt, t);
    }
    if (Q.angle(S.hd) > RANGE.neck) note('neck', Q.angle(S.hd), t);
    for (let k = 0; k < 4; k++) if (Math.abs(S.sp[k * 3]) > RANGE.backSeg) note('back bent in one place', S.sp[k * 3], t);
    if (m.ground !== false) {
      let low = Infinity; let who = '';
      for (const p of PARTS) { if (p.startsWith('arm')) continue; const y = lowOf(rig, b, p); if (y < low) { low = y; who = p; } }
      // Fingers sink a little deeper into a soft mat than a pelvis.
      if (low < (who.startsWith('hand') ? -0.03 : -0.025)) note(`${who} in the floor (cm)`, low * 100, t);
      if (!air && !m.floats && low > 0.02) { const gap = Math.min(...SIDES.flatMap((s) => [[s, 'foot'], [`hand_${s}`, 'hand']].map(([p, j]) => lowOf(rig, b, p) - under(b.P[ix[`${j}_${s}`]])))); if (gap > 0.02) note('nothing touches the floor (cm)', gap * 100, t); }
    }
    // What stands does not slide.
    const prev = track[i - 1];
    for (const [part, kind, j] of STAND) for (const s of SIDES) {
      const id = `${kind} ${s}`; if (!lockedAt(mv, t, part, s, kind)) continue; const p = b.P[ix[`${j}_${s}`]]; now.lock[id] = p;
      if (prev && prev.phase === phase && prev.lock[id]) { const d = V.dist(p, prev.lock[id]); if (d > 0.004) note(`${id} slides (mm a frame)`, d * 1000, t); }
    }
    // The weight is over what stands.
    if (!air && !m.free && S.p[1] > 0.45 && m.ground !== false && still) {
      const pts = [];
      for (const s of SIDES) for (const [part, ...js] of [[s, 'foot', 'ball'], [`hand_${s}`, 'hand'], [`knee_${s}`, 'calf']]) { const P = js.map((j) => b.P[ix[`${j}_${s}`]]); if (lowOf(rig, b, part) - under(P[0]) < 0.03) pts.push(...P); }
      if (pts.length) {
        const c = massCentre(rig, b); const xs = pts.map((p) => p[0]); const zs = pts.map((p) => p[2]);
        const off = Math.max(Math.min(...xs) - 0.05 - c[0], c[0] - Math.max(...xs) - 0.07, Math.min(...zs) - 0.05 - c[2], c[2] - Math.max(...zs) - 0.05);
        if (off > 0.02) note('out of balance (cm)', off * 100, t);
      }
    }
  }
  let peak = 0;
  for (let i = 0; i < n; i++) {
    const a = track[(i + n - 2) % n]; const b = track[i]; const c = track[(i + 2) % n]; const air = a.air || b.air || c.air;
    FOLLOW.forEach((j, k) => {
      const acc = Math.hypot(...[0, 1, 2].map((q) => (a.P[k][q] - 2 * b.P[k][q] + c.P[k][q]) / (4 * dt * dt)));
      if (!air) peak = Math.max(peak, acc); if (acc > (air ? 300 : /^(calf|foot)/.test(j) ? 110 : 78)) note(`${j} jerks (m/s²)`, acc, i * dt);
    });
  }
  return { notes, peak };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const { MOTIONS } = await import('../js/exercise-motions.js'); const pick = process.argv[2] ? process.argv[2].split(',') : Object.keys(MOTIONS); let bad = 0;
  for (const [who, base] of Object.entries(MODELS)) {
    const { rig } = loadRig(base);
    for (const id of pick) {
      let a; try { a = auditMotion(rig, MOTIONS[id]); } catch (e) { console.log(who, id, 'ERROR', e.message); bad++; continue; }
      if (a.notes.length) { bad++; console.log(who, id, a.notes.map((x) => `${x.what} ${x.value.toFixed(1)} @${x.t.toFixed(2)}`).join(' · ')); }
    }
  }
  console.log(bad ? `${bad} with notes` : `${pick.length} exercises on ${Object.keys(MODELS).length} bodies: clean`);
}
