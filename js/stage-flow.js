/* =========================================================================
   stage-flow.js — what the trainer's body does at a time of a session (pure logic,
   DOM-free): the exercise of the section, and the way from one exercise to the next.

   Between two exercises she moves like a person, not like a picture that melts into
   another: she finishes the repetition, stands up over a few postures everybody goes
   through (HUBS: deep squat, sitting, all fours, half kneeling …), turns and walks there
   step by step, and gets down again. HUBS and WAYS are a small map of the body; the
   shortest way through it is solved as a path (movement.js), with feet and hands that
   stay where they stand.
   ========================================================================= */

import { V, Q, SIDES, clamp, mix } from './skeleton.js';
import { both, pair, foot, knee, palm, leg, arm, solvePosture, turnNode, mirrorNode } from './posture.js';
import { createMovement, createPath } from './movement.js';

/* ------------------------------ The map ------------------------------ */

const LOOSE = arm(3, 7, 14, 14, 24); const AHEAD = arm(58, 6, 6, 34, 50);
/** Postures on the way, in one common space: whoever goes from one to the next keeps feet, knees or hands in place. */
const HUBS = {
  stand: { x: 0.06, y: 0.9, sp: [1, 0, 0], legs: both(foot(0, 0.1)), arms: both(LOOSE), look: 0, fit: { vary: ['x', 'y'], goals: { knee_r: 13, comx: 0.045 } } },
  reach: { x: 0.06, y: 0.92, sp: [-2, 0, 0], legs: both(foot(0, 0.1, { heel: 26 })), arms: both(arm(166, 10, 0, 14, 40, { scap: [4, 0] })), look: 28, fit: { vary: ['x', 'y'], goals: { knee_r: 9, comx: 0.09 } } },
  deep: { x: -0.24, y: 0.4, tilt: 34, sp: [16, 0, 0], legs: both(foot(0, 0.13, { out: 14, heel: 16 })), arms: both(AHEAD), look: -4, fit: { vary: ['x', 'y'], goals: { knee_r: 122, comx: 0.04 } } },
  sit: { x: -0.44, y: 0.1, tilt: -16, sp: [18, 0, 0], legs: both(foot(0, 0.12, { out: 6 })), arms: both(palm(-0.62, 0.24, { yaw: 24, elbow: [-1, 0.1, 0.5] })), look: 0, fit: { vary: ['y', 'tilt'], goals: { low_pelvis: 0, elbow_r: 14 } } },
  supine: { x: -0.42, y: 0.1, tilt: -90, sp: [4, 0, 0], head: [6, 0, 0], legs: both(foot(0, 0.12, { out: 5 })), arms: both(palm(-0.4, 0.27, { elbow: [0.3, 0.1, 1] })), fit: { vary: ['y', 'tilt', 'nod'], goals: { low_pelvis: 0, low_chest: 0, low_head: 0.01 } } },
  sideL: { x: -0.44, y: 0.16, z: 0, roll: -88, arms: pair(palm(-0.17, -0.3, { yaw: -20, elbow: [-0.6, 0, 1] }), arm(150, 4, 0, 30, 100, { fi: [0.3, 0.2, 0.2], scap: [6, 0] })), head: [4, -12, 0], legs: both(leg(56, 0, 0, 82, -12)), fit: { vary: ['y', 'roll', 'side'], goals: { low_thigh_l: 0, low_chest: 0, low_shoulder_l: 0 } } },
  crouch: { x: -0.1, y: 0.42, tilt: 48, sp: [44, 0, 0], legs: both(foot(0, 0.12, { out: 6, heel: 30 })), arms: both(palm(0.36, 0.2)), look: -40, fit: { vary: ['x', 'y', 'flex'], goals: { knee_r: 112, elbow_r: 8, comx: 0.18 } } },
  quad: { x: -0.06, y: 0.45, tilt: 82, sp: [-3, 0, 0], legs: both(knee(-0.06, 0.1)), arms: both(palm(0.36, 0.17)), look: -70, fit: { vary: ['x', 'y', 'tilt'], goals: { hipflex_r: 86, elbow_r: 7 } } },
  plank: { x: -0.14, y: 0.5, tilt: 72, legs: both(foot(-0.94, 0.08, { heel: 74, out: 0 })), arms: both(palm(0.36, 0.2)), look: -72, fit: { vary: ['x', 'y', 'tilt'], goals: { knee_r: 4, elbow_r: 7, hipflex_r: 3 } } },
  prone: { x: -0.06, y: 0.1, tilt: 90, legs: both(leg(-90, 5, 4, 2, -62, { world: true })), arms: both(palm(0.36, 0.26, { elbow: [-1, 0.4, 0.3] })), head: [-14, 0, 0], fit: { vary: ['y'], goals: { low_pelvis: 0 } } },
  kneel: { x: -0.06, y: 0.47, tilt: 3, legs: both(knee(-0.06, 0.1)), arms: both(LOOSE), look: 0, fit: { vary: ['x', 'y'], goals: { hipflex_r: 3 } } },
  half: { x: -0.05, y: 0.5, tilt: 8, legs: pair(foot(0.32, 0.12, { out: 4 }), knee(-0.06, 0.1, { tuck: true })), arms: pair(LOOSE, LOOSE), look: 0, fit: { vary: ['x', 'y'], goals: { hipflex_l: 3 } } },
};
/** How long the way between two postures takes (seconds). */
const WAYS = [['stand', 'deep', 0.75], ['deep', 'sit', 0.75], ['sit', 'supine', 1.05], ['sit', 'sideL', 0.8], ['sit', 'sideR', 0.8], ['stand', 'crouch', 0.8], ['crouch', 'quad', 0.7], ['quad', 'plank', 0.7],
  ['plank', 'prone', 0.9], ['quad', 'prone', 0.9], ['quad', 'kneel', 0.65], ['kneel', 'half', 0.6], ['quad', 'half', 0.75], ['half', 'stand', 0.75], ['stand', 'reach', 0.85], ['reach', 'hang', 0.6], ['sit', 'low', 0.9]];
/** What stands in for a place that has no posture of its own. */
const LIKE = { hang: 'reach', low: 'sit' };
/** The solved postures of the map for one body, each solved when it is first asked for. */
export function hubsOf(rig) {
  const got = new Map();
  const hub = (name) => { if (!got.has(name)) got.set(name, name === 'sideR' ? mirrorNode(hub('sideL')) : LIKE[name] ? hub(LIKE[name]) : solvePosture(rig, HUBS[name])); return got.get(name); };
  hub.has = (name) => got.has(name); return hub;
}
/** Standing is a little further on after half kneeling: on the front foot. */
const ON = 0.32;
const STEP_S = 0.44;

/** Which place on the map a solved posture belongs to. */
export function familyOf(n) {
  const { S, C } = n; const f = Q.rot(S.q, [1, 0, 0]); const lat = Q.rot(S.q, [0, 0, 1]); const y = S.p[1]; const L = [C.leg.r, C.leg.l]; const A = [C.arm.r, C.arm.l];
  const onKnee = L.filter((c) => c && c.kind === 'knee' && c.at[1] < 0.12).length; const hands = A.some((c) => c && c.at[1] < (c.kind === 'grip' ? 0.3 : 0.75));
  if (!L[0] && !L[1] && A.some((c) => c && c.kind === 'grip' && c.at[1] > 1.6)) return 'hang';
  if (A.every((c) => c && c.kind === 'grip' && c.at[1] > 0.6) && f[1] > 0.2) return 'low'; // under a low bar: she sits down first and takes it
  if (Math.abs(lat[1]) > 0.55 && y < 0.62) return lat[1] > 0 ? 'sideL' : 'sideR';
  if (Q.rot(S.q, [0, 1, 0])[1] < 0.6 && f[1] > 0 && y < 0.7) return 'supine';
  if (onKnee) return hands || f[1] < -0.6 ? 'quad' : onKnee === 1 ? 'half' : 'kneel';
  if (f[1] < -0.5 && y < 0.2) return 'prone';
  if (f[1] < -0.5 && hands && L.every((c) => c && c.kind === 'foot')) return 'plank';
  if (y > 0.55) return 'stand';
  return y < 0.26 ? 'sit' : 'deep';
}
/** The shortest way over the map, both ends included. */
export function wayBetween(from, to) {
  const cost = { [from]: 0 }; const prev = {}; const open = new Set([from]);
  while (open.size) {
    let at = null; for (const n of open) if (at == null || cost[n] < cost[at]) at = n; open.delete(at); if (at === to) break;
    for (const [a, b, s] of WAYS) { const n = a === at ? b : b === at ? a : null; if (n && (cost[n] == null || cost[at] + s < cost[n])) { cost[n] = cost[at] + s; prev[n] = at; open.add(n); } }
  }
  const way = [to]; while (way[0] !== from) { if (!prev[way[0]]) return [from, to]; way.unshift(prev[way[0]]); } return way;
}
const secondsOf = (a, b) => { const w = WAYS.find((q) => (q[0] === a && q[1] === b) || (q[0] === b && q[1] === a)); return w ? w[2] : 0.8; };

/* ------------------------------ The way from one posture to another ------------------------------ */

const flatOf = (p) => [p[0], 0, p[2]];
/** A place and direction on the floor: a posture of the common space is put there by turning and moving it. */
const put = (n, f) => turnNode(n, f.deg, f.by);
const toWorld = (f, p) => V.add(Q.rot(Q.y(f.deg), p), f.by);
const toLocal = (f, p) => Q.rot(Q.y(-f.deg), V.sub(p, f.by));
const FEET = new Set(['stand', 'deep', 'crouch', 'reach', 'half']);
/** What a posture is lined up by: the middle of the feet, or the hips of a body on the floor. */
function anchorOf(n, family) { const c = SIDES.map((s) => n.C.leg[s]).filter((q) => q && q.kind === 'foot'); return FEET.has(family) && c.length ? flatOf(V.mul(c.reduce((s, q) => V.add(s, q.at), [0, 0, 0]), 1 / c.length)) : flatOf(n.S.p); }
const wrap = (d) => ((((d + 180) % 360) + 360) % 360) - 180;

/**
 * The way from one solved posture to another (both on the stage, `a.deg` / `b.deg` = how far they are turned). `hub(name)` gives a
 * solved posture of HUBS. Returns { knots, total } for createPath.
 */
export function wayTo(rig, a, b, hub) {
  const fa = familyOf(a.node); const fb = familyOf(b.node); const knots = [{ t: 0, node: a.node }]; let t = 0;
  const add = (node, s, o = {}) => { t += s; knots.push({ t, node, ...o }); };
  const frame = (end, family) => { const h = hub(family); const deg = end.deg; const p = family === 'hang' ? flatOf(end.node.S.p) : anchorOf(end.node, family); const q = family === 'hang' ? [0.06, 0, 0] : anchorOf(h, family); return { deg, by: V.sub(p, Q.rot(Q.y(deg), q)) }; };
  const A = frame(a, fa); const B = frame(b, fb); let way = wayBetween(fa, fb);
  const far = V.dist(A.by, B.by); const turn = wrap(B.deg - A.deg);
  // The same place on the map, but elsewhere on the floor or turned: over a posture from which one can walk.
  if (!way.includes('stand') && (far > 0.22 || Math.abs(turn) > 25)) { const up = wayBetween(fa, 'stand'); const down = wayBetween('stand', fb); way = [...up, ...down.slice(1)]; }
  const at = way.indexOf('stand');
  if (at < 0) {
    for (let i = 1; i < way.length - 1; i++) add(put(hub(way[i]), i < way.length / 2 ? A : B), secondsOf(way[i - 1], way[i]));
    add(b.node, way.length > 1 ? secondsOf(way[way.length - 2], way[way.length - 1]) : clamp(0.45 + V.dist(a.node.S.p, b.node.S.p) * 1.1, 0.5, 1.1)); return { knots, total: t, way };
  }
  // Up to standing …
  const shift = (f, side) => (side === 'half' ? { deg: f.deg, by: toWorld(f, [ON, 0, 0]) } : f);
  for (let i = 1; i < at; i++) add(put(hub(way[i]), A), secondsOf(way[i - 1], way[i]));
  const from = shift(A, way[at - 1]); const to = shift(B, way[at + 1]);
  // … step by step to the other place …
  const feetOf = (n, f, own) => Object.fromEntries(SIDES.map((s) => { const c = own && n.C.leg[s]; return [s, c && c.kind === 'foot' && c.at[1] < 0.02 ? { p: [c.at[0], 0, c.at[2]], deg: c.world || 0 } : { p: toWorld(f, [0, 0, s === 'r' ? 0.1 : -0.1]), deg: f.deg + (s === 'r' ? -8 : 8) }]; }));
  const start = feetOf(a.node, from, fa === 'stand'); const goal = feetOf(b.node, to, fb === 'stand');
  if (fa !== 'stand') add(put(hub('stand'), from), secondsOf(way[at - 1], 'stand'));
  const walk = walkOf(rig, start, goal, from, to); for (const n of walk) add(n, STEP_S);
  if (fb === 'stand') { add(b.node, walk.length ? 0.45 : 0.6); return { knots, total: t, way }; }
  // … and down again.
  for (let i = at + 1; i < way.length - 1; i++) add(put(hub(way[i]), B), secondsOf(way[i - 1], way[i]));
  add(b.node, secondsOf(way[way.length - 2], way[way.length - 1])); return { knots, total: t, way };
}

/** Steps from one stance to another: one foot after the other, turning on the way. */
function walkOf(rig, start, goal, from, to) {
  const turn = wrap(to.deg - from.deg); const mid = (f) => V.lerp(f.r.p, f.l.p, 0.5); const a = mid(start); const b = mid(goal); const way = V.dist(a, b);
  const off = SIDES.filter((s) => V.dist(start[s].p, goal[s].p) > 0.02 || Math.abs(wrap(start[s].deg - goal[s].deg)) > 6); if (!off.length) return [];
  const n = Math.max(1, Math.ceil(way / 0.42 - 0.15), Math.ceil(Math.abs(turn) / 58 - 0.1)); const steps = way < 0.12 && Math.abs(turn) < 15 ? off.length : 2 * n;
  // The foot on the side of the turn (or of the way) goes first.
  const side = Math.abs(turn) > 20 ? -turn : toLocal({ deg: from.deg, by: a }, b)[2] || 1; const lead = steps === 1 ? off[0] : side > 0 ? 'r' : 'l'; const other = lead === 'r' ? 'l' : 'r';
  const now = { r: start.r, l: start.l }; const nodes = [];
  for (let k = 1; k <= steps; k++) {
    const s = k % 2 ? lead : other; const u = Math.min(1, k / Math.max(1, steps - 1)); const deg = from.deg + turn * u; const c = V.lerp(a, b, u);
    now[s] = u >= 1 ? goal[s] : { p: V.add(c, Q.rot(Q.y(deg), [0, 0, s === 'r' ? 0.1 : -0.1])), deg: deg + (s === 'r' ? -6 : 6) };
    const f = { deg: from.deg + turn * clamp((k - 0.35) / steps, 0, 1), by: V.lerp(now.r.p, now.l.p, 0.5) }; const loc = (q) => { const p = toLocal(f, now[q].p); return foot(p[0], q === 'r' ? p[2] : -p[2], { out: (q === 'r' ? -1 : 1) * wrap(now[q].deg - f.deg) }); };
    const swing = (s === 'r' ? 1 : -1) * Math.min(12, 6 + way * 14);
    nodes.push(put(solvePosture(rig, { x: 0.05, y: 0.885, z: (s === 'r' ? 1 : -1) * 0.012, sp: [1, 0, 0], legs: pair(loc('r'), loc('l')), arms: pair(arm(3 - swing, 7, 14, 20, 24), arm(3 + swing, 7, 14, 20, 24)), look: 0, fit: { vary: ['x', 'y'], goals: { comx: 0.045, [`knee_${s}`]: 14 } } }), f));
  }
  return nodes;
}

/* ------------------------------ The director ------------------------------ */

const turnState = (S, deg) => { if (!deg) return S; const q = Q.y(deg); S.p = Q.rot(q, S.p); S.q = Q.mul(q, S.q); return S; };

/** Joy at the end: both arms up, on the toes and down again. */
const CHEER = {
  start: 'low', turn: 90, keys: {
    low: { ...HUBS.stand, x: -0.04, y: 0.82, tilt: 12, legs: both(foot(0, 0.15, { out: 14 })), arms: both(arm(40, 24, 10, 96, 30, { fist: true })), look: 4, fit: { vary: ['x', 'y'], goals: { knee_r: 38, comx: 0.05 } } },
    high: { x: 0.04, y: 1.13, sp: [-6, 0, 0], legs: both(leg(2, 9, 6, 14, -34, { toe: 12 })), arms: both(arm(152, 26, 0, 14, 20, { fist: true, scap: [7, 0] })), look: 14 },
  },
  seq: [{ to: 'high', s: 0.34, air: true }, { to: 'low', s: 0.36, air: true }, { hold: 0.06 }],
};
/** The same joy with both feet on the floor, for people who have asked for less motion. */
const PROUD = { start: 'up', turn: 90, keys: { up: { ...HUBS.stand, arms: both(arm(150, 28, 0, 18, 20, { fist: true, scap: [7, 0] })), look: 8 } }, seq: [{ hold: 1 }] };

/**
 * The body for every time of a show (buildShow): `bodyAt(st, local, life)` with st = showStateAt(). Returns
 * { S, act, side, t (time in the repetition), mode: 'work' | 'demo' | 'wait' | 'way', way: 0…1, before (the exercise she comes from) }.
 */
export function createDirector(rig, show, { calm = false } = {}) {
  const hub = hubsOf(rig); const acts = new Map(); const ways = new Map();
  /** The exercise of a section on this body: its movement at the tempo of the session, and how far it is turned. */
  function actOf(seg) {
    const key = `${seg.i}|${seg.side}`; let act = acts.get(key); if (act) return act;
    const { m } = show.program.items[seg.i]; const clip = show.segs.filter((s) => s.i === seg.i && s.side === seg.side).flatMap((s) => s.clips).find((c) => c.speed && c.loop);
    act = { m, side: seg.side, turn: -(m.turn || 0), mv: createMovement(rig, m, seg.side, { cycle: clip ? clip.list : null }) }; acts.set(key, act); return act;
  }
  const world = (act, node) => ({ deg: act.turn, node: act.turn ? turnNode(node, act.turn) : node });
  const firstOf = (act) => world(act, act.m.intro ? act.mv.node(act.m.intro.from, act.side) : act.mv.startNode());
  /** The end of a section: how long the movement still takes to come to rest, and in which posture that is. */
  function endOf(seg) {
    const { mv } = actOf(seg); const total = mv.total; const t = ((seg.dur % total) + total) % total; let at = 0; let lead = 0;
    for (let i = 0; i < mv.cycle.length; i++) {
      const p = mv.cycle[i]; if (t >= at + p.dur - 1e-6) { at += p.dur; continue; }
      if (t - at < 0.03) return { t, lead: 0, node: mv.node(p.from, p.pass) };
      lead = at + p.dur - t; let q = i; while (mv.cycle[q].src && mv.cycle[q].src.air && q - i < 2 && !SIDES.some((s) => mv.node(mv.cycle[q].to, mv.cycle[q].pass).C.leg[s])) { q = (q + 1) % mv.cycle.length; lead += mv.cycle[q].dur; }
      return { t, lead: mv.cycle[i].hold ? 0 : lead, node: mv.node(mv.cycle[q].to, mv.cycle[q].pass) };
    }
    return { t: 0, lead: 0, node: mv.startNode() };
  }
  /** The way into a section from the one before (null when there is none). */
  function wayInto(index) {
    if (ways.has(index)) return ways.get(index);
    const seg = show.segs[index]; const before = show.segs[index - 1]; let way = null;
    if (before && before.kind === 'work' && seg.kind !== 'work') {
      const from = actOf(before); const to = actOf(seg); const end = endOf(before); const first = firstOf(to); const w = wayTo(rig, world(from, end.node), first, hub);
      const room = (to.m.intro ? seg.clips[0].dur : seg.dur) - 0.2; const scale = Math.min(1, Math.max(0.35, (room - end.lead) / w.total)); let done = end.lead + w.total * scale;
      const demo = !to.m.intro && seg.clips[0].loop ? seg.clips[0].dur : 0; const cyc = to.mv.total; if (demo && done < demo) done = Math.min(demo, Math.ceil(done / cyc - 1e-6) * cyc);
      way = { ...end, from, to, first, scale, path: createPath(rig, w.knots, {}), places: w.way, arrive: end.lead + w.total * scale, done };
    }
    ways.set(index, way); return way;
  }
  function bodyAt(st, life = null) {
    const { seg, local } = st; const act = actOf(seg); const { mv } = act; const calm = life ? { ...life, sway: 0, breath: life.breath * 0.35 } : null;
    const way = seg.kind === 'work' ? null : wayInto(st.index);
    if (way && local < way.done) {
      if (local < way.lead) { const t = way.t + local; const r = way.from.mv.at(t, calm); return { S: turnState(r.S, way.from.turn), act: way.from, t, mode: 'demo', way: 0, before: way.from }; }
      if (local < way.arrive) { const u = (local - way.lead) / Math.max(1e-6, way.arrive - way.lead); return { S: way.path.at(u * way.path.total, calm).S, act, t: 0, mode: 'way', way: u, before: way.from, path: way }; }
      const r = act.m.intro ? mv.introAt(0, life) : mv.at(0, life); return { S: turnState(r.S, act.turn), act, t: 0, mode: 'wait', way: 1, before: null };
    }
    const { clip } = st.anim; const intro = seg.kind !== 'work' && act.m.intro; const mode = !clip.speed ? 'wait' : seg.kind === 'work' ? 'work' : 'demo'; const still = mode === 'wait' || mv.cycle.every((p) => p.hold);
    const r = intro ? mv.introAt(st.anim.t, still ? life : calm) : mv.at(st.anim.t, still ? life : calm);
    return { S: turnState(r.S, act.turn), act, t: intro ? 0 : st.anim.t, mode, way: 1, before: null };
  }
  let cheer = null;
  /** After the last repetition: up from wherever she is, then she jumps for joy (`time` since the end). */
  function cheerAt(time) {
    if (!cheer) {
      const last = show.segs[show.segs.length - 1]; const from = actOf(last); const end = endOf(last); const joy = calm ? PROUD : CHEER; const mv = createMovement(rig, joy, 'a', {}); const act = { m: joy, side: 'a', turn: -joy.turn, mv };
      const w = wayTo(rig, world(from, end.node), world(act, mv.startNode()), hub); cheer = { act, mv, from, end, path: createPath(rig, w.knots, {}) };
    }
    const { act, mv, from, end, path } = cheer;
    if (time < end.lead) { const r = from.mv.at(end.t + time); return { S: turnState(r.S, from.turn), act: from, t: end.t + time, mode: 'demo', way: 0, before: from }; }
    const t = time - end.lead; if (t < path.total) return { S: path.at(t).S, act, t: 0, mode: 'way', way: t / path.total, before: from };
    return { S: turnState(mv.at(t - path.total).S, act.turn), act, t: t - path.total, mode: 'demo', way: 1, before: null };
  }
  return { bodyAt, cheerAt, actOf, wayInto, hub, cheerAct: () => (cheer ? cheer.act : null),
    /** Solves what the section at `index` needs, one piece per call – true while there is more to do. */
    prepare(index) {
      const seg = show.segs[index]; if (!seg) return false; const key = `${seg.i}|${seg.side}`; if (!acts.has(key)) { actOf(seg); return true; }
      for (const name of Object.keys(HUBS)) if (!hub.has(name)) { hub(name); return true; }
      if (!ways.has(index)) { wayInto(index); return true; } return false;
    } };
}
export { HUBS, mix };
