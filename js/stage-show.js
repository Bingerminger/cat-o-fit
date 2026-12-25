/* =========================================================================
   stage-show.js — the direction of the session's 3D stage: what the trainer, the camera,
   the light and the cat do at a time of the session.

   The session clock stays where it is (show-program.js: buildShow / showStateAt) –
   music, voice and counters hang on it. This module only turns a state of that clock
   into a picture:

   • the trainer: the exercise in the time of the music, and between two exercises the
     way from one to the next as a person takes it (stage-flow.js);
   • the light: a studio in the colour of the exercise, the working muscles glow, a ring
     on the floor fills with the repetition, hands and feet leave trails;
   • the camera: in the rests it goes to the best view of what comes next, during the
     work it changes its place every few bars – always as close as the movement allows;
   • the cat beside the mat, which trains along and stretches in the rests;
   • confetti when an exercise is done.

   Everything that depends only on the time is computed from the time (pause and jumps
   just work); ponytail, trails and confetti are small simulations that restart after a
   jump. With reduced motion (`calm`) only the exercise itself moves.
   ========================================================================= */

import { V, Q, clamp, mix, poseBody, skinOf } from './skeleton.js';
import { createDirector } from './stage-flow.js';
import { createStage, projectPoint, stageError } from './stage-gl.js';
import { createMesh, buildCat, STRIDE } from './stage-mesh.js';
import { heatOf } from './stage-rig.js';
import { MAT, ramp, reachOf, fitCamera, eyeOf, shotsOf, seatFor, createProps, createTrails, createFollow, createTail, lookTo, blinkAt, breathAt, bodyPoints } from './stage-view.js';
import { TRAINERS, DEFAULT_TRAINER, trainerOf, loadTrainer, linear } from './trainers.js';

export { TRAINERS, DEFAULT_TRAINER };
/** The places a session can be in. */
export const LOOKS = { studio: 'studio', natural: 'beach', night: 'neon' };
export const DEFAULT_LOOK = 'studio';

const TAU = Math.PI * 2;
/** The cat is drawn in its own small unit; it is a little larger than life – a training partner, not a prop. */
const CAT_UNIT = 1.3 / 74.44;

/**
 * Where the cat heads next on its way from `at` to its place `spot`: straight there – unless the place is on the
 * other side of the mat. Then it goes out along its own side to beyond the head end, across there, and in again
 * on the other side: never over the mat, where the trainer is.
 */
export function catWay(at, spot) {
  const end = MAT[0] + MAT[2] + 0.24; const beside = MAT[3] + 0.16;
  if (at[2] * spot[2] < -0.0002) return at[0] < end - 0.03 ? [end, 0, at[2]] : [end, 0, 0];
  if (at[0] > MAT[0] + MAT[2] && Math.abs(at[2]) < beside - 0.03) return [end, 0, Math.sign(spot[2] || 1) * beside];
  return spot;
}

/** Bars per camera place during the work, and the shortest time for one. */
const SHOT_BARS = 6; const SHOT_S = 10;
/** How far ahead of the clock the body is – the light needs its time to the screen. */
const LEAD = 0.03;

/**
 * The directed stage on a canvas for a show (buildShow). Returns null without WebGL 2.
 * `render(T, st, env)`: T show time, st = showStateAt(show, T), env = { area: { x, y, w, h } free part of the canvas in 0…1 }.
 * `tone(seg)` gives the colour (#rrggbb) of a section. `solo`: one exercise to look at closely (motion-stage.js) – the camera keeps its
 * place and the viewer turns it (env.orbit = { yaw, pitch }).
 */
export function mountStage(canvas, show, { style = DEFAULT_LOOK, trainer = DEFAULT_TRAINER, tone = () => '#118a7e', calm = false, solo = false } = {}) {
  const stage = createStage(canvas); if (!stage) return null;
  let look = LOOKS[style] ? style : DEFAULT_LOOK; let who = trainerOf(trainer);
  // The trainer's model is loaded once; the stage shows the place until she is there. If it cannot be had, the stage
  // says so by failing – the session then goes on with still pictures.
  let cast = null; let failed = null;
  function call(name) {
    loadTrainer(name).then(({ model, images }) => {
      if (who !== name) return;   // someone else was chosen meanwhile
      if (!stage.setModel(model, images)) { failed = new Error(stageError() || 'model'); return; }
      const { rig } = model; cast = { rig, palette: TRAINERS[name].palette, director: createDirector(rig, show, { calm }), tail: createTail(rig), follow: createFollow(rig), reach: new Map(), heat: new Map() };
      cam = null;
    }).catch((e) => { if (who === name) { failed = e instanceof Error ? e : new Error(String(e)); failed.load = true; } });
  }

  /** Another show for the same trainer (the player goes from its preview to a training block). */
  function setShow(next) { show = next; lastT = null; lastIndex = -1; doneAt = null; if (cast) { cast.director = createDirector(cast.rig, show, { calm }); cast.reach.clear(); } }

  const props = createProps(); const trails = createTrails(); const cat = createMesh(7000, 40000); const bits = createMesh(1600, 2400); bits.flat = true; bits.noShadow = true;
  let dpr = Math.min(1.75, (typeof window !== 'undefined' && window.devicePixelRatio) || 1); let slow = 0;
  let lastWall = null; let wallT = 0; let lastT = null; let doneAt = null; let lastIndex = -1; let axes = { r: [1, 0, 0], u: [0, 1, 0] };
  let cam = null; let camKey = ''; let light = { tone: null, heat: 0, ring: 0, smile: 0.35, centre: null, gaze: 0 };
  let kitty = null; let confetti = [];
  call(who);

  /* ---- What an exercise takes up, once per exercise and side ---- */
  const reachFor = (act) => { const key = act; let r = cast.reach.get(key); if (!r) { const pts = reachOf(act.mv, act.turn); r = { pts, shots: shotsOf(act.m, pts) }; cast.reach.set(key, r); } return r; };
  const heatFor = (act, swap) => { const list = act.m.muscles || []; const key = `${list.join()}|${swap}`; if (!cast.heat.has(key)) cast.heat.set(key, heatOf(cast.rig, list, swap)); return cast.heat.get(key); };

  /** What the way from one exercise to the next takes up. */
  const placesOf = (way) => { if (!way.places3) { way.places3 = []; for (let i = 0; i <= 10; i++) way.places3.push(...bodyPoints(cast.rig, poseBody(cast.rig, way.path.at((i / 10) * way.path.total).S))); } return way.places3; };

  /* ---- The camera ---- */
  /** Where the camera wants to be: { yaw, pitch, dist, target }, and whether it cuts there. */
  function aimAt(st, now, area, aspect, body) {
    const { seg, index, local } = st; const opt = { area, aspect }; const act = now.act; const r = reachFor(act); const side = act.side === 'b' ? 1 : 0;
    if (st.done) {
      const pts = reachFor(cast.director.cheerAct() || act).pts; const t = wallT - doneAt; const e = ramp(t, 0, 4);
      return { ...fitCamera([...bodyPoints(cast.rig, body), ...pts], { yaw: calm ? 16 : 16 + 16 * Math.sin(t * 0.25), pitch: 7, zoom: 1.12 + 0.1 * (1 - e), ...opt }), key: 'done', soft: 1.6 };
    }
    if (solo) { const [yaw, pitch, zoom] = r.shots[0]; const wide = now.mode === 'way' && now.path ? [...r.pts, ...placesOf(now.path)] : r.pts; return { ...fitCamera(wide, { yaw, pitch, zoom, ...opt }), key: 'solo', soft: 0.6 }; }
    const first = r.shots[0]; const lean = side && Math.abs(act.m.turn || 0) < 60 ? 12 : 0;
    if (seg.kind === 'work') {
      const bar = (4 * 60) / (seg.bpm || 110); const dur = Math.max(SHOT_BARS * bar, SHOT_S); const n = calm || seg.dur < dur * 1.6 ? 0 : Math.min(Math.floor(local / dur), Math.floor(seg.dur / dur - 0.4)); const [yaw, pitch, zoom, drift] = r.shots[n % r.shots.length]; const k = calm ? 0.5 : (local - n * dur) / dur;
      return { ...fitCamera(r.pts, { yaw: yaw + (n ? 0 : lean) + drift * (k - 0.5), pitch, zoom: zoom * (1.02 - 0.03 * clamp(k, 0, 1)), ...opt }), key: `${index}:${n}`, soft: 0.5 };
    }
    // Before it starts: wide while she walks there, then in to the best view – so that the first repetition needs no cut.
    const here = now.mode === 'way' ? now.way : now.mode === 'demo' && now.before === act && now.act !== seg ? 0 : 1; const near = ramp(here, 0.35, 1);
    const pts = near < 1 ? [...r.pts, ...(now.path ? placesOf(now.path) : bodyPoints(cast.rig, body))] : r.pts; const sway = calm ? 0 : (seg.i % 2 ? -1 : 1) * 14 * (1 - ramp(local, 0, seg.dur));
    const base = fitCamera(pts, { yaw: first[0] + lean - first[3] / 2 + sway, pitch: first[1] + 3 * (1 - near), zoom: first[2] * (1.04 + 0.16 * (1 - near)), ...opt });
    if (seg.kind === 'ready' && !calm) { const e = 1 - ramp(local, 0, Math.min(seg.dur * 0.8, 6.5)); base.yaw -= 74 * e; base.pitch += 20 * e; base.dist *= 1 + 1.15 * e; return { ...base, key: 'ready', soft: 0.12 }; }
    return { ...base, key: `rest:${index}`, soft: near < 1 ? 0.6 : 1.1 };
  }
  /** Follows the aim: at once after a jump and at a cut, softly otherwise. */
  function moveCamera(aim, dt, jumped, orbit = null) {
    const cut = !cam || (jumped && !solo) || (aim.key !== camKey && camKey.split(':')[0] === aim.key.split(':')[0]) || calm; camKey = aim.key;
    if (cut) { cam = { yaw: aim.yaw, pitch: aim.pitch, dist: aim.dist, target: [...aim.target], v: { yaw: 0, pitch: 0, dist: 0, target: [0, 0, 0] } }; } else {
      // A spring without overshoot; `soft` = the time it takes.
      const w = 2.6 / Math.max(0.05, aim.soft); const step = (x, v, to) => { const a = x - to; const b = (v + w * a) * dt; const e = Math.exp(-w * dt); return [to + (a + b) * e, (v - w * b) * e]; };
      for (const k of ['yaw', 'pitch', 'dist']) [cam[k], cam.v[k]] = step(cam[k], cam.v[k], aim[k]); for (let a = 0; a < 3; a++) [cam.target[a], cam.v.target[a]] = step(cam.target[a], cam.v.target[a], aim.target[a]);
    }
    const s = calm ? 0 : 1; const t = wallT; const o = orbit || { yaw: 0, pitch: 0 };
    return eyeOf({ yaw: cam.yaw + o.yaw + s * 0.5 * Math.sin(t * 0.37), pitch: clamp(cam.pitch + o.pitch, 1, 72) + s * 0.3 * Math.sin(t * 0.29 + 1), dist: cam.dist, target: V.add(cam.target, [s * 0.008 * Math.sin(t * 0.43), s * 0.008 * Math.sin(t * 0.31 + 2), 0]), fov: aim.fov, shift: aim.shift });
  }

  /* ---- Confetti ---- */
  const COLOURS = [[1, 0.42, 0.37], [1, 0.82, 0.25], [0.24, 0.86, 0.6], [0.35, 0.6, 1], [1, 0.5, 0.8], [1, 1, 1]];
  function burst(at, n = 70, power = 1) {
    if (calm) return;
    for (let i = 0; i < n && confetti.length < 380; i++) { const a = Math.random() * TAU; const up = 2 + Math.random() * 2.6; const out = 0.4 + Math.random() * 1.2; confetti.push({ p: [...at], v: [Math.cos(a) * out * power, up * power, Math.sin(a) * out * power], c: COLOURS[i % COLOURS.length], spin: Math.random() * TAU, rate: 4 + Math.random() * 9, age: 0, life: 2.2 + Math.random() * 1.4 }); }
  }
  function flutter(dt) {
    bits.reset(); const h = clamp(dt, 0, 0.05); confetti = confetti.filter((q) => q.age < q.life); const { r, u } = axes;
    for (const q of confetti) {
      q.age += h; q.spin += q.rate * h; q.v[1] -= 3.2 * h; const drag = Math.exp(-1.6 * h); q.v[0] *= drag; q.v[2] *= drag; if (q.v[1] < -0.8) q.v[1] = -0.8 + 0.16 * Math.sin(q.spin);
      q.p[0] += q.v[0] * h + Math.sin(q.spin * 0.7) * 0.13 * h; q.p[1] = Math.max(0.005, q.p[1] + q.v[1] * h); q.p[2] += q.v[2] * h;
      const c = Math.cos(q.spin); const s = Math.sin(q.spin); const size = 0.016 * clamp((q.life - q.age) * 2, 0, 1); const ax = V.mul(V.add(V.mul(r, c), V.mul(u, s)), size); const ay = V.mul(V.sub(V.mul(u, c), V.mul(r, s)), size * 0.6 * Math.cos(q.spin * 1.7));
      const o = bits.nv * STRIDE; [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(([x, y], k) => { const j = o + k * STRIDE; for (let a = 0; a < 3; a++) bits.v[j + a] = q.p[a] + ax[a] * x + ay[a] * y; bits.v.set([0, 1, 0, ...q.c, 0, 0], j + 3); });
      const b = bits.nv; bits.nv += 4; for (const k of [0, 1, 2, 0, 2, 3]) bits.i[bits.ni++] = b + k;
    }
  }

  /* ---- The cat ---- */
  function playCat({ seg, local, working, done, body, S, dt, beat, jumped, index, area, aspect }) {
    const { rig } = cast; const up = Q.rot(S.q, [0, 1, 0])[1]; const feet = Math.min(body.P[rig.ix.foot_r][1], body.P[rig.ix.foot_l][1]) - 0.08;
    const lying = clamp((0.8 - up) / 0.5, 0, 1) * clamp((0.83 - S.p[1]) / 0.27, 0, 1); const low = clamp((0.83 - S.p[1]) / 0.4, 0, 1) * (1 - lying); const k = !working && !done ? clamp(local / seg.dur, 0, 1) : 0;
    const stretch = seg.kind === 'rest' || seg.kind === 'roundRest' ? ramp(k, 0.25, 0.4) * (1 - ramp(k, 0.6, 0.75)) : 0;
    if (!kitty) kitty = { sit: 1, long: 0, at: null, spot: [0.8, 0, -0.8], key: '' };
    const ease = Math.min(1, dt * 9); kitty.sit += ((working ? 0.3 + 0.7 * low : 1) - kitty.sit) * ease; kitty.long += ((working ? 0.85 * lying : stretch) - kitty.long) * ease;
    const bob = Math.max(0, Math.sin((local / (beat * 2)) * TAU)); const eye = eyeOf({ ...cam }).eye;
    // Its place is chosen once per section, on the side of the mat that is away from the camera; the way there it trots.
    const key = `${index}|${done}|${aspect.toFixed(1)}`; if (kitty.key !== key) { kitty.key = key; const { pts, shots } = reachFor(cast.now.act); kitty.spot = seatFor(pts, (working ? shots : shots.slice(0, 2)).map(([yaw, pitch, zoom]) => fitCamera(pts, { yaw, pitch, zoom, area, aspect }))); }
    if (jumped || !kitty.at || calm) kitty.at = [...kitty.spot];
    const next = catWay(kitty.at, kitty.spot); const way = V.sub(next, kitty.at); const far = V.len(way); const trot = far > 0.007 || next !== kitty.spot; if (far > 1e-6) kitty.at = V.mad(kitty.at, way, Math.min(far, 1.05 * dt) / far);
    const flat = (p) => V.norm([p[0] - kitty.at[0], 0, p[2] - kitty.at[2]]); const { long, sit } = kitty; const still = calm ? 0 : 1;
    const fx = { tail: Math.sin((wallT / (beat * 4)) * TAU) * (calm ? 0.3 : 1), blink: (wallT + 1.3) % 4.9 < 0.12 ? 1 : 0, look: V.mul(V.sub(body.P[rig.ix.head], kitty.at), 1 / CAT_UNIT), sit, stretch: long,
      hop: still * (done ? 7 * Math.abs(Math.sin(wallT * 5.2)) : working ? Math.max(1.2 * bob * bob, Math.min(10, feet * 45)) : 0), paw: working && seg.cyc ? Math.max(0, Math.sin((local / seg.cyc) * TAU)) ** 2 * (1 - long) * still : done ? 1 : 0 };
    if (trot) Object.assign(fx, { sit: 0.2, stretch: 0.25, paw: 0, hop: 2 * Math.abs(Math.sin(wallT * 13)) });
    cat.reset(); buildCat(cat, [0, 0, 0], trot && far > 1e-4 ? V.norm(way) : V.norm(V.lerp(flat(S.p), flat(eye), 0.45)), fx);
    for (let i = 0; i < cat.nv; i++) { const o = i * STRIDE; for (let a = 0; a < 3; a++) cat.v[o + a] = cat.v[o + a] * CAT_UNIT + kitty.at[a]; }
  }

  /* ---- A picture ---- */
  function render(T, st, env = {}) {
    if (failed) throw failed;
    const wall = (typeof performance !== 'undefined' ? performance.now() : Date.now()) / 1000; const raw = lastWall == null ? 0 : wall - lastWall; const dt = clamp(raw, 0, 0.1); lastWall = wall; wallT += dt;
    const jumped = lastT == null || Math.abs(T - lastT) > 0.5; const moved = lastT == null ? 0 : T - lastT; lastT = T;
    const W = canvas.clientWidth || canvas.width; const H = canvas.clientHeight || canvas.height; stage.resize(W, H, dpr); const aspect = W / Math.max(1, H); const area = env.area || { x: 0, y: 0, w: 1, h: 1 };
    const { seg } = st; const done = !!st.done; const local = done ? seg.dur : st.local; const beat = 60 / (seg.bpm || 110); const pulse = 1 - (local % beat) / beat; const working = !done && seg.kind === 'work';
    const want = linear(tone(seg)); const ease = (s) => (jumped || !light.tone ? 1 : 1 - Math.exp(-dt / s)); light.tone = light.tone ? light.tone.map((x, i) => mix(x, want[i], ease(0.5))) : want;
    if (done && doneAt == null) doneAt = wallT; if (!done) doneAt = null;

    if (!cast) {   // she is on her way: the empty stage
      stage.draw({ cam: eyeOf(fitCamera([[0, 0.9, 0, 0.95]], { yaw: 16, pitch: 7, area, aspect })), world: LOOKS[look], tone: light.tone, time: wallT, beat: pulse, centre: [0, 0.8, 0], reach: 1.9, mat: MAT, figures: [], meshes: [] });
      return { ready: false };
    }
    const { rig, director } = cast; const life = { t: wallT, breath: breathAt(wallT, working ? 2.6 : 3.8), sway: 1 };
    const now = done ? director.cheerAt(wallT - doneAt) : director.bodyAt(LEAD && !jumped && moved > 0 ? ahead(st, local) : st, life); cast.now = now;
    const { S, act } = now; let body = poseBody(rig, S);
    // Ponytail, trails: they live on what the body does.
    if (jumped) { cast.tail.reset(); cast.follow.reset(); }
    // Waiting, she looks to the viewer; at work she looks where the exercise wants it.
    light.gaze += ((now.mode === 'wait' || (done && now.mode !== 'way') ? 1 : 0) - light.gaze) * ease(0.35);
    const view = moveCamera(aimAt(st, now, area, aspect, body), dt, jumped, env.orbit);
    if (light.gaze > 0.02) { lookTo(rig, S, body, view.eye, light.gaze * 0.85); body = poseBody(rig, S); }
    S.tail = cast.tail.step(body, jumped ? 0 : moved > 1e-6 ? moved : dt); body = poseBody(rig, S);
    cast.follow.step(done ? wallT : T, body);

    // Confetti when an exercise is done, and a lot of it at the end.
    if (!jumped && lastIndex >= 0 && st.index !== lastIndex && show.segs[lastIndex] && show.segs[lastIndex].kind === 'work') burst([S.p[0], 0.95, S.p[2]], 70);
    if (done && lastIndex !== -2) { burst([S.p[0] - 0.55, 0.8, 0], 120, 1.2); burst([S.p[0] + 0.55, 0.8, 0], 120, 1.2); } lastIndex = done ? -2 : st.index;

    // Equipment: what was used goes, what comes next grows out of the floor and into the hands.
    props.reset(); const swapAt = (a, t) => { const p = a.mv.phaseAt(t); return !!p && p.phase.pass === 'b'; };
    const own = (a) => { if (!a.turn) return body; const s = { ...S, p: Q.rot(Q.y(-a.turn), S.p), q: Q.mul(Q.y(-a.turn), S.q) }; return poseBody(rig, s); };
    if (!done) {
      if (now.mode === 'way') {
        const u = now.way; const same = now.before && now.before.m === act.m; const total = now.path ? now.path.path.total : 2; const s = u * total;
        if (now.before && !same) { const k = 1 - ramp(s, 0, 0.5); if (k > 0.01) props.add(now.before, own(now.before), { still: k, held: 1 - ramp(s, 0, 0.3), swap: swapAt(now.before, 0) }); }
        props.add(act, own(act), { still: same ? 1 : ramp(s, total * 0.4, total * 0.75), held: same ? 1 : ramp(s, total - 0.45, total - 0.05), swap: swapAt(act, 0) });
      } else if (act.m.gear) props.add(act, own(act), { t: now.mode === 'wait' ? null : now.t, swap: swapAt(act, now.t) });
    }
    // The light: muscles, ring, trails.
    const effort = working ? 0.35 + 0.65 * act.mv.effort(now.t) : now.mode === 'demo' && !done ? 0.42 : now.mode === 'wait' ? 0.22 + 0.12 * breathAt(wallT, 1.9) : 0; light.heat += (effort - light.heat) * ease(now.mode === 'way' ? 0.25 : 0.12);
    trails.reset(); if (!calm && now.mode !== 'way') for (const p of cast.follow.paths()) trails.add(p, view.eye, light.tone);
    const r = reachFor(act); let cx = 0; let cz = 0; for (const p of r.pts) { cx += p[0] / r.pts.length; cz += p[2] / r.pts.length; } let wide = 0; for (const p of r.pts) wide = Math.max(wide, Math.hypot(p[0] - cx, p[2] - cz) + p[3] * 0.4);
    const ring = { at: [cx, cz], r: clamp(wide, 0.62, 1.32), progress: 0, pulse: 0, light: 0 }; light.at = light.at ? light.at.map((x, i) => mix(x, [...ring.at, ring.r][i], ease(0.45))) : [...ring.at, ring.r]; ring.at = [light.at[0], light.at[1]]; ring.r = light.at[2];
    if (working) { ring.progress = seg.timed || !seg.cyc ? clamp(local / seg.dur, 0, 1) : (local % seg.cyc) / seg.cyc; if (!calm && seg.cyc && !seg.timed && local > seg.cyc) ring.pulse = clamp((local % seg.cyc) / 0.7, 0, 1) % 1; } else if (!done) ring.progress = clamp(1 - local / seg.dur, 0, 1);
    light.ring += ((working ? 1 : done ? 0.5 : 0.4) - light.ring) * ease(0.3); ring.light = light.ring;
    light.smile += ((done ? 1 : working ? 0.55 : 0.85) - light.smile) * ease(0.4); const at = [S.p[0], 0.75, S.p[2]]; light.centre = light.centre ? V.lerp(light.centre, at, ease(0.6)) : at;

    playCat({ seg, local, working, done, body, S, dt, beat, jumped, index: st.index, area, aspect }); flutter(dt);
    const t0 = typeof performance !== 'undefined' ? performance.now() : 0;
    const drawn = stage.draw({ cam: view, world: LOOKS[look], tone: light.tone, time: calm ? 0 : wallT, beat: calm ? 0.4 : clamp(pulse, 0, 1), centre: light.centre, reach: 1.95, mat: MAT, ring, meshes: [props.mesh, cat, bits], trail: trails,
      figures: [{ dq: skinOf(rig, body), face: [blinkAt(wallT), light.smile], palette: cast.palette, heat: light.heat > 0.02 ? { caps: heatFor(act, swapAt(act, now.t)), level: light.heat } : null }] });
    if (drawn) axes = { r: V.norm(drawn.r), u: V.norm(drawn.u) };
    // While nothing much happens, get the postures of what comes next ready – so that no section starts with a hitch.
    if (!done) { if (!director.prepare(st.index + 1)) director.prepare(st.index + 2); }
    // A device that cannot keep up gets a coarser picture rather than a jerky one.
    if (raw > 0.03 && raw < 0.5) slow += 1; else slow = Math.max(0, slow - 0.25); if (slow > 18 && dpr > 0.85) { dpr = Math.max(0.85, dpr - 0.2); slow = 0; }
    return drawn ? { ready: true, head: projectPoint(drawn.vp, body.P[rig.ix.head]), ms: (typeof performance !== 'undefined' ? performance.now() : 0) - t0, dpr, body, mode: now.mode } : null;
  }
  /** The state a moment later, within the same section. */
  const ahead = (st, local) => (st.anim && st.anim.clip && st.anim.clip.speed && local + LEAD < st.seg.dur ? { ...st, local: local + LEAD, anim: { ...st.anim, t: st.anim.t + LEAD * st.anim.clip.speed } } : st);

  return {
    render, setShow,
    /** The place: a key of LOOKS. */
    setLook(name) { if (LOOKS[name]) look = name; }, get look() { return look; },
    /** Who leads the session: a key of TRAINERS. The one before stays on stage until the new one is loaded. */
    setTrainer(name) { if (TRAINERS[name] && name !== who) { who = name; call(name); } }, get trainer() { return who; },
    /** Whether the trainer is there. */
    get ready() { return !!cast; },
    /** Confetti from outside (a goal reached). */
    cheer(n = 90) { burst([0, 0.95, 0], n, 1.1); },
    destroy() { stage.destroy(); }, get lost() { return stage.lost; },
    /** For checks: the body the stage shows at a state. */
    bodyOf: (st) => (cast ? cast.director.bodyAt(st) : null),
  };
}
