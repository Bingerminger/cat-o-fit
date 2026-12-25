/* =========================================================================
   movement.js — from postures to movement (pure logic, DOM-free).

   A movement is a row of solved postures (posture.js) with times. Between them the
   body moves the way bodies do:

   • every joint starts and stops softly, and what lies on the way is passed without
     a stop (quintic curves through all postures, no corners in the speed);
   • what stands on the floor stays there: feet, knees, elbows, hands are held by
     inverse kinematics; a foot that goes elsewhere is lifted and rolls off;
   • the hips follow the bend of the knees, not the other way round – so nobody
     snaps out of a squat;
   • in a jump the body flies: legs push until they are long, the heel comes up,
     the foot leaves the floor, gravity does the rest;
   • arms, hands and head come a moment after the trunk that swings them.

   Everything depends only on the time – pause, jumps and slow motion just work.
   ========================================================================= */

import { V, Q, RAD, clamp, mix, ramp, sg, SIDES, newState, poseBody, hipAt, reachArm, setHand, lowOf, reachOf, edgeOf } from './skeleton.js';
import { solvePosture, plant, KNEE_R, ELBOW_DIR, footStand, mirrorNode, trunkOf, freeArm, freeLeg } from './posture.js';
import { cycleOf, introOf } from './motion-timeline.js';

/* ------------------------------ A posture as a row of numbers ------------------------------ */

const LEG = { r: 23, l: 33 }; const ARM = { r: 43, l: 58 }; const N = 73;
/** Where the quaternions lie in the row. */
const QUATS = [3, 19, ...SIDES.flatMap((s) => [LEG[s], LEG[s] + 5, ARM[s] + 2, ARM[s] + 8])];
function flat(S) {
  const a = new Float64Array(N); a.set(S.p, 0); a.set(S.q, 3); a.set(S.sp, 7); a.set(S.hd, 19);
  for (const s of SIDES) {
    const L = S.leg[s]; const o = LEG[s]; a.set(L.hip, o); a[o + 4] = L.knee; a.set(L.ank, o + 5); a[o + 9] = L.toe;
    const A = S.arm[s]; const p = ARM[s]; a.set(A.cl, p); a.set(A.sh, p + 2); a[p + 6] = A.el; a[p + 7] = A.pr; a.set(A.wr, p + 8); a.set(A.fi, p + 12);
  }
  return a;
}
const quat = (a, o) => Q.norm([a[o], a[o + 1], a[o + 2], a[o + 3]]);
function unflat(a, S) {
  S.p = [a[0], a[1], a[2]]; S.q = quat(a, 3); S.sp = Array.from(a.subarray(7, 19)); S.hd = quat(a, 19);
  for (const s of SIDES) {
    const o = LEG[s]; const p = ARM[s];
    S.leg[s] = { hip: quat(a, o), knee: a[o + 4], ank: quat(a, o + 5), toe: a[o + 9] };
    S.arm[s] = { cl: [a[p], a[p + 1]], sh: quat(a, p + 2), el: Math.max(0, a[p + 6]), pr: a[p + 7], wr: quat(a, p + 8), fi: [a[p + 12], a[p + 13], a[p + 14]] };
  }
  return S;
}

/* ------------------------------ Curves ------------------------------ */

const bell = (k, a, b) => { const x = clamp((k - a) / (b - a), 0, 1); return Math.sin(x * Math.PI) ** 2; };
const s5 = (k) => { const x = clamp(k, 0, 1); return x * x * x * (10 - 15 * x + 6 * x * x); };

/** A row of postures with times: `knots` = [{ t, node, to: phase that leads to it }]. `loop`: the last knot is the first of the next round. */
function track(knots, loop) {
  const n = knots.length; const rows = knots.map((k) => flat(k.node.S));
  // Quaternions have two signs for the same turn: keep to the nearer one.
  for (let i = 1; i < n; i++) for (const o of QUATS) { let d = 0; for (let k = 0; k < 4; k++) d += rows[i][o + k] * rows[i - 1][o + k]; if (d < 0) for (let k = 0; k < 4; k++) rows[i][o + k] *= -1; }
  const T = knots.map((k) => k.t); const tan = rows.map(() => new Float64Array(N));
  const slope = (i, c) => (rows[i + 1][c] - rows[i][c]) / Math.max(1e-3, T[i + 1] - T[i]);
  for (let i = 0; i < n; i++) {
    if ((i === 0 || i === n - 1) && !loop) continue;
    const a = i === 0 ? n - 2 : i - 1; const b = i === n - 1 ? 0 : i; const ha = T[a + 1] - T[a]; const hb = T[b + 1] - T[b];
    for (let c = 0; c < N; c++) {
      const d0 = slope(a, c); const d1 = slope(b, c);
      if (d0 * d1 <= 0) continue;
      const w1 = 2 * hb + ha; const w2 = hb + 2 * ha; tan[i][c] = (w1 + w2) / (w1 / d0 + w2 / d1);
    }
  }
  // Round the corner of a loop a quaternion may arrive with the other sign: then its speed has it, too – such corners stand still instead.
  if (loop && n > 1) for (const o of QUATS) { let d = 0; for (let k = 0; k < 4; k++) d += rows[0][o + k] * rows[n - 1][o + k]; if (d < 0) for (let k = 0; k < 4; k++) { tan[0][o + k] = 0; tan[n - 1][o + k] = 0; } }
  return { knots, rows, tan, T, loop, total: T[n - 1] - T[0] };
}
const place = (tr, t) => { let x = t; if (tr.loop && tr.total > 0) x = tr.T[0] + ((((t - tr.T[0]) % tr.total) + tr.total) % tr.total); else x = clamp(t, tr.T[0], tr.T[tr.T.length - 1]); let i = 0; while (i < tr.T.length - 2 && x >= tr.T[i + 1]) i++; return { i, h: Math.max(1e-3, tr.T[i + 1] - tr.T[i]), k: clamp((x - tr.T[i]) / Math.max(1e-3, tr.T[i + 1] - tr.T[i]), 0, 1) }; };
/** How a phase uses its time: 'out' starts with force and arrives gently, 'in' the other way round. */
const paced = (k, pace) => (pace ? (pace > 0 ? 1 - (1 - k) ** (1 + pace) : k ** (1 - pace)) : k);
/** Values of the row from channel a to b at time t. */
function sample(tr, t, out, a = 0, b = N) {
  const { i, h, k: k0 } = place(tr, t); const pace = tr.knots[i + 1].pace || 0; const k = paced(k0, pace);
  const k3 = k * k * k; const h01 = k3 * (10 - 15 * k + 6 * k * k); const h10 = k - 6 * k3 + 8 * k3 * k - 3 * k3 * k * k; const h11 = -4 * k3 + 7 * k3 * k - 3 * k3 * k * k;
  const A = tr.rows[i], B = tr.rows[i + 1], X = tr.tan[i], Y = tr.tan[i + 1];
  for (let c = a; c < b; c++) out[c] = A[c] + (B[c] - A[c]) * h01 + (X[c] * h10 + Y[c] * h11) * h;
  return out;
}

/* ------------------------------ Contacts on the way ------------------------------ */

const near = (a, b) => V.dist(a.at, b.at) < (a.kind === 'foot' ? 0.025 : 0.012) && Math.abs((a.world || 0) - (b.world || 0)) < 1;
const lerpC = (a, b, k) => { const o = { ...b }; for (const n of ['out', 'heel', 'toes', 'knee', 'shin', 'yaw', 'world', 'pitch']) if (typeof a[n] === 'number' || typeof b[n] === 'number') o[n] = mix(a[n] || 0, b[n] || 0, k); if (Array.isArray(a.knee)) o.knee = V.lerp(a.knee, b.knee, k); o.at = V.lerp(a.at, b.at, k); if (a.elbow || b.elbow) o.elbow = V.lerp(a.elbow || ELBOW_DIR[a.kind], b.elbow || ELBOW_DIR[b.kind], k); if (a.scap || b.scap) o.scap = [0, 1].map((i) => mix((a.scap || [0, 0])[i], (b.scap || [0, 0])[i], k)); return o; };
/** A foot, a hand on its way to another place: lifted, rolled off, put down. */
function stepC(a, b, k0, opt) {
  const k = s5(clamp((k0 - 0.04) / 0.92, 0, 1)); const c = lerpC(a, b, k); const way = V.sub(b.at, a.at); const far = Math.hypot(way[0], way[2]);
  if (opt.slide) return c;
  const lift = opt.lift != null ? opt.lift : a.kind === 'foot' ? Math.min(0.13, 0.035 + 0.16 * far) : Math.min(0.09, 0.02 + 0.12 * far);
  const up = Math.sin(Math.PI * clamp((k0 - 0.04) / 0.92, 0, 1)); c.at = [c.at[0], c.at[1] + lift * up * up + Math.max(0, way[1]) * (s5(clamp(k0 * 1.6, 0, 1)) - k) + Math.min(0, way[1]) * (s5(clamp(k0 * 1.6 - 0.6, 0, 1)) - k), c.at[2]];
  if (a.kind === 'foot') {
    const f = Q.rot(Q.y(c.world || 0), [1, 0, 0]); const fwd = far > 0.12 ? clamp((way[0] * f[0] + way[2] * f[2]) / 0.3, -1, 1) : 0;
    c.heel += fwd > 0 ? 38 * fwd * bell(k0, 0, 0.6) : -34 * fwd * bell(k0, 0.35, 1); c.toes += fwd > 0 ? 14 * fwd * bell(k0, 0.55, 1.08) : 0;
    // Both feet jump back or in from the hands: the toes hang while they fly.
    if (Math.max(a.heel, b.heel) > 50) c.heel += 24 * bell(k0, 0, 1);
    c.heel = Math.min(c.heel, 82);
    if (c.toes > 0 && c.heel > 0) { const m = Math.min(c.toes, c.heel); c.toes -= m; c.heel -= m; }
  }
  return c;
}

const blendLimb = (a, b, k) => { const o = {}; for (const n of Object.keys(b)) { const x = a[n]; const y = b[n]; o[n] = Array.isArray(y) ? (y.length === 4 ? Q.slerp(x, y, k) : y.map((v, i) => mix(x[i], v, k))) : mix(x, y, k); } return o; };
const copyLimb = (a) => Object.fromEntries(Object.entries(a).map(([k, v]) => [k, Array.isArray(v) ? [...v] : v]));

/* ------------------------------ The movement ------------------------------ */

const G = 9.81;
/** Height over the floor (metres) in which a foot that has left it goes from the stretched leg into the posture of the flight. */
const LOOSE = 0.15;
/** How long the parts of the body run behind the trunk (seconds). */
const LAG = { arm: 0.035, hand: 0.06, head: 0.03 };

/**
 * A path through solved postures. `knots`: [{ t, node, air?, pace?, slide?, lift? }] – the options belong to the way that leads to
 * the knot. `opt`: loop, pair (both hands hold one thing), ground (false: hangs, no floor).
 * Returns { total, at(t, life) → { S, C } }.
 */
export function createPath(rig, knots, opt = {}) {
  const tr = track(knots, !!opt.loop); const buf = new Float64Array(N); const S = newState();
  /** Height of the hips in the air: it leaves the floor with the speed that gravity takes away up to the top. */
  function flight(i, k, h) {
    const A = knots[i]; const B = knots[i + 1]; const up = B.node.S.p[1] > A.node.S.p[1]; const y0 = up ? A.node.S.p[1] : B.node.S.p[1]; const top = up ? B.node.S.p[1] : A.node.S.p[1];
    const base = up ? A : B; const under = Math.min(...SIDES.map((s) => (base.node.C.leg[s] ? base.node.C.leg[s].at[1] : 0)));
    const off = (opt.off || 0.97) + under; if (top <= off + 0.004) return null;
    // Time to the top as seen from there; the push fills the rest of the phase.
    const tau = (up ? 1 - k : k) * h; let fly = Math.sqrt(2 * (top - off) / G); let g = G; const most = h * 0.72; if (fly > most) { fly = most; g = 2 * (top - off) / (fly * fly); }
    // `free`: how far a leg has let go of the floor – it leaves stretched and takes its time to fold, and is stretched again before it lands.
    const free = ramp(fly - tau, 0, Math.min(0.24, fly * 0.95));
    if (tau <= fly) return { y: top - 0.5 * g * tau * tau, free, up };
    const d = h - fly; const x = clamp((h - tau) / d, 0, 1); const v = g * fly * d; const x2 = x * x; const x3 = x2 * x;
    return { y: y0 + (off - y0) * (3 * x2 - 2 * x3) + v * (x3 - x2), free, up };
  }

  function at(t, life = null) {
    const { i, h, k } = place(tr, t); const A = knots[i].node; const B = knots[i + 1].node; const o = knots[i + 1]; const pk = paced(k, o.pace || 0);
    sample(tr, t, buf, 0, 43); sample(tr, t - LAG.head, buf, 19, 23);
    for (const s of SIDES) { const p = ARM[s]; const free = !A.C.arm[s] && !B.C.arm[s] && !opt.pair; sample(tr, free ? t - LAG.arm : t, buf, p, p + 8); sample(tr, free ? t - LAG.hand : t, buf, p + 8, p + 15); }
    unflat(buf, S);
    const flying = o.air || knots[i].air; const air = flying ? flight(i, k, h) : null; if (air) S.p[1] = air.y;
    if (life) breathe(S, life);

    // What every limb does on this stretch.
    const plan = { leg: {}, arm: {} }; const e = s5(pk);
    for (const part of ['leg', 'arm']) for (const s of SIDES) {
      const a = A.C[part][s]; const b = B.C[part][s]; let p = null;
      if (a && b && a.kind === b.kind) p = near(a, b) ? { c: lerpC(a, b, e), w: 1, lock: true, a, b } : flying && part === 'leg' ? { from: a, to: b } : { c: stepC(a, b, pk, o), w: 1 };
      else if (a || b) p = { from: a, to: b };
      plan[part][s] = p;
    }

    // The hips: as high as the bend of the standing knees says, and never out of reach of what stands.
    if (!flying) {
      let sum = 0; let y = 0; let trust = 0;
      for (const s of SIDES) {
        const p = plan.leg[s]; if (!p || !p.lock || p.c.kind !== 'foot') continue;
        const g = footStand(rig, p.c, s); const hip = hipAt(rig, S, s); const d = V.sub(hip, g.ankle); const side = Math.hypot(d[0], d[2]); const len = reachOf(rig.thigh, rig.calf, S.leg[s].knee); const up = d[1] / V.len(d);
        const w = ramp(up, 0.62, 0.88); if (len <= side || w <= 0) continue; sum += w; trust = Math.max(trust, w); y += w * (g.ankle[1] + Math.sqrt(len * len - side * side) - hip[1]);
      }
      if (sum > 0) S.p[1] += (y / sum) * trust;
    }
    for (let n = 0; n < 7; n++) {
      let worst = 0;
      for (const s of SIDES) {
        const p = plan.leg[s]; if (!p || !p.c || p.c.kind !== 'foot' || flying) continue;
        const g = footStand(rig, p.c, s); const hip = hipAt(rig, S, s); const d = V.sub(g.ankle, hip); const over = V.len(d) - (rig.thigh + rig.calf) * 0.99985;
        // What stands decides; a foot on its way may pull a little at first, no more.
        if (over > 1e-5 && (p.lock || n < 2)) { S.p = V.mad(S.p, V.norm(d), over * (p.lock ? 0.8 : 0.4)); worst = Math.max(worst, over); }
      }
      if (worst < 1e-4 && n > 1) break;
    }

    // Who kneels turns about the knee: the hips keep the length of the thigh.
    if (!flying) {
      const pull = [];
      for (const s of SIDES) { const p = plan.leg[s]; if (!p || !p.lock || p.c.kind !== 'knee') continue; const d = V.sub(hipAt(rig, S, s), [p.c.at[0], p.c.at[1] + KNEE_R, p.c.at[2]]); pull.push(V.mul(V.norm(d), rig.thigh - V.len(d))); }
      if (pull.length) S.p = V.add(S.p, V.mul(pull.reduce((a, b) => V.add(a, b)), 1 / pull.length));
    }

    // Free knees stay over the floor: getting down onto the belly, the hips come down last.
    if (!flying && S.p[1] < 0.5) { let low = 0; for (const s of SIDES) { const p = plan.leg[s]; if (p && p.lock) continue; low = Math.min(low, hipAt(rig, S, s)[1] + Q.rot(Q.mul(S.q, S.leg[s].hip), [0, -rig.thigh, 0])[1] - KNEE_R); } S.p[1] -= low * 0.92; }

    let trunk = trunkOf(rig, S);
    // Arms that carry: the shoulders come to them, too.
    for (let n = 0; n < 3; n++) {
      let moved = false;
      for (const s of SIDES) {
        const p = plan.arm[s]; if (!p || !p.lock || p.c.kind === 'elbow') continue;
        const keep = copyLimb(S.arm[s]); const gap = plant(rig, S, s, p.c, trunk); S.arm[s] = keep;
        if (gap > 5e-4) { const sh = trunk.P[rig.ix[`uarm_${s}`]]; S.p = V.mad(S.p, V.norm(V.sub(p.c.at, sh)), gap * 0.6); moved = true; }
      }
      if (!moved) break; trunk = trunkOf(rig, S);
    }

    for (const part of ['leg', 'arm']) for (const s of SIDES) {
      const p = plan[part][s]; if (!p) continue;
      if (p.c) { const free = copyLimb(S[part][s]); const gap = plant(rig, S, s, flying && part === 'leg' ? { ...p.c, roll: true } : p.c, trunk); if (flying && part === 'leg') { const w = ramp(gap, 0, LOOSE); if (w > 0) S[part][s] = blendLimb(S[part][s], free, w); } else if (part === 'arm' && p.lock && p.c.kind === 'palm') S.arm[s].fi = free.fi[0] < 0.2 ? S.arm[s].fi : free.fi;
        // On its way a hand hangs from the wrist and a foot does not pull up further than an ankle goes.
        if (!p.lock && p.c.kind === 'palm') S.arm[s].wr = Q.slerp(S.arm[s].wr, Q.id(), 0.6 * bell(k, -0.12, 1.02));
        if (!p.lock && p.c.kind === 'foot') { const over = -pointed(S.leg[s].ank) - 30; if (over > 0) S.leg[s].ank = Q.mul(Q.z(-over * bell(k, 0, 1) ** 0.5), S.leg[s].ank); }
        continue; }
      // From a hold into the air, or down onto one: the limb lets go bit by bit.
      const free = copyLimb(S[part][s]); let out = free; const towards = part === 'leg' && !flying ? Q.rot(Q.mul(S.q, free.hip), [1, 0, 0]) : null;
      for (const [c, w0] of [[p.from, 1 - ramp(k, 0.02, part === 'leg' ? 0.42 : 0.5)], [p.to, ramp(k, part === 'leg' ? 0.6 : 0.5, 0.98)]]) {
        if (!c) continue; let w = w0;
        const rolled = c.kind === 'foot' ? { ...c, roll: true, heel: c.heel + (flying || c.toes ? 0 : 34 * (1 - w0) * (c === p.from ? 1 : 0.6)), ...(towards ? { towards, share: s5(1 - w0) } : {}) } : c;
        if (w0 <= 0 && !flying) continue;
        S[part][s] = copyLimb(free); const gap = plant(rig, S, s, rolled, trunk);
        if (air && part === 'leg' && (c === p.from) === air.up) w = (1 - air.free) * (1 - ramp(pointed(S.leg[s].ank), 55, 85)); else if (flying && part === 'leg') w = (1 - ramp(gap, 0, LOOSE)) * (c === p.to ? ramp(k, 0.3, 0.62) : 1 - ramp(k, 0.72, 0.97)) * (1 - ramp(pointed(S.leg[s].ank), 50, 80)); else if (gap > 0) w *= 1 - ramp(gap, 0.0, 0.12);
        out = blendLimb(out, S[part][s], w);
      }
      S[part][s] = out;
    }
    // A hand that rests on the body goes with it.
    let whole = null; const body = () => (whole ||= poseBody(rig, S));
    for (const [part, set] of [['leg', freeLeg], ['arm', freeArm]]) for (const s of SIDES) {
      const a = A.keep && A.keep[part][s]; const b = B.keep && B.keep[part][s]; if (a && b && same(a, b)) { set(rig, S, s, a, trunk, body); whole = null; }
    }
    if (opt.pair) pairHands(A, B, e, trunk);
    if (opt.ground !== false) keepUp(plan, trunk);
    return { S, phase: i, k };
  }
  /** Both hands on one thing: they keep the distance they have on it. */
  function pairHands(A, B, e, trunk) {
    const b = poseBody(rig, S); const at = (s) => V.add(b.P[rig.ix[`hand_${s}`]], Q.rot(b.F[rig.ix[`hand_${s}`]], [0, -rig.palm, 0])); const r = at('r'); const l = at('l');
    const half = mix(pairGap(rig, A), pairGap(rig, B), e) / 2; const mid = V.lerp(l, r, 0.5); const across = Q.rot(trunk.chest, [0, 0, 1]);
    for (const s of SIDES) {
      const j = rig.ix[`hand_${s}`]; const f = b.F[j]; const sh = b.P[rig.ix[`uarm_${s}`]]; const from = V.sub(s === 'r' ? r : l, sh); const to = V.sub(V.mad(mid, across, half * sg(s)), sh);
      // The whole arm swings a little in the shoulder; the elbow stays as it is.
      const c = Q.inv(trunk.chest); S.arm[s].sh = Q.mul(Q.mul(Q.mul(c, Q.arc(V.norm(from), V.norm(to))), trunk.chest), S.arm[s].sh); setHand(rig, S, s, f, trunk);
    }
  }
  /** Nothing goes through the floor: free feet are lifted over it, a body that lies is laid onto it. */
  function keepUp(plan, trunk) {
    let b = poseBody(rig, S); let again = false;
    for (const s of SIDES) {
      const p = plan.leg[s]; if (p && p.lock) continue; const low = lowOf(rig, b, s); if (low >= -0.002) continue;
      const L = S.leg[s]; const f = b.F[rig.ix[`foot_${s}`]]; const ankle = V.add(b.P[rig.ix[`foot_${s}`]], [0, -low, 0]); 
      const keepToe = L.toe; plantAnkle(rig, S, s, ankle, Q.rot(b.F[rig.ix[`thigh_${s}`]], [1, 0, 0]), f); S.leg[s].toe = keepToe; again = true;
    }
    for (const s of SIDES) {
      const p = plan.arm[s]; if (p && p.lock) continue; const low = lowOf(rig, b, `hand_${s}`); if (low >= -0.004) continue;
      const j = rig.ix[`hand_${s}`]; const f = b.F[j]; const up = Q.rot(b.F[rig.ix[`farm_${s}`]], [-1, 0, 0]);
      reachArm(rig, S, s, V.add(b.P[j], [0, -low, 0]), up, trunk); setHand(rig, S, s, f, trunk); again = true;
    }
    if (again) b = poseBody(rig, S);
    if (S.p[1] < 0.45) { let low = 0; for (const part of ['pelvis', 'chest']) low = Math.min(low, edgeOf(rig, b, part) + 0.012); if (low < 0) S.p[1] -= low * 0.85; }
  }
  return { total: tr.total, start: tr.T[0], at, knots, around: (t) => { const { i } = place(tr, t); return [knots[i], knots[i + 1]]; } };
}
/** How far a foot is stretched away from the shin (degrees). */
const pointed = (ank) => -Math.asin(clamp(Q.rot(ank, [1, 0, 0])[1], -1, 1)) / RAD;
const same = (a, b) => a === b || JSON.stringify(a) === JSON.stringify(b);
const pairGap = (rig, n) => { if (n.gap == null) { const b = poseBody(rig, n.S); const at = (s) => V.add(b.P[rig.ix[`hand_${s}`]], Q.rot(b.F[rig.ix[`hand_${s}`]], [0, -rig.palm, 0])); n.gap = V.dist(at('r'), at('l')); } return n.gap; };
function plantAnkle(rig, S, s, ankle, pole, f) {
  const hip = hipAt(rig, S, s); const d = V.sub(ankle, hip); const L = V.len(d); const u = V.mul(d, 1 / L); const r = clamp(L, reachOf(rig.thigh, rig.calf, 150), rig.thigh + rig.calf - 1e-5);
  const a = Math.acos(clamp((rig.thigh ** 2 + r * r - rig.calf ** 2) / (2 * rig.thigh * r), -1, 1)); const X = V.perp(pole, u, Q.rot(S.q, [1, 0, 0]));
  const dir = V.add(V.mul(u, Math.cos(a)), V.mul(X, Math.sin(a))); const Y = V.mul(dir, -1); const Xt = V.perp(X, Y, X);
  S.leg[s].hip = Q.mul(Q.inv(S.q), Q.axes(Xt, Y, V.cross(Xt, Y))); S.leg[s].knee = 180 - Math.acos(clamp((rig.thigh ** 2 + rig.calf ** 2 - r * r) / (2 * rig.thigh * rig.calf), -1, 1)) / RAD;
  const shin = Q.mul(Q.mul(S.q, S.leg[s].hip), Q.z(-S.leg[s].knee)); S.leg[s].ank = Q.mul(Q.inv(shin), f);
}
/** Life in a body that holds still: the chest widens, the weight wanders, the hands are never quite quiet. life = { t, breath 0…1, sway 0…1, look?, weight? } */
function breathe(S, life) {
  const b = (life.breath || 0) - 0.4; S.sp[6] -= 1.1 * b; S.sp[9] -= 1.5 * b; const w = life.sway || 0; const t = life.t || 0;
  for (const s of SIDES) { S.arm[s].cl[0] += 1.8 * b; }
  if (w > 0) { S.p[2] += 0.011 * w * Math.sin(t * 0.83); S.p[0] += 0.004 * w * Math.sin(t * 0.61 + 1); S.sp[1] -= 1.1 * w * Math.sin(t * 0.83); S.sp[4] -= 0.9 * w * Math.sin(t * 0.83 - 0.3); S.sp[11] += 1.6 * w * Math.sin(t * 0.47); for (const s of SIDES) S.arm[s].sh = Q.mul(S.arm[s].sh, Q.z(1.6 * w * Math.sin(t * 0.83 + sg(s) * 0.7))); }
}

/* ------------------------------ An exercise ------------------------------ */

/** Pace of a phase: pushing starts with force, letting down is even. */
const PACE = { aus: 0.22, ein: 0 };

/**
 * The movement of an exercise on a rig. `m`: { keys (words of postures), seq, start, sides, intro } from exercise-motions.js.
 * `side`: 'a' or 'b' for exercises done one side at a time; `cycle`: the phases of a repetition at another tempo (show-program.js retime()).
 */
export function createMovement(rig, m, side = 'a', { cycle: own = null } = {}) {
  const solved = new Map();
  /** A posture of the exercise by name, solved for this body; pass b is the other side. */
  function node(name, pass = side) {
    const id = `${name}|${pass}`;
    if (!solved.has(id)) {
      if (pass === 'b') solved.set(id, mirrorNode(node(name, 'a')));
      else { const words = m.keys[name]; if (!words) throw new Error(`Posture “${name}” is missing`); solved.set(id, solvePosture(rig, words)); }
    }
    return solved.get(id);
  }
  function knotsOf(list) {
    const out = [{ t: 0, node: node(list[0].from, list[0].pass) }]; let t = 0;
    for (const p of list) {
      const ph = p.src || {}; const o = { air: ph.air, slide: ph.slide, lift: ph.lift, pace: ph.pace != null ? ph.pace : PACE[p.breath] || 0 };
      const via = Object.entries(ph.via || {}).sort((a, b) => a[1] - b[1]);
      for (const [name, k] of via) out.push({ t: t + p.dur * k, node: node(name, p.pass), ...o, pace: 0 });
      t += p.dur; out.push({ t, node: node(p.to, p.pass), ...o, ...(via.length ? { pace: 0 } : {}) });
    }
    return out;
  }
  const opt = { pair: !!(m.gear && m.gear.hold && m.gear.hold.both) || !!m.pair, ground: m.ground !== false, off: m.off };
  const cycle = own || cycleOf(m, side); const intro = introOf(m, side);
  const loop = createPath(rig, knotsOf(cycle), { ...opt, loop: true }); const lead = intro.length ? createPath(rig, knotsOf(intro), opt) : null;
  return {
    m, rig, side, cycle, intro, total: loop.total, node,
    /** The body at a time of the cycle (seconds). */
    at: (t, life) => loop.at(t, life),
    /** The body on the way into the start position. */
    introAt: (t, life) => (lead ? lead.at(t, life) : loop.at(0, life)), introTotal: lead ? lead.total : 0,
    /** The two postures a time lies between (for checks). */
    knotsAt: (t) => loop.around(t),
    startNode: () => node(m.start, cycle.length ? cycle[0].pass : side),
    phaseAt(t) { let r = ((t % loop.total) + loop.total) % loop.total; for (let i = 0; i < cycle.length; i++) { if (r < cycle[i].dur || i === cycle.length - 1) return { phase: cycle[i], index: i, k: clamp(r / cycle[i].dur, 0, 1) }; r -= cycle[i].dur; } return null; },
    /** How hard the muscles work (0…1), softly over the borders of the phases. */
    effort(t) { let sum = 0; for (const d of [-0.24, -0.12, 0, 0.12, 0.24]) { const p = this.phaseAt(t + d); sum += effortOf(p.phase); } return sum / 5; },
  };
}
const effortOf = (p) => (p.breath === 'aus' ? 1 : p.breath === 'ein' ? 0.62 : p.breath === 'steady' ? 0.85 : p.breath === 'calm' ? 0.5 : p.hold ? 0.55 : 0.5);

/* ------------------------------ What a movement takes up ------------------------------ */

/** The space an exercise needs: { lo, hi } over a whole cycle (metres), from the joints with some flesh round them. */
export function spaceOf(mv, { turn = 0, steps = 24 } = {}) {
  const lo = [Infinity, 0, Infinity]; const hi = [-Infinity, -Infinity, -Infinity]; const { rig } = mv; const { ix } = rig; const q = Q.y(turn);
  const tips = ['head', 'hand_r', 'hand_l', 'farm_r', 'farm_l', 'uarm_r', 'uarm_l', 'ball_r', 'ball_l', 'foot_r', 'foot_l', 'calf_r', 'calf_l', 'pelvis', 'spine4'];
  for (let i = 0; i < steps; i++) {
    const b = poseBody(rig, mv.at((i / steps) * mv.total).S);
    for (const n of tips) { const r = n === 'head' ? 0.2 : n.startsWith('hand') ? 0.17 : 0.09; const p = turn ? Q.rot(q, b.P[ix[n]]) : b.P[ix[n]]; for (let a = 0; a < 3; a++) { lo[a] = Math.min(lo[a], p[a] - r); hi[a] = Math.max(hi[a], p[a] + r); } }
  }
  for (const p of mv.cycle) if (p.src && p.src.toss) hi[1] = Math.max(hi[1], p.src.toss[1] + 0.15);
  lo[1] = Math.max(0, Math.min(lo[1], 0)); return { lo, hi };
}
