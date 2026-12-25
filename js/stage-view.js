/* =========================================================================
   stage-view.js — how the stage shows an exercise (pure logic, DOM-free): from where the
   camera looks and how close it may come, the equipment that comes and goes, the trails
   of light behind hands and feet, and the swing of the ponytail.

   The session (stage-show.js), the player of one exercise (motion-stage.js) and the
   pictures of the library (tools/render-exercise-art.mjs) all look through here, so an
   exercise has the same face everywhere.
   ========================================================================= */

import { V, Q, RAD, SIDES, clamp, mix, poseBody } from './skeleton.js';
import { createMesh, buildGear, turnMesh, shrinkMesh } from './stage-mesh.js';
import { gripOf, bandPoints, looseGear } from './stage-rig.js';

export const FOV = 28;
/** The mat: centre x, centre z, half length, half width (metres). */
export const MAT = [-0.24, 0, 1.12, 0.4];
export const ramp = (v, a, b) => { const x = clamp((v - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); };

/* ------------------------------ What the camera has to see ------------------------------ */

const TIPS = [['head', 0.12], ['hand_r', 0.07], ['hand_l', 0.07], ['farm_r', 0.06], ['farm_l', 0.06], ['uarm_r', 0.08], ['uarm_l', 0.08], ['ball_r', 0.08], ['ball_l', 0.08], ['foot_r', 0.08], ['foot_l', 0.08], ['calf_r', 0.07], ['calf_l', 0.07], ['pelvis', 0.13], ['spine4', 0.13]];
/** Places with a radius that a body takes up: [x, y, z, r]. */
export const bodyPoints = (rig, b) => { const h = rig.ix.head; const crown = V.add(b.P[h], Q.rot(b.F[h], [0.01, 0.15, 0])); const tip = (s) => V.add(b.P[rig.ix[`hand_${s}`]], Q.rot(b.F[rig.ix[`hand_${s}`]], [0, -0.17, 0])); return [...TIPS.map(([n, r]) => [...b.P[rig.ix[n]], r]), [...crown, 0.12], [...tip('r'), 0.05], [...tip('l'), 0.05]]; };
/** Everything an exercise reaches over a repetition, equipment included, as it stands on the stage (`turn` degrees). */
export function reachOf(mv, turn = 0, steps = 20) {
  const { rig, m } = mv; const out = []; const gear = m.gear || {}; const q = Q.y(turn);
  for (let i = 0; i < steps; i++) out.push(...bodyPoints(rig, poseBody(rig, mv.at((i / steps) * mv.total).S)));
  if (mv.introTotal) out.push(...bodyPoints(rig, poseBody(rig, mv.introAt(0).S)));
  for (const p of mv.cycle) if (p.src && p.src.toss) out.push([p.src.toss[0], p.src.toss[1], 0, 0.14]);
  for (const [x0, x1, h, w, z = 0] of gear.boxes || (gear.box ? [gear.box] : [])) for (const x of [x0, x1]) for (const s of [-1, 1]) out.push([x, h, z + s * w * 0.8, 0.02], [x, 0, z + s * w * 0.8, 0.02]);
  if (gear.bar) for (const s of [-1, 1]) out.push([gear.bar[0], gear.bar[1], s * 0.42, 0.04]);
  if (gear.rope) out.push([0, gear.rope[1], 0, 0.02]);
  return turn ? out.map((p) => [...Q.rot(q, p), p[3]]) : out;
}

const FULL = { x: 0, y: 0, w: 1, h: 1 };
/**
 * A camera that just holds all points in the free part of the picture. `yaw` 0 = from the front of the stage (+z), positive
 * towards +x; `pitch` = from above; `zoom` > 1 leaves more room. `area` = the free part of the canvas (0…1), `aspect` of the whole.
 */
export function fitCamera(pts, { yaw = 25, pitch = 8, zoom = 1, fov = FOV, area = FULL, aspect = 1 } = {}) {
  const y = yaw * RAD; const p = pitch * RAD; const f = [-Math.sin(y) * Math.cos(p), -Math.sin(p), -Math.cos(y) * Math.cos(p)]; const r = V.norm(V.cross(f, [0, 1, 0])); const u = V.cross(r, f);
  const tan = Math.tan((fov * RAD) / 2); const tx = tan * aspect * area.w * 0.96; const ty = tan * area.h * 0.96;
  let c = [0, 0, 0]; for (const q of pts) c = V.mad(c, q, 1 / pts.length); let D = 3;
  for (let n = 0; n < 7; n++) {
    D = 0.6; for (const q of pts) { const d = V.sub(q, c); const z = V.dot(d, f); D = Math.max(D, (Math.abs(V.dot(d, r)) + q[3]) / tx - z, (Math.abs(V.dot(d, u)) + q[3]) / ty - z); }
    let x0 = 9; let x1 = -9; let y0 = 9; let y1 = -9;
    for (const q of pts) { const d = V.sub(q, c); const z = D + V.dot(d, f); const a = V.dot(d, r); const b = V.dot(d, u); x0 = Math.min(x0, (a - q[3]) / z); x1 = Math.max(x1, (a + q[3]) / z); y0 = Math.min(y0, (b - q[3]) / z); y1 = Math.max(y1, (b + q[3]) / z); }
    c = V.mad(V.mad(c, r, ((x0 + x1) / 2) * D * 0.9), u, ((y0 + y1) / 2) * D * 0.9);
  }
  return { yaw, pitch, dist: D * zoom, target: c, fov, half: [tx, ty], shift: [(area.x + area.w / 2) * 2 - 1, 1 - (area.y + area.h / 2) * 2] };
}
/** The eye of such a camera (what stage-gl.js wants). */
export function eyeOf(c) { const y = c.yaw * RAD; const p = c.pitch * RAD; return { ...c, eye: [c.target[0] + Math.sin(y) * Math.cos(p) * c.dist, Math.max(0.06, c.target[1] + Math.sin(p) * c.dist), c.target[2] + Math.cos(y) * Math.cos(p) * c.dist] }; }

/** Where the camera may stand: [yaw, pitch, zoom, drift of the yaw]; the first one explains the exercise best. */
const SHOTS = {
  side: [[30, 7, 1.02, 7], [-22, 9, 1.03, -7], [52, 9, 1.02, 6], [12, 17, 1.06, 8]],
  front: [[14, 6, 1.02, -7], [-20, 9, 1.03, 7], [34, 11, 1.04, -6], [0, 5, 0.99, 6]],
  low: [[25, 15, 1.03, 7], [-20, 18, 1.04, -7], [46, 17, 1.03, 6], [8, 28, 1.05, 8]],
  lowFront: [[10, 15, 1.03, -7], [-22, 19, 1.04, 7], [30, 21, 1.03, -6]],
  above: [[20, 38, 1.04, 7], [-24, 34, 1.04, -7], [44, 32, 1.04, 6]],
  wall: [[24, 8, 1.04, 7], [36, 10, 1.04, -6], [18, 18, 1.06, 6]],
};
export function shotsOf(m, pts) {
  const front = Math.abs(m.turn || 0) >= 60; let top = 0; for (const p of pts) top = Math.max(top, p[1] + p[3]);
  if (m.shot) return [m.shot, ...SHOTS.side.slice(1)];
  if (m.gear && m.gear.wall != null) return SHOTS.wall;
  if (m.high === true) return SHOTS.above;
  return top < 1.2 ? (front ? SHOTS.lowFront : SHOTS.low) : front ? SHOTS.front : SHOTS.side;
}

/**
 * Where the cat has a place of its own: beside the mat on the side away from the camera, seen in every shot and hidden behind
 * nobody. `cams` = the cameras of the exercise (fitCamera), `size` = its radius (metres).
 */
export function seatFor(pts, cams, size = 0.21) {
  let best = null; const eyes = cams.map((c) => { const e = eyeOf(c); const f = V.norm(V.sub(e.target, e.eye)); const r = V.norm(V.cross(f, [0, 1, 0])); return { e: e.eye, f, r, u: V.cross(r, f), c }; });
  let lo = 9; let hi = -9; for (const p of pts) { lo = Math.min(lo, p[0]); hi = Math.max(hi, p[0]); }
  for (let x = lo - 0.55; x <= hi + 0.56; x += 0.15) for (const z of [-0.62, -0.85, -1.1, -1.4, -1.75]) {
    const at = [x, size, z]; let cost = 0.25 * Math.abs(x - 0.75) + 0.12 * (-0.62 - z); let near = 9; for (const p of pts) near = Math.min(near, Math.hypot(p[0] - x, Math.max(0, p[1] - 0.45), p[2] - z) - p[3]); if (near < size + 0.05) continue;
    eyes.forEach(({ e, f, r, u, c }, i) => {
      const see = (p) => { const d = V.sub(p, e); const w = V.dot(d, f); return [V.dot(d, r) / w, V.dot(d, u) / w, w]; }; const k = see(at); const own = size / k[2]; const w = i ? 0.6 : 1.5; let over = 0;
      for (const p of pts) { const q = see(p); if (q[2] < k[2] + 0.1) over = Math.max(over, 1 - Math.hypot(q[0] - k[0], q[1] - k[1]) / (own + p[3] / q[2])); }
      const edge = Math.max(0, Math.abs(k[0]) + own * 0.8 - c.half[0], Math.abs(k[1]) + own * 0.8 - c.half[1]) / own; cost += w * (2.4 * over + 1.6 * Math.min(1.5, edge));
    });
    if (!best || cost < best.cost) best = { cost, at: [x, 0, z] };
  }
  return best ? best.at : [hi + 0.4, 0, -0.8];
}

/* ------------------------------ Equipment ------------------------------ */

/** Comes with a little spring, as if it was put down with care. */
const spring = (k) => (k >= 1 ? 1 : k <= 0 ? 0 : 1 + 2.4 * (k - 1) ** 3 + 1.4 * (k - 1) ** 2);
/**
 * The equipment of an exercise. `add` puts it into the mesh: `body` = the posed body in the space of the exercise, `still` and `held` =
 * how far what stands in the room and what is in the hands is there (0…1), `t` = time in the repetition for what flies.
 */
export function createProps() {
  const mesh = createMesh(9000, 42000);
  function add(act, body, { still = 1, held = 1, t = null, swap = false } = {}) {
    const { m, mv, turn } = act; const g = m.gear; if (!g) return; const { rig } = mv; const first = mesh.nv;
    const grip = gripOf(rig, body); const points = bandPoints(rig, body); const loose = t == null ? null : looseGear(mv, t);
    if (still > 0.01) { const n = mesh.nv; buildGear(mesh, { box: g.box, boxes: g.boxes, wall: g.wall, bar: g.bar }, grip, points, swap, null); if (still < 1) shrinkMesh(mesh, n, [0, 0, 0], [1, spring(still), 1]); }
    const k = spring(held);
    if (held > 0.01) {
      const part = (gear, at) => { const n = mesh.nv; buildGear(mesh, gear, grip, points, swap, loose); if (held < 1) shrinkMesh(mesh, n, at, [k, k, k]); };
      const h = g.hold || {}; const mid = V.lerp(grip.r.at, grip.l.at, 0.5);
      for (const s of SIDES) if (h[s]) part({ hold: { ...h, both: null, [s === 'r' ? 'l' : 'r']: null } }, grip[swap ? (s === 'r' ? 'l' : 'r') : s].at);
      if (h.both) part({ hold: { ...h, r: null, l: null } }, mid);
      if (g.rope) part({ rope: g.rope }, mid);
      for (const b of g.bands || []) part({ bands: [b] }, V.lerp(points[b].r, points[b].l, 0.5));
    }
    if (turn) turnMesh(mesh, turn, [0, 0, 0], first);
  }
  return { mesh, add, reset() { mesh.reset(); } };
}

/* ------------------------------ Trails of light ------------------------------ */

const STRIDE = 9;
/**
 * Ribbons of light that follow a path like the tail of a comet: thin and pale where it began, bright at the end.
 * `paths`: [{ pts: [[x, y, z]…], glow: [0…1 …], width }], `eye` = where the camera is.
 */
export function createTrails(max = 1400) {
  const out = { v: new Float32Array(max * STRIDE), n: 0 };
  function put(p, c, a, x, y) { if (out.n >= max) return; const o = out.n * STRIDE; const { v } = out; v[o] = p[0]; v[o + 1] = p[1]; v[o + 2] = p[2]; v[o + 3] = c[0]; v[o + 4] = c[1]; v[o + 5] = c[2]; v[o + 6] = a; v[o + 7] = x; v[o + 8] = y; out.n++; }
  out.reset = () => { out.n = 0; };
  out.add = ({ pts, glow, width = 0.05 }, eye, tone) => {
    const n = pts.length; if (n < 3) return; const c = tone.map((x) => mix(x, 1, 0.35)); let last = null;
    for (let i = 0; i < n; i++) {
      const p = pts[i]; const tan = V.sub(pts[Math.min(n - 1, i + 1)], pts[Math.max(0, i - 1)]); let side = V.cross(tan, V.sub(eye, p)); const l = V.len(side); side = l > 1e-7 ? V.mul(side, 1 / l) : last || [0, 1, 0]; if (last && V.dot(side, last) < 0) side = V.mul(side, -1); last = side;
      const x = i / (n - 1); const w = width * (0.25 + 0.75 * x); const A = V.mad(p, side, w); const B = V.mad(p, side, -w); const a = glow[i];
      if (i === 0) { if (out.n) put(A, c, 0, x, -1); put(A, c, a, x, -1); } else put(A, c, a, x, -1);
      put(B, c, a, x, 1); if (i === n - 1) put(B, c, 0, x, 1);
    }
  };
  return out;
}
/** What draws a trail: the ends of the limbs. */
const LIMBS = [['hand_r', 0.045], ['hand_l', 0.045], ['ball_r', 0.05], ['ball_l', 0.05]];
/** Remembers where hands and feet have just been, and makes trails of it when they are quick. */
export function createFollow(rig, keep = 0.42) {
  let past = [];
  return {
    reset() { past = []; },
    step(t, body) { if (past.length && t <= past[past.length - 1].t + 1e-5) { if (t < past[past.length - 1].t - 1e-5) past = []; else return; } past.push({ t, p: LIMBS.map(([n]) => body.P[rig.ix[n]]) }); while (past.length && past[0].t < t - keep) past.shift(); },
    paths() {
      const n = past.length; if (n < 4) return []; const end = past[n - 1].t; const out = [];
      LIMBS.forEach(([, width], j) => {
        const pts = past.map((q) => q.p[j]); const glow = pts.map((p, i) => { const a = Math.max(0, i - 1); const b = Math.min(n - 1, i + 1); const v = V.dist(pts[a], pts[b]) / Math.max(1e-3, past[b].t - past[a].t); return 0.85 * ramp(v, 0.7, 3.2) * (1 - (end - past[i].t) / keep) ** 1.3; });
        if (Math.max(...glow) > 0.03) out.push({ pts, glow, width });
      });
      return out;
    },
  };
}
/** The trail of a picture that stands still: the way from one time of the movement to another, for what travels furthest. */
export function wayTrails(mv, t0, t1, turn = 0, { most = 2, least = 0.16 } = {}) {
  const { rig } = mv; const q = Q.y(turn); const n = 22; const names = [...LIMBS, ['calf_r', 0.045], ['calf_l', 0.045], ['pelvis', 0.05]]; const rows = names.map(() => []);
  for (let i = 0; i <= n; i++) { const b = poseBody(rig, mv.at(t0 + ((t1 - t0) * i) / n).S); names.forEach(([j], k) => rows[k].push(Q.rot(q, b.P[rig.ix[j]]))); }
  const list = rows.map((pts, k) => ({ pts, width: names[k][1], k, far: pts.slice(1).reduce((s, p, i) => s + V.dist(p, pts[i]), 0) }));
  let use = list.slice(0, 4).filter((x) => x.far > least); if (!use.length) use = list.slice(4).filter((x) => x.far > least * 0.6);
  return use.sort((a, b) => b.far - a.far).slice(0, most).map(({ pts, width }) => ({ pts, width, glow: pts.map((_, i) => 0.75 * (i / n) ** 1.4) }));
}

/* ------------------------------ The ponytail ------------------------------ */

/** Where the ponytail points at rest, in the frame of the head. */
const HANGS = V.norm([-0.42, -1, 0]);
export function createTail(rig) {
  const j = rig.ix.hair; const h = rig.ix.head; let dir = null; let vel = [0, 0, 0]; let at = null; let speed = [0, 0, 0];
  return {
    reset() { dir = null; at = null; },
    /** The turn of the ponytail for a body that is `dt` seconds on. */
    step(b, dt) {
      const P = b.P[j]; const F = b.F[h]; const rest = Q.rot(F, HANGS);
      if (!dir || dt <= 0) { if (!dir) { dir = V.norm(V.lerp(rest, [0, -1, 0], 0.4)); vel = [0, 0, 0]; speed = [0, 0, 0]; at = P; } } else {
        const v = V.mul(V.sub(P, at), 1 / dt); let acc = V.mul(V.sub(v, speed), 1 / dt); const al = V.len(acc); if (al > 45) acc = V.mul(acc, 45 / al); speed = v; at = P;
        const n = Math.max(1, Math.ceil(dt * 160)); const s = dt / n;
        for (let i = 0; i < n; i++) { const f = V.add(V.mul(V.sub(rest, dir), 95), V.mul(V.sub([0, -9.8, 0], acc), 5.5)); vel = V.mul(V.mad(vel, f, s), Math.exp(-7.5 * s)); const next = V.norm(V.mad(dir, vel, s)); vel = V.sub(vel, V.mul(next, V.dot(vel, next))); dir = next; }
      }
      // Not through the neck, not over the head: at most so far from where it grows.
      let to = Q.rot(Q.inv(F), dir); if (to[0] > -0.12) to = V.norm([-0.12, to[1], to[2]]); const c = clamp(V.dot(to, HANGS), -1, 1); const ang = Math.acos(c); const axis = V.cross(HANGS, to);
      return V.len(axis) < 1e-5 ? Q.id() : Q.axis(V.norm(axis), Math.min(ang / RAD, 62));
    },
  };
}

/** Turns the face a little towards the viewer – `w` 0…1. Changes the state; a neck turns at most so far. */
export function lookTo(rig, S, body, eye, w) {
  const h = rig.ix.head; const c = rig.ix.spine4; const fwd = Q.rot(body.F[h], [1, 0, 0]); const to = V.norm(V.sub(eye, body.P[h])); const cos = clamp(V.dot(fwd, to), -1, 1); if (cos < -0.35 || w <= 0) return;
  const axis = V.cross(fwd, to); if (V.len(axis) < 1e-4) return; const ang = Math.min(Math.acos(cos) / RAD, 38) * w * ramp(cos, -0.35, 0.2);
  const Fc = body.F[c]; S.hd = Q.mul(Q.mul(Q.mul(Q.inv(Fc), Q.axis(V.norm(axis), ang)), Fc), S.hd);
}

/** Eyes and mouth over the time: she blinks now and then, sometimes twice. */
export function blinkAt(time) { const lid = (x) => (x > 0 && x < 0.16 ? Math.sin((x / 0.16) * Math.PI) : 0); return Math.max(lid(time % 3.7), lid((time % 11.1) - 3.95)); }
export const breathAt = (time, every = 3.8) => 0.5 - 0.5 * Math.cos((time / every) * Math.PI * 2);
