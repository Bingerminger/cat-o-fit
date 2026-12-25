/* =========================================================================
   motion-stage.js — one exercise on the stage, to look at from all sides: the picture of
   the follow-along player (motion-player.js). Same trainer, same studio, same light as in
   the session (stage-show.js) – only that the camera stands still and the viewer turns it,
   with a finger, the mouse or the arrow keys.
   ========================================================================= */

import { mountStage } from './stage-show.js';
import { cycleOf, introOf } from './motion-timeline.js';

const sum = (list) => list.reduce((a, p) => a + p.dur, 0);
const clip = (list, dur, speed, o = {}) => ({ at: 0, dur, list, speed, ...o });

/** The preview as a show: the way into the position once, then the exercise over and over. */
export function previewShow(m) {
  const intro = introOf(m, 'a'); const list = cycleOf(m, 'a'); const segs = [];
  if (intro.length) segs.push({ kind: 'intro', i: 0, side: 'a', t0: 0, dur: sum(intro), clips: [clip(intro, sum(intro), 1, { once: true })] });
  segs.push({ kind: 'work', i: 0, side: 'a', t0: sum(intro), dur: 1e7, cyc: sum(list), clips: [clip(list, 1e7, 1, { loop: true })] });
  return { program: { items: [{ m }] }, segs, total: Infinity };
}
/** A training block (motion-player.js buildPlan) as a show: same sections, same times. */
export function planShow(m, plan) {
  const segs = plan.segs.map((s) => {
    const work = s.kind === 'reps' || s.kind === 'time'; const rest = s.kind === 'rest' || s.kind === 'switch';
    return { kind: work ? 'work' : s.kind, i: 0, side: s.side, t0: s.t0, dur: s.dur, cyc: s.cyc, timed: s.kind === 'time', clips: [clip(s.list, s.dur, rest ? 0 : 1, work ? { loop: true } : { once: s.kind === 'intro' })] };
  });
  return { program: { items: [{ m }] }, segs, total: plan.total };
}
/** The state of a show at a time (as show-program.js showStateAt gives it). */
export function stateIn(show, t) {
  const { segs } = show; const last = segs[segs.length - 1]; if (t >= show.total) return { done: true, seg: last, index: segs.length - 1, local: 0, left: 0 };
  let i = 0; while (i < segs.length - 1 && t >= segs[i].t0 + segs[i].dur) i++;
  const seg = segs[i]; const local = Math.max(0, t - seg.t0); const c = seg.clips[0]; let at = c.speed ? local : 0; if (c.once) at = Math.min(at, sum(c.list) - 1e-6);
  return { done: false, seg, index: i, local, left: seg.dur - local, anim: { list: c.list, t: at, clip: c } };
}

/**
 * The stage for one exercise on a canvas; null without WebGL 2. `color` = colour of its category (#rrggbb), `onTurn` is called when the
 * viewer turns the picture while it stands still. `render(t)` throws when the trainer cannot be loaded.
 */
export function mountMotion(canvas, m, { color, trainer, calm = false, onTurn = null } = {}) {
  let show = previewShow(m); const stage = mountStage(canvas, show, { trainer, calm, solo: true, tone: () => color }); if (!stage) return null;
  const orbit = { yaw: 0, pitch: 0 }; let from = null;
  const turn = (dx, dy) => { orbit.yaw -= dx; orbit.pitch = Math.min(50, Math.max(-14, orbit.pitch + dy)); if (onTurn) onTurn(); };
  const down = (e) => { if (e.button) return; from = [e.clientX, e.clientY]; if (canvas.setPointerCapture) canvas.setPointerCapture(e.pointerId); };
  const move = (e) => { if (!from) return; turn((e.clientX - from[0]) * 0.45, (e.clientY - from[1]) * 0.2); from = [e.clientX, e.clientY]; };
  const up = () => { from = null; };
  const key = (e) => { const by = { ArrowLeft: [-12, 0], ArrowRight: [12, 0], ArrowUp: [0, 6], ArrowDown: [0, -6] }[e.key]; if (by) { e.preventDefault(); turn(...by); } };
  const on = [['pointerdown', down], ['pointermove', move], ['pointerup', up], ['pointercancel', up], ['keydown', key]]; for (const [n, f] of on) canvas.addEventListener(n, f);
  return {
    /** From the preview to a training block (or back, without a plan). */
    play(plan = null) { show = plan ? planShow(m, plan) : previewShow(m); stage.setShow(show); },
    render(t) { const st = stateIn(show, t); return stage.render(st.done ? show.total : t, st, { orbit }); },
    turn, setTrainer: (name) => stage.setTrainer(name), get ready() { return stage.ready; }, get lost() { return stage.lost; },
    destroy() { for (const [n, f] of on) canvas.removeEventListener(n, f); stage.destroy(); },
  };
}
