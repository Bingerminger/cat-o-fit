/* stage.js — the head of the start page: not a film but the app's own 3D stage, live. It takes the modules and
   the figure from the demo next door (./demo/), so the page always shows what the released app shows.

   Until it runs – and wherever it cannot or should not (no WebGL 2, reduced motion, data saver, no script) – the
   still picture underneath stays. Nothing is stored, nothing is asked from other servers. */

const WORK = 9; const REST = 5; const ROUNDS = 40;
const sum = (list) => list.reduce((a, p) => a + p.dur, 0);

/** The session as the stage wants it: a short rest with the way to the next exercise, then the exercise. */
export function headShow(items, { cycleOf, introOf }) {
  const segs = []; let t0 = 0;
  const push = (seg) => { segs.push({ ...seg, t0 }); t0 += seg.dur; };
  for (let r = 0; r < ROUNDS; r++) {
    items.forEach((it, i) => {
      const intro = introOf(it.m, 'a'); const list = cycleOf(it.m, 'a'); const cyc = sum(list);
      if (r || i) push({ kind: 'rest', i, side: 'a', dur: REST, clips: [{ at: 0, dur: REST, list: intro.length ? intro : list, speed: 0 }] });
      const dur = Math.max(1, Math.round(WORK / cyc)) * cyc;
      push({ kind: 'work', i, side: 'a', dur, cyc, timed: true, clips: [{ at: 0, dur, list, speed: 1, loop: true }] });
    });
  }
  return { program: { items }, segs, total: t0 };
}
export function stateAt(show, t) {
  const { segs } = show; let i = 0; while (i < segs.length - 1 && t >= segs[i].t0 + segs[i].dur) i++;
  const seg = segs[i]; const local = Math.max(0, t - seg.t0); const c = seg.clips[0];
  return { done: false, seg, index: i, local, left: seg.dur - local, anim: { list: c.list, t: c.speed ? local : 0, clip: c } };
}

/** Where the figure may stand: beside the text on a wide head, below it on a narrow one – `textEnd` is where the text
    ends (px from the top), which depends on the typeface of the device; the bottom belongs to the buttons. */
export function areaOf(w, h, textEnd = 0) {
  if (w >= 1080) return { x: 0.54, y: 0.05, w: 0.43, h: 0.86 };
  const y = Math.min(0.62, Math.max(0.5, (textEnd + 12) / h)); return { x: 0.06, y, w: 0.88, h: 0.87 - y };
}

export async function openStage(head) {
  const canvas = head.querySelector('canvas'); const list = JSON.parse(canvas.dataset.show);
  const APP = new URL(canvas.dataset.app || '../demo/', import.meta.url);
  const load = (file) => import(new URL(`js/${file}`, APP).href);
  const [{ mountStage }, { MOTIONS }, timeline, { TRAINERS }] = await Promise.all(['stage-show.js', 'exercise-motions.js', 'motion-timeline.js', 'trainers.js'].map(load));
  for (const who of Object.values(TRAINERS)) who.base = new URL(who.base, APP).href;
  const items = list.map((x) => ({ ...x, m: MOTIONS[x.id] })); const show = headShow(items, timeline);
  const stage = mountStage(canvas, show, { trainer: canvas.dataset.trainer || 'blond', tone: (seg) => items[seg.i].color });
  if (!stage) return null;

  const name = head.querySelector('[data-stage-name]'); const bars = [...head.querySelectorAll('[data-stage-bar] i')];
  const toggle = head.querySelector('[data-stage-toggle]'); const next = head.querySelector('[data-stage-next]');
  const text = head.querySelector('.hero__text'); let textEnd = 0;
  const measure = () => { textEnd = text ? text.getBoundingClientRect().bottom - head.getBoundingClientRect().top : 0; };
  measure(); if (text && typeof ResizeObserver === 'function') new ResizeObserver(measure).observe(text);
  let T = 0; let last = null; let playing = true; let seen = true; let shown = -1; let raf = 0;
  const draw = () => {
    const st = stateAt(show, T); const out = stage.render(T, st, { area: areaOf(canvas.clientWidth, canvas.clientHeight, textEnd) });
    if (out && out.ready === false) return false;
    head.classList.add('is-live');
    if (st.seg.i !== shown) { shown = st.seg.i; if (name) name.textContent = items[shown].name; }
    bars.forEach((b, i) => { b.style.setProperty('--p', i < shown ? 1 : i > shown || st.seg.kind !== 'work' ? 0 : st.local / st.seg.dur); });
    return true;
  };
  const tick = (now) => {
    raf = 0; const dt = last == null ? 0 : Math.min(0.1, (now - last) / 1000); last = now;
    let ok = true; try { ok = draw(); } catch { stop(); return; }
    if (ok) T = (T + dt) % show.total;
    run();
  };
  const run = () => { if (!raf && playing && seen && !document.hidden) raf = requestAnimationFrame(tick); else if (!raf) last = null; };
  const stop = () => { playing = false; head.classList.remove('is-live'); if (raf) cancelAnimationFrame(raf); stage.destroy(); };
  const label = () => { toggle.setAttribute('aria-label', playing ? toggle.dataset.pause : toggle.dataset.play); toggle.classList.toggle('is-paused', !playing); };
  toggle.addEventListener('click', () => { playing = !playing; last = null; label(); run(); });
  next.addEventListener('click', () => { const { index } = stateAt(show, T); const to = show.segs.slice(index + 1).find((s) => s.kind === 'rest'); T = to ? to.t0 : 0; last = null; if (!playing) { playing = true; label(); } run(); });
  new IntersectionObserver(([e]) => { seen = e.isIntersecting; run(); }).observe(canvas);
  document.addEventListener('visibilitychange', run);
  run();
  return { seek(t) { T = t; }, show };
}

const head = typeof document === 'undefined' ? null : document.querySelector('[data-stage]');
if (head && !matchMedia('(prefers-reduced-motion: reduce)').matches && !(navigator.connection && navigator.connection.saveData)) openStage(head).then((s) => { head.stage = s; }).catch(() => { /* the still picture stays */ });
