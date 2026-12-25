/* =========================================================================
   skeleton.js — the trainer's body as a real skeleton (pure logic, DOM-free).

   A trainer model (assets/trainer/) brings 62 joints and a skin that hangs on
   them. This module gives every joint an anatomical frame and moves the body the
   way a body moves:

   • knees and elbows are hinges – they bend in one plane and in one direction;
   • hips and shoulders are balls, the collar bone goes along when an arm rises;
   • the forearm turns about its own length, the hand only bends at the wrist;
   • the back is four segments that share flexion, side bend and rotation;
   • fingers close joint by joint, a foot rolls over its ball.

   Space: metres, x = the direction she faces, y = up, z = her right. The frame of
   every joint is the identity when she stands upright with hanging arms, palms
   to the thighs: X to the front, Y up, Z to the right. So "flex" is always a turn
   about Z, "sideways" about X and "turn" about Y.

   A posture is a plain object (`newState()`), a posed body the result of
   `poseBody(rig, state)`: place and rotation of every joint. All models are brought
   to the same height of the hips (HIP), so a movement fits everybody.
   ========================================================================= */

/* ------------------------------ Vectors and quaternions ------------------------------ */

export const RAD = Math.PI / 180;
export const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
export const mix = (a, b, k) => a + (b - a) * k;
export const ramp = (x, a, b) => { const k = clamp((x - a) / (b - a), 0, 1); return k * k * (3 - 2 * k); };

export const V = {
  add: (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]],
  sub: (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
  mul: (a, k) => [a[0] * k, a[1] * k, a[2] * k],
  mad: (a, b, k) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k],
  dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
  cross: (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
  len: (a) => Math.hypot(a[0], a[1], a[2]),
  dist: (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]),
  norm: (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; },
  lerp: (a, b, k) => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k],
  /** `a` without its part along the unit vector `u`, as a unit vector (`or` when nothing is left). */
  perp: (a, u, or = [0, 1, 0]) => {
    const d = a[0] * u[0] + a[1] * u[1] + a[2] * u[2];
    const p = [a[0] - u[0] * d, a[1] - u[1] * d, a[2] - u[2] * d]; const l = Math.hypot(p[0], p[1], p[2]);
    if (l > 1e-5) return [p[0] / l, p[1] / l, p[2] / l];
    const e = or[0] * u[0] + or[1] * u[1] + or[2] * u[2];
    const r = [or[0] - u[0] * e, or[1] - u[1] * e, or[2] - u[2] * e]; const m = Math.hypot(r[0], r[1], r[2]) || 1;
    return [r[0] / m, r[1] / m, r[2] / m];
  },
};

/** Quaternions [x, y, z, w]. */
export const Q = {
  id: () => [0, 0, 0, 1],
  mul: (a, b) => [
    a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
    a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
    a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
    a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]],
  inv: (a) => [-a[0], -a[1], -a[2], a[3]],
  norm: (a) => { const l = Math.hypot(a[0], a[1], a[2], a[3]) || 1; return [a[0] / l, a[1] / l, a[2] / l, a[3] / l]; },
  rot: (q, v) => {
    const [x, y, z, w] = q;
    const tx = 2 * (y * v[2] - z * v[1]); const ty = 2 * (z * v[0] - x * v[2]); const tz = 2 * (x * v[1] - y * v[0]);
    return [v[0] + w * tx + y * tz - z * ty, v[1] + w * ty + z * tx - x * tz, v[2] + w * tz + x * ty - y * tx];
  },
  /** Turn about an axis (unit vector), angle in degrees. */
  axis: (u, deg) => { const h = deg * RAD / 2; const s = Math.sin(h); return [u[0] * s, u[1] * s, u[2] * s, Math.cos(h)]; },
  x: (deg) => { const h = deg * RAD / 2; return [Math.sin(h), 0, 0, Math.cos(h)]; },
  y: (deg) => { const h = deg * RAD / 2; return [0, Math.sin(h), 0, Math.cos(h)]; },
  z: (deg) => { const h = deg * RAD / 2; return [0, 0, Math.sin(h), Math.cos(h)]; },
  /** From three axes (columns of the rotation). */
  axes: (X, Y, Z) => {
    const t = X[0] + Y[1] + Z[2]; let q;
    if (t > 0) { const s = Math.sqrt(t + 1) * 2; q = [(Y[2] - Z[1]) / s, (Z[0] - X[2]) / s, (X[1] - Y[0]) / s, s / 4]; }
    else if (X[0] > Y[1] && X[0] > Z[2]) { const s = Math.sqrt(1 + X[0] - Y[1] - Z[2]) * 2; q = [s / 4, (Y[0] + X[1]) / s, (Z[0] + X[2]) / s, (Y[2] - Z[1]) / s]; }
    else if (Y[1] > Z[2]) { const s = Math.sqrt(1 + Y[1] - X[0] - Z[2]) * 2; q = [(Y[0] + X[1]) / s, s / 4, (Z[1] + Y[2]) / s, (Z[0] - X[2]) / s]; }
    else { const s = Math.sqrt(1 + Z[2] - X[0] - Y[1]) * 2; q = [(Z[0] + X[2]) / s, (Z[1] + Y[2]) / s, s / 4, (X[1] - Y[0]) / s]; }
    return Q.norm(q);
  },
  /** The shortest turn from direction a to direction b (unit vectors). */
  arc: (a, b) => {
    const d = V.dot(a, b);
    if (d < -0.999999) { const u = V.perp(Math.abs(a[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0], a); return [u[0], u[1], u[2], 0]; }
    const c = V.cross(a, b); return Q.norm([c[0], c[1], c[2], 1 + d]);
  },
  slerp: (a, b0, k) => {
    let b = b0; let d = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3];
    if (d < 0) { b = [-b[0], -b[1], -b[2], -b[3]]; d = -d; }
    let p = 1 - k; let q = k;
    if (d < 0.9995) { const th = Math.acos(d); const s = Math.sin(th); p = Math.sin((1 - k) * th) / s; q = Math.sin(k * th) / s; }
    return Q.norm([a[0] * p + b[0] * q, a[1] * p + b[1] * q, a[2] * p + b[2] * q, a[3] * p + b[3] * q]);
  },
  /** The part of a turn about the axis `u` (0…2 as x, y, z), in degrees −180…180. */
  twist: (q, u) => { let a = 2 * Math.atan2(q[u], q[3]) / RAD; if (a > 180) a -= 360; if (a < -180) a += 360; return a; },
  /** Angle of a turn in degrees (0…180). */
  angle: (q) => 2 * Math.acos(clamp(Math.abs(q[3]), 0, 1)) / RAD,
};
export const angleBetween = (a, b) => Math.acos(clamp(V.dot(V.norm(a), V.norm(b)), -1, 1)) / RAD;

/* ------------------------------ The model ------------------------------ */

/** Height of the hip joints every model is brought to (metres). */
export const HIP = 0.9;
export const SIDES = ['r', 'l'];
/** +1 for the right side, −1 for the left (z points to her right). */
export const sg = (s) => (s === 'r' ? 1 : -1);
export const FINGERS = ['thumb', 'index', 'middle', 'ring', 'pinky'];
/** Shapes of the face a model brings along: closing eyelids, a smile. */
export const FACE = ['blink', 'smile'];
export const VERTEX_BYTES = 28;

/**
 * A model from its two files: `doc` (trainer.json) and `buffer` (trainer.bin as ArrayBuffer).
 * Returns the rig – joints with their rest place and anatomical rest frame, the lengths of the limbs, points of the
 * surface per joint for touching the floor – and the meshes as they go onto the graphics card.
 */
export function parseModel(doc, buffer) {
  const at0 = doc.joints.map((j) => j.at);
  const ix = {}; doc.joints.forEach((j, i) => { ix[j.name] = i; });
  const parent = doc.joints.map((j) => j.parent);
  // The sole of the shoe is the floor; the hips are HIP above it.
  let sole = Infinity;
  const views = doc.meshes.map((m) => new DataView(buffer, m.vertex, m.vertices * VERTEX_BYTES));
  doc.meshes.forEach((m, k) => { if (m.kind === 'shoe') for (let i = 0; i < m.vertices; i++) sole = Math.min(sole, views[k].getFloat32(i * VERTEX_BYTES + 4, true)); });
  if (!Number.isFinite(sole)) sole = 0;
  const scale = HIP / (at0[ix.pelvis][1] - sole);
  const x0 = at0[ix.pelvis][0];
  const fit = (p) => [(p[0] - x0) * scale, (p[1] - sole) * scale, p[2] * scale];
  const rest = at0.map(fit);
  const P = (n) => rest[ix[n]];
  const tips = Object.fromEntries(Object.entries(doc.tips).map(([k, p]) => [k, fit(p)]));

  // Anatomical frames at rest.
  const frame = rest.map(() => Q.id());
  const set = (n, X, Y, Z) => { frame[ix[n]] = Q.axes(X, Y, Z); };
  const arm = {}; const thumbs = {};
  for (const s of SIDES) {
    const sh = P(`uarm_${s}`), el = P(`farm_${s}`), wr = P(`hand_${s}`);
    const Yu = V.norm(V.sub(sh, el)); const f = V.norm(V.sub(wr, el));
    const Xu = V.perp(f, Yu); const Zu = V.cross(Xu, Yu);
    set(`uarm_${s}`, Xu, Yu, Zu); set(`uarmt_${s}`, Xu, Yu, Zu);
    const Yf = V.mul(f, -1); const Xf = V.cross(Yf, Zu);
    set(`farm_${s}`, Xf, Yf, Zu);
    const mid = P(`middle1_${s}`); const Yh = V.norm(V.sub(wr, mid));
    const Xh = V.perp(V.sub(P(`index1_${s}`), P(`pinky1_${s}`)), Yh); const Zh = V.cross(Xh, Yh);
    set(`hand_${s}`, Xh, Yh, Zh);
    // How far the resting forearm is turned: the hand's thumb side against the elbow's plane.
    const pron = Q.twist(Q.mul(Q.inv(frame[ix[`farm_${s}`]]), frame[ix[`hand_${s}`]]), 1);
    frame[ix[`farmt_${s}`]] = Q.mul(frame[ix[`farm_${s}`]], Q.y(pron));
    arm[s] = { pron: pron * sg(s) };
    for (const g of FINGERS) for (let k = 1; k <= 3; k++) {
      const a = P(`${g}${k}_${s}`); const b = k < 3 ? P(`${g}${k + 1}_${s}`) : tips[`${g}_${s}`];
      const Y = V.norm(V.sub(a, b)); const X = V.perp(Xh, Y, Zh); set(`${g}${k}_${s}`, X, Y, V.cross(X, Y));
    }
    const hq = Q.inv(frame[ix[`hand_${s}`]]);
    const splay = {};
    for (const g of FINGERS.slice(1)) splay[g] = Math.atan2(Q.rot(hq, V.norm(V.sub(P(`${g}2_${s}`), P(`${g}1_${s}`))))[0], 1) / RAD;
    arm[s].splay = splay;
    thumbs[s] = [1, 2, 3].map((k) => Q.mul(k === 1 ? hq : Q.inv(frame[ix[`thumb${k - 1}_${s}`]]), frame[ix[`thumb${k}_${s}`]]));
    const hip = P(`thigh_${s}`), kn = P(`calf_${s}`), an = P(`foot_${s}`), ba = P(`ball_${s}`);
    for (const [n, a, b] of [[`thigh_${s}`, hip, kn], [`thight_${s}`, hip, kn], [`calf_${s}`, kn, an]]) {
      const Y = V.norm(V.sub(a, b)); const Z = V.perp([0, 0, 1], Y); set(n, V.cross(Y, Z), Y, Z);
    }
    const fx = V.norm([ba[0] - an[0], 0, ba[2] - an[2]]);
    for (const n of [`foot_${s}`, `ball_${s}`]) set(n, fx, [0, 1, 0], V.cross(fx, [0, 1, 0]));
  }
  const d = (a, b) => V.dist(P(a), P(b));
  const inFoot = (p) => Q.rot(Q.inv(frame[ix.foot_r]), V.sub(p, P('ball_r')));
  const rig = {
    names: doc.joints.map((j) => j.name), ix, parent, rest, frame, inv: frame.map(Q.inv), scale, crown: (doc.crown - sole) * scale,
    thigh: d('thigh_r', 'calf_r'), calf: d('calf_r', 'foot_r'), upper: d('uarm_r', 'farm_r'), lower: d('farm_r', 'hand_r'),
    hipW: Math.abs(P('thigh_r')[2]), shoulderW: Math.abs(P('uarm_r')[2]), shoulderH: P('uarm_r')[1],
    ankleH: P('foot_r')[1], ballH: P('ball_r')[1], footLen: P('ball_r')[0] - P('foot_r')[0], toeLen: Math.max(0.05, (fit(doc.toe.r)[0] - P('ball_r')[0])),
    /** From the ball of the foot to the ankle, in the frame of a flat foot. */
    ankleOff: inFoot(P('foot_r')),
    palm: 0.085, thumbs, pron: arm.r.pron, splay: arm,
  };
  // The surface: per joint the outermost points of the skin in many directions, for touching the floor and each other.
  rig.hull = hullOf(doc, views, rig, fit);
  let heel = 0; for (const p of rig.hull[ix.foot_r]) heel = Math.min(heel, p[0] - P('foot_r')[0]);
  rig.heel = -heel;

  const meshes = doc.meshes.map((m) => {
    const morphs = {};
    for (const [name, s] of Object.entries(m.morphs || {})) {
      // Stored sparse (which vertices, how far); spread out here, so that the graphics card can add it per vertex.
      const which = new Uint16Array(buffer, s.index, s.count); const far = new Float32Array(buffer, s.delta, s.count * 3);
      const full = new Float32Array(m.vertices * 3);
      for (let i = 0; i < s.count; i++) full.set(far.subarray(i * 3, i * 3 + 3), which[i] * 3);
      morphs[name] = full;
    }
    return { name: m.name, kind: m.kind, texture: m.texture, span: m.span || [0, 0, 1, 1], light: m.light || [0, 1], vertices: m.vertices, data: new Uint8Array(buffer, m.vertex, m.vertices * VERTEX_BYTES), indices: new Uint16Array(buffer, m.index, m.indices), morphs };
  });
  return { rig, meshes, kit: doc.kit || 'crop', scale, offset: [-x0 * scale, -sole * scale, 0] };
}

const DIRS = (() => { const out = []; for (let i = 0; i < 40; i++) { const y = 1 - (2 * i + 1) / 40; const r = Math.sqrt(1 - y * y); const a = i * 2.399963; out.push([r * Math.cos(a), y, r * Math.sin(a)]); } return out; })();
function hullOf(doc, views, rig, fit) {
  const best = rig.rest.map(() => DIRS.map(() => [-Infinity, null]));
  doc.meshes.forEach((m, k) => {
    if (m.kind !== 'skin' && m.kind !== 'shoe') return;
    const dv = views[k];
    for (let i = 0; i < m.vertices; i++) {
      const o = i * VERTEX_BYTES; const j = dv.getUint8(o + 20); if (dv.getUint8(o + 24) < 140) continue;
      const p = fit([dv.getFloat32(o, true), dv.getFloat32(o + 4, true), dv.getFloat32(o + 8, true)]); const c = rig.rest[j];
      const x = p[0] - c[0], y = p[1] - c[1], z = p[2] - c[2]; const b = best[j];
      for (let n = 0; n < DIRS.length; n++) { const e = x * DIRS[n][0] + y * DIRS[n][1] + z * DIRS[n][2]; if (e > b[n][0]) { b[n][0] = e; b[n][1] = p; } }
    }
  });
  return best.map((b) => [...new Set(b.map((x) => x[1]).filter(Boolean))]);
}

/* ------------------------------ Postures ------------------------------ */

/**
 * A posture: `p` middle of the hips, `q` turn of the pelvis, `sp` flexion / side bend / turn of the four spine segments (degrees:
 * + forward, + to her right, + turning to her right), `hd` the head against the chest; per leg `hip` (turn), `knee` (0 = straight),
 * `ank` (turn), `toe` (degrees up); per arm `cl` collar bone [up, forward], `sh` (turn), `el` (0 = straight), `pr` forearm (0 = thumb to
 * the front, + palm back, − palm to the front), `wr` (turn), `fi` fingers [closed 0…1, thumb closed 0…1, spread 0…1].
 */
export function newState() {
  const leg = () => ({ hip: Q.id(), knee: 0, ank: Q.id(), toe: 0 });
  const arm = () => ({ cl: [0, 0], sh: Q.id(), el: 0, pr: 0, wr: Q.id(), fi: [0.28, 0.2, 0.1] });
  return { p: [0, HIP, 0], q: Q.id(), sp: new Array(12).fill(0), hd: Q.id(), leg: { r: leg(), l: leg() }, arm: { r: arm(), l: arm() } };
}
/** Turn of one spine segment from flexion, side bend and rotation. */
export const bendQ = (f, s, t) => Q.mul(Q.y(-t), Q.mul(Q.x(s), Q.z(-f)));

/** Joint names of a chain, as a quick lookup per rig. */
const idxOf = (rig) => rig.fast || (rig.fast = (() => {
  const g = { sp: [1, 2, 3, 4].map((k) => rig.ix[`spine${k}`]), r: {}, l: {} };
  for (const s of SIDES) {
    for (const n of ['clav', 'uarm', 'uarmt', 'farm', 'farmt', 'hand', 'thigh', 'thight', 'calf', 'foot', 'ball']) g[s][n] = rig.ix[`${n}_${s}`];
    g[s].fing = FINGERS.map((f) => [1, 2, 3].map((k) => rig.ix[`${f}${k}_${s}`]));
  }
  return g;
})());

/** Trunk of a posture: frames and places from the pelvis up to the head (shared by posing and reaching). */
export function poseTrunk(rig, S, out = { F: new Array(rig.names.length), P: new Array(rig.names.length) }) {
  const { F, P } = out; const { ix, rest } = rig; const g = idxOf(rig);
  F[ix.pelvis] = S.q; P[ix.pelvis] = S.p;
  let pf = S.q; let pp = S.p; let pr = rest[ix.pelvis];
  g.sp.forEach((j, k) => {
    P[j] = V.add(pp, Q.rot(pf, V.sub(rest[j], pr)));
    F[j] = Q.mul(pf, bendQ(S.sp[k * 3], S.sp[k * 3 + 1], S.sp[k * 3 + 2]));
    pf = F[j]; pp = P[j]; pr = rest[j];
  });
  const chest = g.sp[3]; const neck = ix.neck; const head = ix.head;
  P[neck] = V.add(P[chest], Q.rot(F[chest], V.sub(rest[neck], rest[chest])));
  F[neck] = Q.mul(F[chest], Q.slerp(Q.id(), S.hd, 0.5));
  P[head] = V.add(P[neck], Q.rot(F[neck], V.sub(rest[head], rest[neck])));
  F[head] = Q.mul(F[chest], S.hd);
  return out;
}
/** Turn of the collar bone: up, and forward. */
const clavQ = (s, cl) => Q.mul(Q.y(cl[1] * sg(s)), Q.x(-cl[0] * sg(s)));
function placeClav(rig, S, s, b) {
  const { rest } = rig; const g = idxOf(rig); const c = g.sp[3]; const j = g[s].clav;
  b.P[j] = V.add(b.P[c], Q.rot(b.F[c], V.sub(rest[j], rest[c]))); b.F[j] = Q.mul(b.F[c], clavQ(s, S.arm[s].cl));
  b.P[g[s].uarm] = V.add(b.P[j], Q.rot(b.F[j], V.sub(rest[g[s].uarm], rest[j])));
}
/** Where the hip joint of a side is. */
export const hipAt = (rig, S, s) => V.add(S.p, Q.rot(S.q, V.sub(rig.rest[idxOf(rig)[s].thigh], rig.rest[rig.ix.pelvis])));

/**
 * The whole body in a posture: { F: frame of every joint, P: its place, D: the turn that carries the resting skin along }.
 */
export function poseBody(rig, S) {
  const b = poseTrunk(rig, S); const { F, P } = b; const { rest, frame, inv, ix } = rig; const g = idxOf(rig);
  const D = new Array(rig.names.length);
  for (const j of [ix.pelvis, ...g.sp, ix.neck, ix.head]) D[j] = F[j];
  for (const n of ['eye_l', 'eye_r', 'hair']) { const j = ix[n]; F[j] = F[ix.head]; P[j] = V.add(P[ix.head], Q.rot(F[ix.head], V.sub(rest[j], rest[ix.head]))); D[j] = F[j]; }
  if (S.gaze) for (const n of ['eye_l', 'eye_r']) { const j = ix[n]; F[j] = Q.mul(F[ix.head], S.gaze); D[j] = F[j]; }
  if (S.tail) { F[ix.hair] = Q.mul(F[ix.head], S.tail); D[ix.hair] = F[ix.hair]; }
  const down = [0, -1, 0];
  /** A long bone of two halves: the near half only swings, the far half carries the turn about its length too. */
  const long = (near, far, f, at, base) => {
    F[near] = f; F[far] = f; P[near] = at; P[far] = at;
    D[far] = Q.mul(f, inv[far]);
    const was = Q.rot(base, Q.rot(frame[near], down)); D[near] = Q.mul(Q.arc(V.norm(was), Q.rot(f, down)), base);
  };
  for (const s of SIDES) {
    const n = g[s]; const A = S.arm[s]; const L = S.leg[s]; const m = sg(s);
    placeClav(rig, S, s, b); D[n.clav] = F[n.clav];
    const fu = Q.mul(F[g.sp[3]], A.sh); long(n.uarm, n.uarmt, fu, P[n.uarm], D[n.clav]);
    const ff = Q.mul(fu, Q.z(A.el)); const pe = V.mad(P[n.uarm], Q.rot(fu, down), rig.upper);
    F[n.farm] = ff; P[n.farm] = pe; D[n.farm] = Q.mul(ff, inv[n.farm]);
    const ft = Q.mul(ff, Q.y(A.pr * m)); F[n.farmt] = ft; P[n.farmt] = pe; D[n.farmt] = Q.mul(ft, inv[n.farmt]);
    const pw = V.mad(pe, Q.rot(ff, down), rig.lower); const fh = Q.mul(ft, A.wr);
    F[n.hand] = fh; P[n.hand] = pw; D[n.hand] = Q.mul(fh, inv[n.hand]);
    n.fing.forEach((js, k) => {
      let pf = fh; let pj = n.hand; const c = k ? A.fi[0] : A.fi[1];
      js.forEach((j, i) => {
        P[j] = V.add(P[pj], Q.rot(D[pj], V.sub(rest[j], rest[pj])));
        if (k) {
          // Fingers close a little one after the other, the little finger most – no hand closes like a comb.
          const bend = i === 0 ? 6 + c * (62 + k * 5) : i === 1 ? 8 + c * 92 : 5 + c * 62;
          const out = i === 0 ? rig.splay[s].splay[FINGERS[k]] * mix(0.35, 1.25, A.fi[2]) * (1 - c) : 0;
          pf = Q.mul(pf, Q.mul(Q.z(out), Q.x(bend * m)));
        } else {
          // The thumb: from its resting place across the closed fingers.
          const turn = i === 0 ? Q.mul(Q.y(c * 34 * m), Q.mul(Q.x(c * 30 * m), Q.z(-c * 12))) : Q.z(-c * (i === 1 ? 26 : 48));
          pf = Q.mul(Q.mul(pf, rig.thumbs[s][i]), turn);
        }
        F[j] = pf; D[j] = Q.mul(pf, inv[j]); pj = j;
      });
    });
    const ph = V.add(S.p, Q.rot(S.q, V.sub(rest[n.thigh], rest[ix.pelvis])));
    const f1 = Q.mul(S.q, L.hip); long(n.thigh, n.thight, f1, ph, S.q);
    const pk = V.mad(ph, Q.rot(f1, down), rig.thigh); const f2 = Q.mul(f1, Q.z(-L.knee));
    F[n.calf] = f2; P[n.calf] = pk; D[n.calf] = Q.mul(f2, inv[n.calf]);
    const pa = V.mad(pk, Q.rot(f2, down), rig.calf); const f3 = Q.mul(f2, L.ank);
    F[n.foot] = f3; P[n.foot] = pa; D[n.foot] = Q.mul(f3, inv[n.foot]);
    P[n.ball] = V.add(pa, Q.rot(D[n.foot], V.sub(rest[n.ball], rest[n.foot])));
    F[n.ball] = Q.mul(f3, Q.z(L.toe)); D[n.ball] = Q.mul(F[n.ball], inv[n.ball]);
  }
  b.D = D;
  return b;
}

/* ------------------------------ Reaching (inverse kinematics) ------------------------------ */

/** Distance of the ends of a two-bone limb bent by `deg`. */
export const reachOf = (a, b, deg) => Math.sqrt(Math.max(0, a * a + b * b + 2 * a * b * Math.cos(deg * RAD)));
const bendFor = (a, b, d) => 180 - Math.acos(clamp((a * a + b * b - d * d) / (2 * a * b), -1, 1)) / RAD;
/** The greatest bends a knee and an elbow allow (soft tissue stops them). */
export const KNEE_MAX = 152; export const ELBOW_MAX = 148;

/**
 * Leg of side `s` so that the ankle comes to `ankle`; the knee points towards `pole` (a direction). Sets hip and knee,
 * returns how far the ankle stays away from its goal.
 */
export function reachLeg(rig, S, s, ankle, pole) {
  const hip = hipAt(rig, S, s); const d = V.sub(ankle, hip); const L = V.len(d) || 1e-6; const u = V.mul(d, 1 / L);
  const r = clamp(L, reachOf(rig.thigh, rig.calf, KNEE_MAX), rig.thigh + rig.calf - 1e-5);
  const knee = bendFor(rig.thigh, rig.calf, r);
  const a = Math.acos(clamp((rig.thigh ** 2 + r * r - rig.calf ** 2) / (2 * rig.thigh * r), -1, 1));
  const X = V.perp(pole, u, Q.rot(S.q, [1, 0, 0]));
  const dir = V.add(V.mul(u, Math.cos(a)), V.mul(X, Math.sin(a)));
  const Y = V.mul(dir, -1); const Xt = V.perp(X, Y, X);
  S.leg[s].hip = Q.mul(Q.inv(S.q), Q.axes(Xt, Y, V.cross(Xt, Y))); S.leg[s].knee = knee;
  return L - r;
}
/** The foot's turn against the shin, for a foot that stands in the world as `f`. */
export function setFoot(S, s, f) {
  const shin = Q.mul(Q.mul(S.q, S.leg[s].hip), Q.z(-S.leg[s].knee)); S.leg[s].ank = Q.mul(Q.inv(shin), f);
}

/** How the collar bone goes along with an arm that points to `dir` (in the frame of the chest). */
export function clavicleFor(s, dir, reach = 1, extra = [0, 0]) {
  const up = Math.acos(clamp(-dir[1], -1, 1)) / RAD;
  const fwd = dir[0]; const across = -dir[2] * sg(s);
  return [
    -3 + 27 * ramp(up, 55, 175) + extra[0],
    15 * ramp(fwd, 0.35, 1) * ramp(reach, 0.75, 1) + 12 * ramp(across, 0, 0.8) - 16 * ramp(-fwd, 0.1, 0.8) + extra[1],
  ];
}
/**
 * Arm of side `s` so that the wrist comes to `wrist`; the elbow points towards `pole` (a direction). Sets collar bone,
 * shoulder and elbow; returns how far the wrist stays away from its goal. `trunk` = poseTrunk of the posture.
 */
export function reachArm(rig, S, s, wrist, pole, trunk, scap = [0, 0]) {
  const g = idxOf(rig); const A = S.arm[s]; const fc = trunk.F[g.sp[3]]; let gap = 0;
  for (let k = 0; k < 3; k++) {
    placeClav(rig, S, s, trunk);
    const sh = trunk.P[g[s].uarm]; const d = V.sub(wrist, sh); const L = V.len(d) || 1e-6; const u = V.mul(d, 1 / L);
    const full = rig.upper + rig.lower;
    if (k < 2) { A.cl = clavicleFor(s, Q.rot(Q.inv(fc), u), L / full, scap); continue; }
    const r = clamp(L, reachOf(rig.upper, rig.lower, ELBOW_MAX), full - 1e-5);
    const a = Math.acos(clamp((rig.upper ** 2 + r * r - rig.lower ** 2) / (2 * rig.upper * r), -1, 1));
    const E = V.perp(pole, u, Q.rot(fc, [-1, 0, 0]));
    const dir = V.add(V.mul(u, Math.cos(a)), V.mul(E, Math.sin(a)));
    const Y = V.mul(dir, -1); const X = V.perp(V.mul(E, -1), Y, V.mul(E, -1));
    A.sh = Q.mul(Q.inv(fc), Q.axes(X, Y, V.cross(X, Y))); A.el = bendFor(rig.upper, rig.lower, r); gap = L - r;
  }
  return gap;
}
/** The limits of the forearm's turn (from thumb up): palm to the front, palm to the back. */
export const PRON = [-88, 88];
/** The hand's turn, for a hand that lies in the world as `f`: the forearm turns as far as it can, the wrist does the rest. */
export function setHand(rig, S, s, f, trunk) {
  const A = S.arm[s]; const fore = Q.mul(Q.mul(trunk.F[idxOf(rig).sp[3]], A.sh), Q.z(A.el));
  const rel = Q.mul(Q.inv(fore), f);
  A.pr = clamp(Q.twist(rel, 1) * sg(s), PRON[0], PRON[1]);
  A.wr = Q.mul(Q.inv(Q.y(A.pr * sg(s))), rel);
}

/* ------------------------------ Reading a body ------------------------------ */

/** Share of the body's mass per segment and where along it its centre lies (after Winter). */
const MASS = [['uarm', 'farm', 0.028, 0.44], ['farm', 'hand', 0.022, 0.5], ['thigh', 'calf', 0.1, 0.43], ['calf', 'foot', 0.0465, 0.43], ['foot', 'ball', 0.0145, 0.5]];
/** The centre of mass. */
export function massCentre(rig, b) {
  const { ix } = rig; const P = b.P; let sum = 0; const c = [0, 0, 0];
  const add = (p, w) => { sum += w; c[0] += p[0] * w; c[1] += p[1] * w; c[2] += p[2] * w; };
  add(V.lerp(P[ix.pelvis], P[ix.spine2], 0.35), 0.142); add(P[ix.spine2], 0.139);
  add(V.lerp(P[ix.spine3], P[ix.neck], 0.45), 0.216); add(V.add(P[ix.head], Q.rot(b.F[ix.head], [0.02, 0.06, 0])), 0.081);
  for (const s of SIDES) for (const [p, q, w, k] of MASS) add(V.lerp(P[ix[`${p}_${s}`]], P[ix[`${q}_${s}`]], k), w);
  return V.mul(c, 1 / sum);
}
/** Joints of the parts of the body that lie on something. */
const PART = {
  pelvis: ['pelvis', 'spine1'], waist: ['spine2'], chest: ['spine3', 'spine4'], head: ['head'],
  r: ['foot_r', 'ball_r'], l: ['foot_l', 'ball_l'], knee_r: ['calf_r', 'thight_r'], knee_l: ['calf_l', 'thight_l'], thigh_r: ['thigh_r', 'thight_r'], thigh_l: ['thigh_l', 'thight_l'], calf_r: ['calf_r'], calf_l: ['calf_l'],
  elbow_r: ['farm_r', 'uarmt_r'], elbow_l: ['farm_l', 'uarmt_l'], shoulder_r: ['uarm_r', 'clav_r'], shoulder_l: ['uarm_l', 'clav_l'], hand_r: ['hand_r'], hand_l: ['hand_l'], arm_r: ['uarm_r', 'uarmt_r', 'farm_r', 'farmt_r'], arm_l: ['uarm_l', 'uarmt_l', 'farm_l', 'farmt_l'],
};
export const PARTS = Object.keys(PART);
/** Lowest (`sign` 1) or highest (−1) point of a part along an axis (0 x, 1 y, 2 z). */
export function edgeOf(rig, b, part, axis = 1, sign = 1) {
  let lo = Infinity;
  for (const n of PART[part]) {
    const j = rig.ix[n]; const q = b.D[j]; const c = b.P[j]; const r = rig.rest[j];
    for (const p of rig.hull[j]) { const w = Q.rot(q, V.sub(p, r)); const y = (c[axis] + w[axis]) * sign; if (y < lo) lo = y; }
  }
  return lo * sign;
}
export const lowOf = (rig, b, part) => edgeOf(rig, b, part, 1, 1);

/* ------------------------------ The skin ------------------------------ */

/**
 * What carries the resting skin into the posture, per joint as a dual quaternion (rotation x y z w, then the shifting half) in one
 * Float32Array – eight numbers a joint. Dual quaternions keep the volume of a limb when it turns.
 */
export function skinOf(rig, b, out = new Float32Array(rig.names.length * 8)) {
  for (let j = 0; j < rig.names.length; j++) {
    const q = b.D[j]; const t = V.sub(b.P[j], Q.rot(q, rig.rest[j])); const o = j * 8;
    out[o] = q[0]; out[o + 1] = q[1]; out[o + 2] = q[2]; out[o + 3] = q[3];
    out[o + 4] = 0.5 * (t[0] * q[3] + t[1] * q[2] - t[2] * q[1]);
    out[o + 5] = 0.5 * (-t[0] * q[2] + t[1] * q[3] + t[2] * q[0]);
    out[o + 6] = 0.5 * (t[0] * q[1] - t[1] * q[0] + t[2] * q[3]);
    out[o + 7] = 0.5 * (-t[0] * q[0] - t[1] * q[1] - t[2] * q[2]);
  }
  return out;
}
/** Turns a skin about the vertical axis (degrees) and moves it – she faces somewhere else on the stage. */
export function turnSkin(dq, deg, by = [0, 0, 0]) {
  const r = Q.y(deg);
  for (let o = 0; o < dq.length; o += 8) {
    const a = Q.mul(r, [dq[o], dq[o + 1], dq[o + 2], dq[o + 3]]); const t = Q.mul(r, [dq[o + 4], dq[o + 5], dq[o + 6], dq[o + 7]]);
    // Moving: half the way times the turn is added to the second half.
    const m = Q.mul([by[0] / 2, by[1] / 2, by[2] / 2, 0], a); for (let k = 0; k < 4; k++) { dq[o + k] = a[k]; dq[o + 4 + k] = t[k] + m[k]; }
  }
  return dq;
}
/** Where vertex `i` of a mesh is (what the shader computes; for checks). */
export function skinnedVertex(model, mesh, dq, i) {
  const dv = mesh.dv || (mesh.dv = new DataView(mesh.data.buffer, mesh.data.byteOffset, mesh.data.byteLength)); const o = i * VERTEX_BYTES;
  const p = [0, 1, 2].map((a) => dv.getFloat32(o + a * 4, true) * model.scale + model.offset[a]);
  const r = [0, 0, 0, 0]; const t = [0, 0, 0, 0]; let first = -1;
  for (let k = 0; k < 4; k++) {
    let w = dv.getUint8(o + 24 + k) / 255; if (!w) continue; const j = dv.getUint8(o + 20 + k) * 8;
    if (first < 0) first = j; else if (dq[first] * dq[j] + dq[first + 1] * dq[j + 1] + dq[first + 2] * dq[j + 2] + dq[first + 3] * dq[j + 3] < 0) w = -w;
    for (let a = 0; a < 4; a++) { r[a] += w * dq[j + a]; t[a] += w * dq[j + 4 + a]; }
  }
  const l = Math.hypot(...r) || 1; for (let a = 0; a < 4; a++) { r[a] /= l; t[a] /= l; }
  const w = Q.rot(r, p);
  return [
    w[0] + 2 * (r[3] * t[0] - t[3] * r[0] + r[1] * t[2] - r[2] * t[1]),
    w[1] + 2 * (r[3] * t[1] - t[3] * r[1] + r[2] * t[0] - r[0] * t[2]),
    w[2] + 2 * (r[3] * t[2] - t[3] * r[2] + r[0] * t[1] - r[1] * t[0])];
}
