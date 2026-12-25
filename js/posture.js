/* =========================================================================
   posture.js — describing a posture the way a coach does (pure logic, DOM-free).

   A posture is written down as what matters about it: where feet, knees, elbows
   and hands are placed, how the trunk leans and bends, how far a joint is bent –
   and `fit`, which finds the rest: "knee 100°, weight over the middle of the foot".
   Because it is solved on the skeleton of the model that shows it, the same words
   give a correct posture for every body.

   Words for a posture (all optional):
     x, y, z          middle of the hips (metres; y up)
     tilt, roll, yaw  pelvis: leaning forward (90 = face down, −90 = on the back), to her right, turning to her right;
     spin             turning to her right about the body's own length (for somebody who lies)
     sp               [flexion, side bend, turn] of the whole back in degrees, shared by its segments
     low, high        the same, only for the lower / upper back
     look             pitch of the gaze in degrees against the horizon (or a direction [x, y, z]); without it the head
     head             stays in line with the back, plus [nod, side, turn]
     legs, arms       { r, l } from the helpers `foot`, `knee`, `leg`, `toe` / `palm`, `elbow`, `arm`, `hold`
     fit              { vary: ['x', 'y', …], goals: { knee_r: 100, … } }
   Sideways values are always counted outwards on the own side, so `both(…)` gives a symmetric posture.
   ========================================================================= */

import { V, Q, RAD, clamp, sg, SIDES, newState, poseTrunk, poseBody, hipAt, reachLeg, setFoot, reachArm, setHand, clavicleFor, reachOf, massCentre, edgeOf, PARTS, angleBetween } from './skeleton.js';

/* ------------------------------ Words ------------------------------ */

export const both = (s) => ({ r: s, l: s });
export const pair = (r, l) => ({ r, l });

/** A foot on the floor: ankle at `x`, `z` outwards. o: out (toes outwards), heel (heel lifted by degrees, the ball stays), toes (front of the foot lifted, the heel stays), y (height it stands on), knee (degrees the knee points further outwards than the foot). */
export const foot = (x, z, o = {}) => ({ kind: 'foot', x, z, y: 0, out: 8, heel: 0, toes: 0, knee: 0, ...o });
/** A knee on the floor. o: shin (degrees the shin points outwards), tuck (standing on the toes instead of the instep), y. */
export const knee = (x, z, o = {}) => ({ kind: 'knee', x, z, y: 0, shin: 0, tuck: false, ...o });
/** An ankle laid onto something at `x`, `y`, `z` outwards (an instep on a bench, a heel on the floor). o: pitch (degrees the toes point up from the front; null: the foot stays in line with the shin, `ank` as in `leg`), knee (direction, frame of the pelvis), out. */
export const lay = (x, y, z, o = {}) => ({ kind: 'ankle', x, y, z, pitch: 90, knee: [1, 0, 0.1], out: 0, ...o });
/** A free leg by its angles: hip forward, sideways out, turned out · knee · foot up (+) or pointed (−). */
export const leg = (flex, abd = 4, rot = 5, kn = 5, ank = -15, o = {}) => ({ kind: 'leg', flex, abd, rot, knee: kn, ank, ...o });
/** A free leg by the place of its ankle: at [x, y, z outwards] in the world (or `in` a joint's frame). o: knee (direction), ank. */
export const toe = (at, o = {}) => ({ kind: 'toe', at, knee: [1, 0.2, 0.1], ank: -10, ...o });

/** A flat hand on something: heel of the hand at `x`, `z` outwards. o: y (height), yaw (fingers inwards), elbow (direction), wall (hand on a wall, fingers up). */
export const palm = (x, z, o = {}) => ({ kind: 'palm', x, z, y: 0, yaw: 0, elbow: null, ...o });
/** An elbow on the floor with the forearm along it. o: yaw (hand inwards), y, fist. */
export const elbow = (x, z, o = {}) => ({ kind: 'elbow', x, z, y: 0, yaw: 0, ...o });
/** A free arm by its angles: shoulder forward, sideways out, turned in · elbow · forearm (0 thumb forward, + palm back, − palm forward). o: wrist, dev, fist, scap [up, forward]. */
/** A fist round a bar at `x`, `y`, `z` outwards. o: under (palm towards her), axis (the way the thumbs point, for a grip that does not lie across), elbow (direction), hang (false: she pushes on it from above). */
export const grip = (x, y, z, o = {}) => ({ kind: 'grip', x, y, z, elbow: null, ...o });
export const arm = (flex, abd = 6, rot = 10, el = 12, pr = 10, o = {}) => ({ kind: 'arm', flex, abd, rot, el, pr, ...o });
/** An arm by the place of its hand: the middle of the palm at [x, y, z outwards] in the frame `in` ('world', 'chest', 'head', 'pelvis' or a joint). o: elbow (direction it points to, chest frame), palm and fingers (directions; frame `dirs`, default the same as `in`), fist, spread. */
export const hold = (at, o = {}) => ({ kind: 'hold', at, in: 'world', elbow: [-0.5, -0.7, 0.5], ...o });

const FLEX = [0.32, 0.27, 0.22, 0.19]; const SIDE = [0.22, 0.27, 0.27, 0.24]; const TURN = [0.08, 0.2, 0.34, 0.38];

/* ------------------------------ Contacts ------------------------------ */

const out = (v, s) => [v[0], v[1], v[2] * sg(s)];
export const TOE_MAX = 62;
/** How far a heel comes up by itself while the foot pushes off. */
const ROLL_MAX = 60;
/** Where an elbow points to when the words do not say it (frame of the chest, sideways outwards). */
export const ELBOW_DIR = { palm: [-0.75, 0, 0.55], grip: [-0.6, -0.5, 0.5] };

/** Where the ankle is for a foot that stands (contact c: ball [x, y, z] on the floor, out, heel, toes), and how the foot lies. */
export function footStand(rig, c, s) {
  const yaw = Q.y((c.world || 0) - c.out * sg(s));
  if (c.toes > 0 && !(c.heel > 0)) {
    // Standing on the heel: it stays where it was with the flat foot.
    const flat = V.add([c.at[0], c.at[1] + rig.ballH, c.at[2]], Q.rot(yaw, rig.ankleOff));
    const down = [-rig.heel * 0.8, -rig.ankleH, 0]; const pivot = V.add(flat, Q.rot(yaw, down)); const f = Q.mul(yaw, Q.z(c.toes));
    return { f, ankle: V.sub(pivot, Q.rot(f, down)), toe: 0 };
  }
  const over = Math.max(0, c.heel - TOE_MAX); const f = Q.mul(yaw, Q.z(-c.heel));
  const ball = [c.at[0], c.at[1] + rig.ballH + rig.toeLen * Math.sin(over * RAD), c.at[2]];
  const lift = V.add(ball, Q.rot(yaw, [-0, 0, 0]));
  return { f, ankle: V.add(lift, Q.rot(f, rig.ankleOff)), toe: Math.min(TOE_MAX, Math.max(0, c.heel)) };
}

export const KNEE_R = 0.052; const ELBOW_R = 0.042;
/** Puts a limb onto its contact. Returns how far it stays away (metres; for knees and elbows signed). */
export function plant(rig, S, s, c, trunk) {
  if (c.kind === 'foot') {
    let g = footStand(rig, c, s); const hip = hipAt(rig, S, s); const full = rig.thigh + rig.calf - 1e-4;
    if (c.roll && !(c.toes > 0)) {
      // The leg gets long: before the knee snaps straight the heel comes up, as far as it helps – this is how a step begins and a
      // jump leaves the floor. The leg's length eases into its full stretch.
      const d = V.dist(g.ankle, hip); const soft = full * 0.965;
      if (d > soft) {
        const want = full - (full - soft) * Math.exp(-(d - soft) / (full - soft)); let lo = c.heel; let hi = Math.max(c.heel, ROLL_MAX);
        if (V.dist(footStand(rig, { ...c, heel: hi }, s).ankle, hip) < want) for (let k = 0; k < 12; k++) { const m = (lo + hi) / 2; if (V.dist(footStand(rig, { ...c, heel: m }, s).ankle, hip) > want) lo = m; else hi = m; }
        g = footStand(rig, { ...c, heel: hi }, s);
      }
    }
    let pole = Q.rot(g.f, [1, 0, 0]);
    const u = V.norm(V.sub(g.ankle, hip));
    // Where the front of a leg looks that swings from this pelvis towards the foot.
    const F = Q.rot(S.q, [1, 0, 0]); const U = Q.rot(S.q, [0, 1, 0]); const fl = Math.atan2(V.dot(u, F), -V.dot(u, U)); const own = V.lerp(V.mul(F, Math.cos(fl)), V.mul(U, Math.sin(fl)), 0.5);
    // A pointed foot says nothing about where the knee points: then the pelvis does.
    // Nor may a foot that is higher than the hips turn the knee over to the back.
    const w = Math.max(clamp((Math.abs(V.dot(pole, u)) - 0.75) / 0.2, 0, 1), clamp((-0.05 - V.dot(V.perp(pole, u, own), V.perp(own, u, own))) / 0.3, 0, 1)); if (w > 0) pole = V.lerp(pole, own, w);
    if (c.knee) pole = Q.rot(Q.axis(u, c.knee * sg(s)), pole);
    // On the way into the air (or down from it) the knee turns to where the free leg has it.
    if (c.towards) { const a = V.perp(pole, u, own); const b = V.perp(c.towards, u, a); const k = c.share; pole = V.dot(a, b) < -0.6 ? (k > 0.5 ? b : a) : V.lerp(a, b, k); }
    const gap = reachLeg(rig, S, s, g.ankle, pole);
    setFoot(S, s, g.f); S.leg[s].toe = g.toe;
    return gap;
  }
  if (c.kind === 'knee') {
    const hip = hipAt(rig, S, s); const k = [c.at[0], c.at[1] + KNEE_R, c.at[2]]; const d = V.sub(k, hip); const t = V.norm(d);
    const back = Q.rot(Q.y(c.world || 0), [-Math.cos(c.shin * RAD), 0, Math.sin(c.shin * RAD) * sg(s)]);
    const ankleY = c.tuck ? 0.135 : 0.1; const rise = (ankleY - KNEE_R) / rig.calf; const f = V.norm([back[0], rise, back[2]]);
    const Y = V.mul(t, -1); const X = V.mul(V.perp(f, Y), -1);
    S.leg[s].hip = Q.mul(Q.inv(S.q), Q.axes(X, Y, V.cross(X, Y))); S.leg[s].knee = angleBetween(t, f);
    if (c.tuck) { S.leg[s].ank = Q.z(6); S.leg[s].toe = 52; setFoot(S, s, Q.mul(Q.y((c.world || 0) + c.shin * sg(s)), Q.z(-72))); S.leg[s].toe = TOE_MAX; } else { S.leg[s].ank = Q.z(-72); S.leg[s].toe = -6; }
    return V.len(d) - rig.thigh;
  }
  if (c.kind === 'ankle') {
    const gap = reachLeg(rig, S, s, c.at, Q.rot(S.q, out(c.knee, s))); if (c.pitch == null) S.leg[s].ank = Q.z(c.ank == null ? -10 : c.ank); else setFoot(S, s, Q.mul(Q.y((c.world || 0) - c.out * sg(s)), Q.z(c.pitch))); S.leg[s].toe = 0;
    return gap;
  }
  if (c.kind === 'palm') {
    const { w, f } = palmPlace(rig, c, s);
    const gap = reachArm(rig, S, s, w, elbowPole(S, s, c.elbow, trunk, ELBOW_DIR.palm), trunk, c.scap);
    setHand(rig, S, s, f, trunk); S.arm[s].fi = [...(c.fi || [0.02, 0, 0.75])];
    return gap;
  }
  if (c.kind === 'grip') {
    // A fist round a bar: the bar runs through it, the hand turns about the bar until it lies in line with the forearm.
    const m = sg(s); const bar = Q.rot(Q.y(c.world || 0), c.axis ? out(c.axis, s) : [0, 0, c.under ? m : -m]); const pole = elbowPole(S, s, c.elbow, trunk, ELBOW_DIR.grip);
    let w = V.add(c.at, [0, c.hang === false ? 0.06 : -0.06, 0]); let gap = 0; let f = null; const A = S.arm[s];
    for (let k = 0; k < 5; k++) {
      gap = reachArm(rig, S, s, w, pole, trunk, c.scap);
      const fore = Q.mul(Q.mul(trunk.chest, A.sh), Q.z(A.el)); const Y = V.perp(Q.rot(fore, [0, 1, 0]), bar); f = Q.axes(bar, Y, V.cross(bar, Y));
      w = V.sub(c.at, Q.rot(f, [0, -rig.palm + 0.008, -m * 0.026]));
    }
    setHand(rig, S, s, f, trunk); A.fi = [0.86, 0.9, 0];
    return gap;
  }
  if (c.kind === 'elbow') {
    const e = [c.at[0], c.at[1] + ELBOW_R, c.at[2]]; const fwd = Q.rot(Q.y(c.world || 0), [Math.cos(c.yaw * RAD), 0, -Math.sin(c.yaw * RAD) * sg(s)]);
    const chest = trunk.F[rig.ix.spine4]; const A = S.arm[s];
    A.cl = clavicleFor(s, Q.rot(Q.inv(chest), V.norm(V.sub(e, trunk.P[rig.ix.spine4]))), 0.6, c.scap || [0, 0]);
    // The collar bone moves the shoulder; the shoulder then points to the elbow.
    const tmp = { ...S }; reachArm(rig, tmp, s, V.mad(e, fwd, rig.lower), [0, -1, 0], trunk, c.scap);
    const sh = trunk.P[rig.ix[`uarm_${s}`]]; const d = V.sub(e, sh); const t = V.norm(d); const Y = V.mul(t, -1); const X = V.perp(fwd, Y, [1, 0, 0]);
    A.sh = Q.mul(Q.inv(chest), Q.axes(X, Y, V.cross(X, Y))); A.el = angleBetween(t, fwd);
    const n = c.fist ? Q.rot(Q.y((c.world || 0) + c.yaw * sg(s)), [0, 0, -sg(s)]) : [0, -1, 0];
    const Yh = V.mul(fwd, -1); const Zh = V.perp(V.mul(n, -sg(s)), Yh); setHand(rig, S, s, Q.axes(V.cross(Yh, Zh), Yh, Zh), trunk);
    A.fi = c.fist ? [0.95, 0.9, 0] : [0.05, 0.05, 0.6];
    return V.len(d) - rig.upper;
  }
  return 0;
}
/** Wrist and turn of a hand that lies flat on the floor, a box or a wall. */
function palmPlace(rig, c, s) {
  const m = sg(s); const y = c.yaw * RAD; const T = Q.y(c.world || 0);
  // The fingers' direction and the way the palm faces.
  const fi = Q.rot(T, c.wall ? [0, Math.cos(y), -Math.sin(y) * m] : [Math.cos(y) * (c.back ? -1 : 1), 0, -Math.sin(y) * m]);
  const n = c.wall ? Q.rot(T, [c.wall, 0, 0]) : [0, -1, 0];
  const Y = V.mul(fi, -1); const Z = V.perp(V.mul(n, -m), Y); const f = Q.axes(V.cross(Y, Z), Y, Z);
  // The heel of the hand lies on the surface; the wrist is a little above it.
  return { w: V.mad([c.at[0], c.at[1], c.at[2]], n, -0.036), f };
}
/** The direction an elbow points to: a direction in the frame of the chest, sideways counted outwards. */
const elbowPole = (S, s, dir, trunk, def) => Q.rot(trunk.chest, out(dir || def, s));

/** The trunk of a posture, with the frame of the chest at hand. */
export function trunkOf(rig, S) { const t = poseTrunk(rig, S); t.chest = t.F[rig.ix.spine4]; return t; }

/* ------------------------------ Solving a posture ------------------------------ */

function trunkState(spec, S) {
  S.p = [spec.x || 0, spec.y == null ? 0.9 : spec.y, spec.z || 0];
  S.q = Q.mul(Q.mul(Q.y(-(spec.yaw || 0)), Q.mul(Q.z(-(spec.tilt || 0)), Q.x(spec.roll || 0))), Q.y(-(spec.spin || 0)));
  const sp = spec.sp || [0, 0, 0]; const low = spec.low || [0, 0, 0]; const high = spec.high || [0, 0, 0];
  for (let k = 0; k < 4; k++) {
    const h = k < 2 ? low : high;
    S.sp[k * 3] = sp[0] * FLEX[k] + h[0] * 0.5; S.sp[k * 3 + 1] = sp[1] * SIDE[k] + h[1] * 0.5; S.sp[k * 3 + 2] = sp[2] * TURN[k] + h[2] * 0.5;
  }
}
/** The head: in line with the back, nodded / turned by `head`, or looking somewhere as far as the neck allows. */
function headState(rig, spec, S, trunk) {
  const chest = trunk.F[rig.ix.spine4];
  const h = spec.head || [0, 0, 0];
  let q = Q.mul(Q.y(-h[2]), Q.mul(Q.x(h[1]), Q.z(-h[0])));
  if (spec.look != null) {
    let dir;
    if (Array.isArray(spec.look)) dir = V.norm(spec.look);
    else { const f = Q.rot(S.q, [1, 0, 0]); const u = Q.rot(S.q, [0, 1, 0]); const flat = Math.hypot(f[0], f[2]) > 0.3 ? V.norm([f[0], 0, f[2]]) : V.norm([u[0] * -Math.sign(f[1] || 1), 0, u[2] * -Math.sign(f[1] || 1)]); const a = spec.look * RAD; dir = [flat[0] * Math.cos(a), Math.sin(a), flat[2] * Math.cos(a)]; }
    const Y = V.perp(Q.rot(chest, [0, 1, 0]), dir); const f = Q.axes(dir, Y, V.cross(dir, Y));
    const want = Q.mul(Q.inv(chest), f); const a = Q.angle(want); const lim = spec.neck || 48;
    q = Q.mul(a > lim ? Q.slerp(Q.id(), want, lim / a) : want, q);
  }
  S.hd = q;
}
const footContact = (rig, c, s) => {
  // `x` is where the ankle of the flat foot is; what stays on the floor is the ball.
  const yaw = Q.y(-c.out * sg(s)); const o = Q.rot(yaw, rig.ankleOff);
  return { kind: 'foot', at: [c.x - o[0], c.y, c.z * sg(s) - o[2]], out: c.out, heel: c.heel, toes: c.toes, knee: c.knee, roll: c.roll };
};
/** The contact of a limb in the world, or null when it is free. */
function contactOf(rig, c, s) {
  if (!c) return null;
  if (c.kind === 'foot') return footContact(rig, c, s);
  if (c.kind === 'knee') return { kind: 'knee', at: [c.x, c.y, c.z * sg(s)], shin: c.shin, tuck: c.tuck };
  if (c.kind === 'ankle') return { kind: 'ankle', at: [c.x, c.y, c.z * sg(s)], pitch: c.pitch, ank: c.ank, knee: c.knee, out: c.out };
  if (c.kind === 'palm') return { kind: 'palm', at: [c.x, c.y, c.z * sg(s)], yaw: c.yaw, wall: c.wall || 0, back: c.back || false, elbow: c.elbow, scap: c.scap, fi: c.fi };
  if (c.kind === 'elbow') return { kind: 'elbow', at: [c.x, c.y, c.z * sg(s)], yaw: c.yaw, fist: c.fist, scap: c.scap };
  if (c.kind === 'grip') return { kind: 'grip', at: [c.x, c.y, c.z * sg(s)], axis: c.axis, under: c.under, elbow: c.elbow, hang: c.hang, scap: c.scap };
  return null;
}
const frameNamed = (rig, S, b, name) => {
  if (name === 'chest') { const F = b.F[rig.ix.spine4]; return { F, P: V.add(b.P[rig.ix.spine4], Q.rot(F, V.sub([0, rig.shoulderH, 0], [0, rig.rest[rig.ix.spine4][1], 0]))) }; }
  const j = rig.ix[name]; return { F: b.F[j], P: b.P[j] };
};
export function freeLeg(rig, S, s, c, trunk, body) {
  const L = S.leg[s]; const m = sg(s);
  if (c.kind === 'leg') {
    L.hip = Q.mul(Q.z(c.flex), Q.mul(Q.x(-c.abd * m), Q.y(-c.rot * m))); L.knee = c.knee;
    if (c.world) { const yaw = Q.y(-(c.yaw || 0)); L.hip = Q.mul(Q.inv(S.q), Q.mul(yaw, L.hip)); }
  } else {
    const fr = c.in && c.in !== 'world' ? frameNamed(rig, S, body(), c.in) : null;
    const at = fr ? V.add(fr.P, Q.rot(fr.F, out(c.at, s))) : out(c.at, s);
    const pole = c.kneeIn === 'world' ? out(c.knee, s) : Q.rot(S.q, out(c.knee, s));
    reachLeg(rig, S, s, at, pole);
  }
  L.ank = Q.mul(Q.z(c.ank), Q.x((c.inv || 0) * m)); L.toe = c.toe || 0;
}
/** The frame of a hand from the directions its fingers and its palm point to. */
const handFrame = (s, fingers, pal) => { const Y = V.mul(V.norm(fingers), -1); const Z = V.perp(V.mul(pal, -sg(s)), Y); return Q.axes(V.cross(Y, Z), Y, Z); };
export function freeArm(rig, S, s, c, trunk, body) {
  const A = S.arm[s]; const m = sg(s); const chest = trunk.F[rig.ix.spine4];
  A.fi = c.fi ? [...c.fi] : c.fist ? [1, 0.95, 0] : c.flat ? [0.04, 0.05, 0.25] : [0.26, 0.2, 0.15];
  if (c.kind === 'arm') {
    A.sh = Q.mul(Q.z(c.flex), Q.mul(Q.x(-c.abd * m), Q.y(c.rot * m)));
    if (c.world) A.sh = Q.mul(Q.inv(chest), Q.mul(Q.y(-(c.yaw || 0)), A.sh));
    A.cl = clavicleFor(s, Q.rot(A.sh, [0, -1, 0]), Math.cos(c.el * RAD / 2), c.scap || [0, 0]);
    A.el = c.el; A.pr = c.pr; A.wr = Q.mul(Q.x((c.wrist || 0) * m), Q.z(c.dev || 0));
    return 0;
  }
  const fr = c.in === 'world' ? { F: Q.id(), P: [0, 0, 0] } : frameNamed(rig, S, body(), c.in);
  // On the other side of the body "outwards" is still counted from the own side – unless the frame belongs to the other side.
  const goal = V.add(fr.P, Q.rot(fr.F, out(c.at, s))); const pole = elbowPole(S, s, c.elbow, trunk);
  const depth = c.fist ? 0.03 : 0.018;
  if (c.palm || c.fingers) {
    const dF = c.dirs === 'world' ? Q.id() : c.dirs ? frameNamed(rig, S, body(), c.dirs).F : fr.F;
    const f = handFrame(s, Q.rot(dF, out(c.fingers || [1, 0, 0], s)), Q.rot(dF, out(c.palm || [0, -1, 0], s)));
    const w = V.sub(goal, Q.rot(f, [0, -(c.wristAt ? 0 : rig.palm), c.wristAt ? 0 : -m * depth]));
    const gap = reachArm(rig, S, s, w, pole, trunk, c.scap); setHand(rig, S, s, f, trunk);
    return gap;
  }
  // The hand in line with the forearm.
  let w = goal; let gap = 0;
  for (let k = 0; k < 4; k++) {
    gap = reachArm(rig, S, s, w, pole, trunk, c.scap);
    const fore = Q.mul(Q.mul(chest, A.sh), Q.z(A.el)); A.pr = c.pr == null ? 20 : c.pr; A.wr = Q.mul(Q.x((c.wrist || 0) * m), Q.z(c.dev || 0));
    const h = Q.mul(Q.mul(fore, Q.y(A.pr * m)), A.wr); w = V.sub(goal, Q.rot(h, [0, -(c.wristAt ? 0 : rig.palm), c.wristAt ? 0 : -m * depth]));
  }
  return gap;
}

/** One solution of the words for a given pelvis: { S: posture, C: contacts, gaps }. */
function once(rig, spec) {
  const S = newState(); trunkState(spec, S);
  const trunk = trunkOf(rig, S); headState(rig, spec, S, trunk);
  const C = { leg: { r: null, l: null }, arm: { r: null, l: null } }; const gaps = [];
  let whole = null; const body = () => (whole ||= poseBody(rig, S));
  // A limb that refers to another one is solved after it.
  for (const s of SIDES) {
    const c = spec.legs && spec.legs[s] ? spec.legs[s] : foot(0, 0.09); C.leg[s] = contactOf(rig, c, s);
    if (C.leg[s]) { const g = plant(rig, S, s, C.leg[s], trunk); gaps.push(c.kind === 'knee' ? g : Math.max(0, g) + Math.min(0, g)); }
  }
  const legs = spec.legs || {}; const refers = (c, s) => !!c && typeof c.in === 'string' && c.in.endsWith(`_${s}`);
  for (const s of refers(legs.r, 'l') ? ['l', 'r'] : SIDES) { const c = legs[s]; if (c && !C.leg[s]) { freeLeg(rig, S, s, c, trunk, body); whole = null; } }
  const arms = spec.arms || {}; const order = arms.r && typeof arms.r.in === 'string' && arms.r.in.endsWith('_l') && /hand|farm|uarm/.test(arms.r.in) ? ['l', 'r'] : ['r', 'l'];
  for (const s of order) {
    const c = arms[s] || arm(2); C.arm[s] = contactOf(rig, c, s); whole = null;
    if (C.arm[s]) { const g = plant(rig, S, s, C.arm[s], trunk); gaps.push(c.kind === 'elbow' ? g : Math.max(0, g)); }
    else { const g = freeArm(rig, S, s, c, trunk, body); if (g > 0.002) gaps.push(g * 0.3); }
  }
  const keep = { arm: {}, leg: {} };
  for (const s of SIDES) { const a = arms[s]; if (a && a.kind === 'hold' && a.in !== 'world') keep.arm[s] = a; const l = spec.legs && spec.legs[s]; if (l && l.kind === 'toe' && l.in && l.in !== 'world') keep.leg[s] = l; }
  return { S, C, keep, gaps, body: poseBody(rig, S) };
}

/** Reads a quantity of a posed body as a residual (metres or a comparable number) against its goal. */
function miss(rig, r, name, goal) {
  const { S, body: b } = r; const P = b.P; const { ix } = rig;
  let m = /^(knee|elbow|thigh|shin|hipflex|over|uarm)_([rl])$/.exec(name);
  if (m) {
    const s = m[2];
    switch (m[1]) {
      case 'knee': return V.dist(P[ix[`thigh_${s}`]], r.C.leg[s] && r.C.leg[s].kind === 'foot' ? footStand(rig, r.C.leg[s], s).ankle : P[ix[`foot_${s}`]]) - reachOf(rig.thigh, rig.calf, goal);
      case 'elbow': return V.dist(P[ix[`uarm_${s}`]], r.C.arm[s] && r.C.arm[s].kind === 'palm' ? palmPlace(rig, r.C.arm[s], s).w : P[ix[`hand_${s}`]]) - reachOf(rig.upper, rig.lower, goal);
      case 'thigh': return P[ix[`calf_${s}`]][1] - P[ix[`thigh_${s}`]][1] - rig.thigh * Math.sin(goal * RAD);
      case 'shin': { const d = V.sub(P[ix[`calf_${s}`]], P[ix[`foot_${s}`]]); return (Math.atan2(Math.hypot(d[0], d[2]) * Math.sign(d[0] || 1), d[1]) / RAD - goal) * 0.007; }
      case 'uarm': { const d = V.sub(P[ix[`farm_${s}`]], P[ix[`uarm_${s}`]]); return (Math.asin(clamp(d[1] / rig.upper, -1, 1)) / RAD - goal) * 0.005; }
      case 'hipflex': return (Q.twist(S.leg[s].hip, 2) - goal) * 0.007;
      case 'over': return P[ix[`uarm_${s}`]][0] - P[ix[`hand_${s}`]][0] - goal;
      default: return 0;
    }
  }
  if (name === 'comx' || name === 'comz') return massCentre(rig, b)[name === 'comx' ? 0 : 2] - goal;
  if (name === 'balance') { const c = massCentre(rig, b); return c[0] - goal; }
  m = /^(low|high)_(.+)$/.exec(name);
  if (m && PARTS.includes(m[2])) return edgeOf(rig, b, m[2], 1, m[1] === 'low' ? 1 : -1) - goal;
  m = /^(front|back)_(.+)$/.exec(name);
  if (m && PARTS.includes(m[2])) return edgeOf(rig, b, m[2], 0, m[1] === 'back' ? 1 : -1) - goal;
  m = /^at([xyz])_(.+)$/.exec(name);
  if (m) return P[ix[m[2]]]['xyz'.indexOf(m[1])] - goal;
  if (name === 'chest') { const u = Q.rot(b.F[ix.spine4], [0, 1, 0]); return (Math.atan2(u[0], u[1]) / RAD - goal) * 0.007; }
  throw new Error(`posture: unknown goal “${name}”`);
}
const VARY = {
  spin: ['spin', 1, 0], x: ['x', 0.01, 0], y: ['y', 0.01, 0.9], z: ['z', 0.01, 0], tilt: ['tilt', 1, 0], roll: ['roll', 1, 0], yaw: ['yaw', 1, 0],
};
/** Reads and writes a varied quantity: a word of the posture, 'flex' (of the back), or a path like 'legs.l.x' ('legs.*.x' = both sides). */
function access(spec, name) {
  if (VARY[name]) { const [k, step, def] = VARY[name]; return { step, get: () => (spec[k] == null ? def : spec[k]), set: (v) => { spec[k] = v; } }; }
  if (name === 'nod') { spec.head = [...(spec.head || [0, 0, 0])]; return { step: 1, get: () => spec.head[0], set: (v) => { spec.head[0] = v; } }; }
  if (name === 'flex' || name === 'side') { const i = name === 'flex' ? 0 : 1; spec.sp = [...(spec.sp || [0, 0, 0])]; return { step: 1, get: () => spec.sp[i], set: (v) => { spec.sp[i] = v; } }; }
  const path = name.split('.'); const last = path.pop();
  const objs = path.reduce((list, k) => list.flatMap((o) => (k === '*' ? SIDES.map((s) => o[s]) : [o[k]])), [spec]);
  const angle = Math.abs(objs[0][last]) > 3 || /flex|abd|rot|heel|out|knee|el|ank|pr|yaw/.test(last);
  return { step: angle ? 1 : 0.01, get: () => objs[0][last], set: (v) => { for (const o of objs) o[last] = v; } };
}
const copy = (o) => (Array.isArray(o) ? o.map(copy) : o && typeof o === 'object' ? Object.fromEntries(Object.entries(o).map(([k, v]) => [k, copy(v)])) : o);

/**
 * Solves the words of a posture on a rig: { S, C, body, spec (with what `fit` found), error (metres left) }.
 */
export function solvePosture(rig, words) {
  const spec = copy(words);
  if (!spec.fit) return { ...once(rig, spec), spec, error: 0 };
  const { vary, goals } = spec.fit; const list = Object.entries(goals || {});
  const vars = vary.map((n) => access(spec, n));
  const residual = () => {
    const r = once(rig, spec); const e = list.map(([n, g]) => (Array.isArray(g) ? miss(rig, r, n, g[0]) * g[1] : miss(rig, r, n, g)));
    // Whatever stands or carries has to be in reach – that always counts.
    for (const g of r.gaps) e.push(g * 1.5);
    return { r, e, sum: e.reduce((a, x) => a + x * x, 0) };
  };
  let cur = residual(); let damp = 1e-3; const n = vars.length;
  for (let it = 0; it < 40 && cur.sum > 1e-9; it++) {
    const x0 = vars.map((v) => v.get()); const J = [];
    for (let k = 0; k < n; k++) { const h = vars[k].step * 0.02; vars[k].set(x0[k] + h); const e = residual().e; J.push(e.map((q, i) => ((q - (cur.e[i] || 0)) / h) * vars[k].step)); vars[k].set(x0[k]); }
    let better = false;
    for (let tries = 0; tries < 7 && !better; tries++) {
      const A = J.map((a, i) => J.map((b, j) => a.reduce((s, q, m) => s + q * (b[m] || 0), 0) + (i === j ? damp : 0))); const g = J.map((a) => -a.reduce((s, q, m) => s + q * (cur.e[m] || 0), 0));
      const dx = solveLinear(A, g); let big = 1; dx.forEach((d) => { big = Math.max(big, Math.abs(d) / 12); });
      vars.forEach((v, k) => v.set(x0[k] + (dx[k] / big) * v.step));
      const next = residual();
      if (next.sum < cur.sum - 1e-13) { cur = next; damp = Math.max(1e-7, damp * 0.3); better = true; } else { damp *= 6; vars.forEach((v, k) => v.set(x0[k])); }
    }
    if (!better) break;
  }
  return { ...residual().r, spec, error: Math.sqrt(cur.sum) };
}
function solveLinear(A, b) {
  const n = b.length; const M = A.map((r, i) => [...r, b[i]]);
  for (let c = 0; c < n; c++) {
    let p = c; for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
    [M[c], M[p]] = [M[p], M[c]]; const d = M[c][c] || 1e-12;
    for (let r = 0; r < n; r++) if (r !== c) { const f = M[r][c] / d; if (f) for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k]; }
  }
  return M.map((r, i) => r[n] / (r[i] || 1e-12));
}

/* ------------------------------ The other side ------------------------------ */

const mq = (q) => [-q[0], -q[1], q[2], q[3]];
/** The mirror image of a posture (left becomes right). */
export function mirrorState(S) {
  const M = newState(); M.p = [S.p[0], S.p[1], -S.p[2]]; M.q = mq(S.q); M.hd = mq(S.hd);
  M.sp = S.sp.map((v, i) => (i % 3 === 0 ? v : -v));
  for (const s of SIDES) { const o = s === 'r' ? 'l' : 'r'; const L = S.leg[o]; const A = S.arm[o]; M.leg[s] = { hip: mq(L.hip), knee: L.knee, ank: mq(L.ank), toe: L.toe }; M.arm[s] = { cl: [...A.cl], sh: mq(A.sh), el: A.el, pr: A.pr, wr: mq(A.wr), fi: [...A.fi] }; }
  return M;
}
export function mirrorContacts(C) {
  const m = (c) => (c ? { ...c, at: [c.at[0], c.at[1], -c.at[2]], world: -(c.world || 0),  } : null);
  return { leg: { r: m(C.leg.l), l: m(C.leg.r) }, arm: { r: m(C.arm.l), l: m(C.arm.r) } };
}
/** A solved posture on the other side. */
export const mirrorNode = (n) => ({ S: mirrorState(n.S), C: mirrorContacts(n.C), keep: { arm: { r: other(n.keep.arm.l), l: other(n.keep.arm.r) }, leg: { r: other(n.keep.leg.l), l: other(n.keep.leg.r) } } });
/** What a limb holds on to, named for the other side. */
const other = (c) => (c && typeof c.in === 'string' && /_[rl]$/.test(c.in) ? { ...c, in: c.in.replace(/_([rl])$/, (_, q) => (q === 'r' ? '_l' : '_r')) } : c);
/** A solved posture turned about the vertical axis by `deg` (and moved by `by`). */
export function turnNode(n, deg, by = [0, 0, 0]) {
  const q = Q.y(deg); const S = { ...n.S, p: V.add(Q.rot(q, n.S.p), by), q: Q.mul(q, n.S.q) };
  const m = (c) => (c ? { ...c, at: V.add(Q.rot(q, c.at), by), world: (c.world || 0) + deg } : null);
  return { S, C: { leg: { r: m(n.C.leg.r), l: m(n.C.leg.l) }, arm: { r: m(n.C.arm.r), l: m(n.C.arm.l) } }, keep: n.keep };
}
