#!/usr/bin/env node
/* =========================================================================
   render-site-media.mjs — the films and pictures of the project site: the real app, operated step by step.

   Every scene runs in a fresh instance with the fictional persona of the documentation pictures
   (render-screenshots.mjs: own server with an empty data folder, fixed day, everything outside blocked).
   It is recorded picture by picture: a tap, a letter, a step of an animation, then the next picture. How fast
   this machine is plays no part, the film never stutters. No sound.

     node tools/render-site-media.mjs                       # everything
     node tools/render-site-media.mjs --only food,labs      # only these (scenes, pictures, "stage")
     node tools/render-site-media.mjs --lang de --scheme light
     node tools/render-site-media.mjs --out /tmp/media      # instead of docs/assets/site

   Result: <out>/<lang>/<scene>[-dark].mp4 (H.264, 780 × 1688) and its last picture as <scene>[-dark].webp – the
   still that stands there until the film runs, and for everybody who has reduced motion switched on. Pictures
   come as .webp only. "stage" are the two stills of the 3D stage at the top of the page (stage-wide, stage-tall).

   Run it after every version bump, like render-screenshots.mjs. Needs PHP, Playwright (see there) and ffmpeg
   with libx264; installs nothing.
   ========================================================================= */

import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { withPage } from './page-runner.mjs';
import { startServer, openBrowser, helpers, labels, onboarding, ingestAppleHealth, DAY as MOMENT } from './render-screenshots.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const opt = (name, fallback) => { const i = args.indexOf(`--${name}`); return i >= 0 && args[i + 1] ? args[i + 1] : fallback; };
const list = (name, fallback) => opt(name, fallback).split(',').filter(Boolean);

const SIZE = { width: 390, height: 844 };
const FPS = 30;
const DAY = MOMENT.slice(0, 10);
const STEP = 1000 / FPS;

/* ------------------------------ Recorder ------------------------------ */

/** Takes the pictures of a scene. Each has a duration; unchanged seconds cost one picture. */
async function recorder(page, context, dir) {
  const cdp = await context.newCDPSession(page);
  await page.setViewportSize(SIZE);
  await cdp.send('Emulation.setDeviceMetricsOverride', { ...SIZE, deviceScaleFactor: 2, mobile: true });
  const frames = [];
  const shoot = async (ms) => {
    const file = join(dir, `${String(frames.length).padStart(5, '0')}.png`);
    await page.screenshot({ path: file, scale: 'device', caret: 'initial' });
    frames.push({ file, ms });
  };
  /** The finger: a soft disc that comes, presses and goes. */
  await page.addStyleTag({ content: `
    #film-finger { position: fixed; z-index: 99999; width: 46px; height: 46px; margin: -23px 0 0 -23px; border-radius: 50%; pointer-events: none;
      background: rgba(22, 27, 33, .30); box-shadow: 0 0 0 2px rgba(255, 255, 255, .75), 0 6px 18px rgba(0, 0, 0, .25); opacity: 0; }` });
  const finger = (x, y, opacity, scale) => page.evaluate(([x, y, o, s]) => {
    let f = document.getElementById('film-finger');
    if (!f) { f = document.createElement('div'); f.id = 'film-finger'; document.body.append(f); }
    Object.assign(f.style, { left: `${x}px`, top: `${y}px`, opacity: o, transform: `scale(${s})` });
  }, [x, y, opacity, scale]);

  const film = {
    frames,
    /** The picture stays for a while. */
    hold: (ms) => shoot(ms),
    /** Plays the running CSS animations in even steps, at most `ms` long. */
    async play(ms = 420) {
      const longest = await page.evaluate((max) => {
        const all = document.getAnimations().filter((a) => a.effect && a.effect.getComputedTiming().activeDuration !== Infinity);
        window.__film = all; let end = 0;
        for (const a of all) { a.pause(); a.currentTime = 0; const t = a.effect.getComputedTiming(); end = Math.max(end, Number(t.endTime) || 0); }
        return Math.min(max, end);
      }, ms);
      for (let t = 0; t < longest; t += STEP) {
        await page.evaluate((at) => { for (const a of window.__film) { try { a.currentTime = at; } catch { /* already gone */ } } }, t);
        await shoot(STEP);
      }
      await page.evaluate(() => { for (const a of window.__film || []) { try { a.finish(); } catch { a.cancel(); } } window.__film = null; });
    },
    /** Taps an element: the finger comes, presses, and what then happens plays. */
    async tap(target, { after = 500, play = 420 } = {}) {
      await film.reveal(target);
      const box = await target.boundingBox(); if (!box) throw new Error('Nothing to tap.');
      const x = box.x + Math.min(box.width / 2, 170); const y = box.y + box.height / 2;
      for (const [o, s] of [[0.35, 1.5], [0.7, 1.25], [1, 1.05], [1, 0.92], [1, 0.84]]) { await finger(x, y, o, s); await shoot(STEP); }
      await shoot(90);
      await target.click({ timeout: 4000 });
      await finger(x, y, 0.6, 1);
      await film.play(play);
      await finger(x, y, 0, 1.3);
      await page.waitForTimeout(120);
      await shoot(after);
    },
    /** Scrolls a sheet until the element stands clear of its foot. */
    async reveal(target) {
      const by = await target.evaluate((e) => {
        let p = e.parentElement; while (p && p !== document.body && !(p.scrollHeight > p.clientHeight + 4 && /auto|scroll/.test(getComputedStyle(p).overflowY))) p = p.parentElement;
        if (!p || p === document.body) return 0;
        p.setAttribute('data-film-scroll', ''); const a = e.getBoundingClientRect(); const b = p.getBoundingClientRect(); const foot = 110;
        return a.bottom > b.bottom - foot ? a.bottom - (b.bottom - foot) + 60 : a.top < b.top + 10 ? a.top - b.top - 60 : 0;
      });
      if (Math.abs(by) > 1) await film.scroll(by, { selector: '[data-film-scroll]', ms: 500, after: 250 });
      await page.evaluate(() => { const p = document.querySelector('[data-film-scroll]'); if (p) p.removeAttribute('data-film-scroll'); });
    },
    /** Types letter by letter, with the slight unevenness of a hand. */
    async type(target, text, { after = 500 } = {}) {
      let i = 0;
      for (const ch of text) {
        await target.press(ch === ' ' ? 'Space' : ch, { delay: 0 }).catch(() => target.pressSequentially(ch));
        await page.waitForTimeout(25); await shoot(60 + ((i++ * 37) % 5) * 16);
      }
      await page.waitForTimeout(150); await shoot(after);
    },
    /** Scrolls the page (or a sheet) by `dy`, gently at both ends. */
    async scroll(dy, { selector = null, ms = 700, after = 500 } = {}) {
      const start = await page.evaluate((s) => (s ? document.querySelector(s).scrollTop : window.scrollY), selector);
      const n = Math.round(ms / STEP);
      for (let i = 1; i <= n; i++) {
        const u = i / n; const e = u < 0.5 ? 4 * u ** 3 : 1 - ((-2 * u + 2) ** 3) / 2;
        await page.evaluate(([s, y]) => { if (s) document.querySelector(s).scrollTop = y; else window.scrollTo(0, y); }, [selector, start + dy * e]);
        await shoot(STEP);
      }
      await shoot(after);
    },
  };
  return film;
}

/** Pictures → MP4. Every picture comes with its duration (concat list), the film has a fixed rate. */
function encode(frames, out) {
  const dir = dirname(frames[0].file);
  const lines = ['ffconcat version 1.0'];
  for (const f of frames) lines.push(`file '${f.file}'`, `duration ${(f.ms / 1000).toFixed(4)}`);
  lines.push(`file '${frames.at(-1).file}'`);
  writeFileSync(join(dir, 'list.txt'), lines.join('\n'));
  execFileSync('ffmpeg', ['-loglevel', 'error', '-y', '-safe', '0', '-f', 'concat', '-i', join(dir, 'list.txt'),
    '-vf', `fps=${FPS},scale=out_color_matrix=bt709:out_range=tv,format=yuv420p`, '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv', '-c:v', 'libx264', '-preset', 'slow', '-crf', '24', '-tune', 'animation',
    '-profile:v', 'high', '-movflags', '+faststart', '-an', out]);
}

/* ------------------------------ Scenes ------------------------------ */

/** What is typed, per language. */
const TYPED = {
  de: { rice: '250 g Reis', chicken: ', 150 g Hähn', chickenPick: /Hähnchenbrustfilet gebraten/i, glucose: '5.9', wed: 'Mi', thu: 'Do' },
  en: { rice: '250 g rice', chicken: ', 150 g chicken breast', chickenPick: /Chicken breast.*(fried|grilled)/i, glucose: '5.9', wed: 'Wed', thu: 'Thu' },
};

export const SCENES = {
  /** What was on the plate: write freely, take one from the table, done. */
  async food({ page, h, L, film, typed }) {
    // A day that has just begun: breakfast and a snack are in, lunch is missing.
    await h.withStore((store, day) => { store.get('diary').filter((d) => d.date === day).slice(0, -2).forEach((d) => store.remove('diary', d.id)); }, DAY);
    await h.go('#/nutrition');
    const open = page.getByRole('button', { name: L('nutrition.logEaten') }).first();
    await open.evaluate((e) => window.scrollTo(0, e.getBoundingClientRect().top + window.scrollY - 520)); await h.settle(200);
    await film.hold(900);
    await film.tap(open, { after: 500 });
    const box = page.locator('#modal-root input').first(); await box.focus();
    await film.type(box, typed.rice, { after: 1700 });
    await film.type(box, typed.chicken, { after: 900 });
    const hit = page.locator('#modal-root button', { hasText: typed.chickenPick }).first();
    await film.tap(hit, { after: 1600 });
    await film.tap(page.locator('#modal-root .btn--primary').last(), { after: 2600 });
  },

  /** The club moves its training by a day: the plan is calculated again from today and lays itself around it. */
  async plan({ page, h, L, film, typed }) {
    await h.go('#/plan/demo-e1'); await film.hold(1000);
    await film.tap(page.getByRole('button', { name: L('plans.adjust') }).first(), { after: 900 });
    const day = (n) => page.locator('#modal-root .day-pick button, #modal-root [role=group] button, #modal-root button').filter({ hasText: new RegExp(`^${n}$`) }).first();
    await film.tap(day(typed.wed), { after: 450 });
    await film.tap(day(typed.thu), { after: 800 });
    await film.tap(page.locator('#modal-root button', { hasText: L('plans.applyAndCalc') }).first(), { after: 1300 });
    const weeks = page.locator('.section-head__title', { hasText: L('plans.weekOverview') }).first();
    await film.scroll(await weeks.evaluate((e) => e.getBoundingClientRect().top) - 70, { ms: 1300, after: 500 });
    await film.tap(page.getByText('W4', { exact: true }).first(), { after: 300 });
    await film.scroll(await page.getByText('W4', { exact: true }).first().evaluate((e) => e.getBoundingClientRect().top) - 100, { ms: 800, after: 3400 });
  },

  /** A value from the lab report: entered, asked whether fasting, put in its place. */
  async labs({ page, h, L, film, typed }) {
    await h.go('#/labor'); await h.scrollToText(L('labsView.yourValues'), '.section-head__title'); await film.hold(900);
    await film.tap(page.getByText(L('labsView.logValue')).first(), { after: 300 });
    await page.locator('#modal-root select').first().selectOption({ label: L('labs.analyte.glucose.label') }); await h.settle(150); await film.hold(900);
    const value = page.locator('#modal-root input[type=number]').first(); await value.focus();
    await film.type(value, typed.glucose, { after: 700 });
    await film.tap(page.locator('#modal-root [role=radio]', { hasText: new RegExp(`^${L('labsView.fastingYes')}$`) }).first(), { after: 700 });
    await film.tap(page.locator('#modal-root .btn--primary').last(), { after: 500 });
    const row = page.locator('.list-item', { hasText: L('labs.analyte.glucose.label') }).first();
    const top = await row.evaluate((e) => e.getBoundingClientRect().top); await film.scroll(top - 130, { after: 500 });
    await film.tap(row, { after: 3200 });
  },

  /** How hard was it? One tap, and the load counts what was felt. */
  async coach({ page, h, L, film, server }) {
    await h.go('#/import'); await page.getByRole('button', { name: L('healthImport.enable'), exact: true }).click(); await h.settle();
    await ingestAppleHealth(h, server.base);
    await h.go('#/'); await film.hold(900);
    const ask = page.getByText(L('dashboardCoach.rpeAskTitle')).first(); const top = await ask.evaluate((e) => e.getBoundingClientRect().top);
    await film.scroll(top - 150, { after: 700 });
    await film.tap(page.getByRole('button', { name: new RegExp(`^${L('rpe.hard')}`) }).first(), { after: 700 });
    await h.settle(200); await film.scroll(-await page.evaluate(() => window.scrollY), { ms: 700, after: 2600 });   // the coach has something to say now
    const load = page.locator('.section-head__title', { hasText: L('dashboard.loadForm') }).first();
    await film.scroll(await load.evaluate((e) => e.getBoundingClientRect().top) - 70, { ms: 900, after: 3000 });
  },

  /** A session at a stretch: the last seconds of the break, the countdown, the first repetitions. */
  async follow({ page, film }) {
    // The player lives on performance.now() and requestAnimationFrame – here both tick once per picture.
    await page.evaluate(`(async () => {
      let now = performance.now(); let queue = []; let id = 0;
      performance.now = () => now;
      window.requestAnimationFrame = (fn) => { queue.push([++id, fn]); return id; };
      window.cancelAnimationFrame = (n) => { queue = queue.filter(([k]) => k !== n); };
      window.__tick = (ms) => { now += ms; const q = queue; queue = []; for (const [, fn] of q) fn(now); };
      const [{ openShow }, { programForWorkout }, { findWorkout }, { loadTrainer }] = await Promise.all([import('/js/workout-show.js'), import('/js/show-program.js'), import('/js/workouts.js'), import('/js/trainers.js')]);
      await loadTrainer();
      const run = openShow(programForWorkout(findWorkout('ganzkoerper'))).start(); window.__run = run;
      const work = run.show.segs.find((x) => x.kind === 'work');
      run.seek(work.t0 - 4.2);
    })()`);
    await page.waitForTimeout(600);
    for (let i = 0; i < 40; i++) await page.evaluate((ms) => window.__tick(ms), 1000 / 30);   // the camera settles
    await page.evaluate(() => { const w = window.__run.show.segs.find((x) => x.kind === 'work'); window.__run.seek(w.t0 - 3.4); });
    for (let i = 0; i < 30 * 11; i++) { await page.evaluate((ms) => window.__tick(ms), 1000 / 30); await film.hold(1000 / 30); }
  },
};

/** Pictures without a film. */
const PICTURES = { today: '#/', cycle: '#/zyklus', shopping: '#/shopping', team: '#/family' };
/** The stage looks the same in both schemes. */
const ONE_LOOK = new Set(['follow']);

/** The stills of the stage at the top of the page, drawn by the page's own module (tools/site/stage.js). */
async function stageStills(out) {
  const { STAGE } = await import('./site/content.mjs'); mkdirSync(out, { recursive: true });
  await import('../test-setup.js'); const { EXERCISES, categoryMeta } = await import('../js/exercises.js');
  const show = [{ id: STAGE[0], name: '', color: categoryMeta(EXERCISES.find((e) => e.id === STAGE[0]).category).color }];
  for (const [name, width, height, scale] of [['stage-wide', 1600, 840, 1], ['stage-tall', 390, 980, 2]]) {
    await withPage(async (page) => {
      const cdp = await page.context().newCDPSession(page); await cdp.send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: scale, mobile: false });
      await page.evaluate(async ({ show, width, height }) => {
        document.body.style.margin = '0';
        document.body.innerHTML = `<div data-head><canvas data-app="/" style="display:block;width:${width}px;height:${height}px"></canvas><button data-stage-toggle></button><button data-stage-next></button></div>`;
        const head = document.querySelector('[data-head]'); head.querySelector('canvas').dataset.show = JSON.stringify(show);
        const { openStage } = await import('/tools/site/stage.js'); window.__stage = await openStage(head);
      }, { show, width, height });
      await page.waitForSelector('.is-live'); await page.evaluate(() => window.__stage.seek(0.9)); await page.waitForTimeout(500);
      const png = (await page.locator('canvas').screenshot({ scale: 'device' })).toString('base64');
      writeFileSync(join(out, `${name}.webp`), await webp(page, png, 0.84)); console.log(`✓ ${name}`);
    });
  }
}

/** A PNG (base64) as WebP, encoded by the browser. */
async function webp(page, png, quality = 0.86) {
  return Buffer.from(await page.evaluate(async ([b64, q]) => {
    const img = new Image(); img.src = `data:image/png;base64,${b64}`; await img.decode();
    const c = document.createElement('canvas'); c.width = img.width; c.height = img.height; c.getContext('2d').drawImage(img, 0, 0);
    return c.toDataURL('image/webp', q).split(',')[1];
  }, [png, quality]), 'base64');
}

/* ------------------------------ Main ------------------------------ */

async function record(scene, lang, scheme, out) {
  const server = await startServer();
  const { browser, context, page } = await openBrowser({ base: server.base, lang });
  const dir = mkdtempSync(join(tmpdir(), 'catofit-film-'));
  try {
    const h = helpers(page, { out: dir, only: ['none'] }); const L = labels(lang);
    await onboarding(page, h, L);
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: PICTURES[scene] ? 'reduce' : 'no-preference' });
    page.setDefaultTimeout(8000);
    const film = await recorder(page, context, dir);
    if (PICTURES[scene]) { await h.go(PICTURES[scene]); await h.settle(450); } else await SCENES[scene]({ page, h, L, film, typed: TYPED[lang], lang, server });
    mkdirSync(join(out, lang), { recursive: true });
    const name = `${scene}${scheme === 'dark' ? '-dark' : ''}`; const file = join(out, lang, `${name}.mp4`);
    if (film.frames.length) encode(film.frames, file);
    writeFileSync(join(out, lang, `${name}.webp`), await webp(page, (await page.screenshot({ scale: 'device', caret: 'hide' })).toString('base64')));
    const s = film.frames.reduce((a, f) => a + f.ms, 0) / 1000;
    console.log(film.frames.length ? `✓ ${lang}/${name}: ${s.toFixed(1)} s, ${film.frames.length} pictures, ${Math.round(statSync(file).size / 1024)} KB` : `✓ ${lang}/${name}`);
  } finally { await browser.close(); server.stop(); if (!args.includes('--keep')) rmSync(dir, { recursive: true, force: true }); else console.log(dir); }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (spawnSync('ffmpeg', ['-version'], { stdio: 'ignore' }).error) { console.error('ffmpeg is missing (macOS: brew install ffmpeg). This tool installs nothing.'); process.exit(2); }
  const out = resolve(opt('out', join(ROOT, 'docs', 'assets', 'site')));
  const all = [...Object.keys(SCENES), ...Object.keys(PICTURES), 'stage']; const only = list('only', all.join(','));
  const unknown = only.filter((x) => !all.includes(x)); if (unknown.length) { console.error(`Unknown: ${unknown.join(', ')}. There is ${all.join(', ')}.`); process.exit(2); }
  const jobs = only.filter((x) => x !== 'stage').flatMap((s) => list('lang', 'en,de').flatMap((l) => list('scheme', 'light,dark').filter((k) => k === 'light' || !ONE_LOOK.has(s)).map((k) => [s, l, k])));
  let failed = 0;
  // A few at a time: each has its own server and browser.
  const work = async () => { for (let j = jobs.shift(); j; j = jobs.shift()) { try { await record(...j, out); } catch (e) { failed++; console.error(`✗ ${j.join(' ')}: ${e.message.split('\n').slice(0, 12).join('\n    ')}`); } } };
  await Promise.all(Array.from({ length: Math.min(3, jobs.length) }, work));
  // Last: it loads the test environment for the colours, and that replaces fetch in this process.
  if (only.includes('stage')) await stageStills(out);
  process.exitCode = failed ? 1 : 0;
}
