/* Follow along non-stop (3.23.0): overview, run without tapping until "Done!",
   announcements per section, sound without Web Audio, the picture where the stage cannot be. */
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import * as store from '../js/storage.js';
import { STRENGTH_FOCUS } from '../js/plangen.js';
import { programForUnit, programForWorkout, buildShow } from '../js/show-program.js';
import { findWorkout } from '../js/workouts.js';
import { openShow, voiceLines, cueTones, spokenDose } from '../js/workout-show.js';
import { unlockAudio, tone, speak, keepAwake } from '../js/audio.js';

beforeEach(() => { globalThis.document.body.childNodes = []; });

const unitProgram = () => programForUnit({ type: 'strength', title: 'Ganzkörper', description: STRENGTH_FOCUS[0].desc });

test('Announcements only at start, rest and side switch – during the exercise tones lead', () => {
  const p = unitProgram();
  const show = buildShow(p);
  const text = (kind) => voiceLines(show.segs.find((s) => s.kind === kind), show).map((l) => l.text).join(' | ');
  assert.match(text('ready'), /Los geht's! Zuerst: Kniebeuge, 12 Wiederholungen\./);
  assert.match(text('rest'), /Pause\. Als Nächstes: Liegestütz, 10 Wiederholungen\./);
  assert.match(text('roundRest'), /Runde 1 geschafft\. Durchatmen\. Gleich Runde 2: Kniebeuge\./);
  // On iOS the speech output interrupts the music – nothing is spoken during the exercise.
  for (const s of show.segs.filter((x) => x.kind === 'work')) assert.deepEqual(voiceLines(s, show), []);
  // Repetitions: the last three tick on their start, a low tone at the end.
  const work = show.segs.find((s) => s.kind === 'work');
  const tw = cueTones(work);
  assert.deepEqual(tw.slice(0, 3).map((c) => Math.round(c.at / work.cyc)), [work.reps - 3, work.reps - 2, work.reps - 1]);
  assert.equal(tw[tw.length - 1].at, work.dur);
  // Timed exercise: double tone at "10 seconds left", the last three seconds tick.
  const plank = show.segs.find((s) => s.kind === 'work' && p.items[s.i].id === 'plank');
  const tp = cueTones(plank).map((c) => Math.round((plank.dur - c.at) * 10) / 10);
  assert.deepEqual(tp, [10, 9.8, 3, 2, 1, 0]);
  // Preview: three count tones before the start, start tone exactly at the start.
  const rest = show.segs.find((s) => s.kind === 'rest');
  const tr = cueTones(rest);
  assert.equal(tr.length, 4);
  assert.equal(tr[3].at, rest.dur);
  assert.ok(tr[0].at < tr[1].at && tr[1].at < tr[2].at && tr[2].at < rest.dur);
  assert.equal(spokenDose(p.items[2], p), '10 Wiederholungen pro Seite');
  const wo = programForWorkout(findWorkout('bauch'));
  const sp = buildShow(wo);
  assert.match(voiceLines(sp.segs.find((s) => s.kind === 'switch'), sp)[0].text, /Seitenwechsel/);
});

test('Session: overview → run without tapping → Done!, counts the exercises and offers "Log as done"', () => {
  store.reset && store.reset();
  let finished = null;
  const p = unitProgram();
  const h = openShow(p, { onFinish: (r) => { finished = r; } });
  const txt = () => h.root.textContent;
  assert.match(txt(), /Durchgehend mitmachen/);
  assert.match(txt(), /Ganzkörper/);
  assert.match(txt(), /Kniebeuge.*12×.*Liegestütz.*10×/s);
  assert.match(txt(), /≈ \d+ min · 5 Übungen · 3 Runden/);
  const run = h.start();
  assert.match(txt(), /Gleich geht’s los/);
  assert.match(txt(), /Kniebeuge/);
  const show = run.show;
  const work = show.segs.find((s) => s.kind === 'work');
  run.tick(work.t0 + work.cyc * 1.5);
  assert.match(txt(), /Jetzt/);
  assert.match(txt(), /2von 12|2 von 12|von 12/);
  assert.match(txt(), /Danach.*Liegestütz/s);
  // Pause stops the time, skipping jumps to the next section.
  run.toggle(); const t = run.time; run.tick(20); assert.equal(run.time, t); run.toggle();
  run.skip(1);
  assert.match(txt(), /Pause · als Nächstes/);
  assert.match(txt(), /Liegestütz/);
  // Right to the end, without tapping anything.
  for (let i = 0; i < 4000 && !run.finished; i++) run.tick(1);
  assert.equal(run.finished, true);
  assert.match(txt(), /Geschafft!/);
  assert.match(txt(), /5 Übungen · 3 Runden/);
  assert.ok((store.exerciseUsage().squat || 0) >= 1, 'exercises counted as done');
  const done = h.root.querySelectorAll('button').find((b) => b.textContent.includes('Als erledigt erfassen'));
  assert.ok(done);
  done.click();
  assert.ok(finished && finished.durationSec > 60 && finished.ids.includes('pushup'));
  assert.equal(document.body.childNodes.includes(h.root), false, 'closed');
});

test('Sound without Web Audio and without speech output: nothing throws; the silent switch is overridden', () => {
  const session = {};
  const nav = globalThis.navigator;
  nav.audioSession = session;
  assert.doesNotThrow(() => unlockAudio());
  assert.equal(session.type, 'playback', 'playback instead of ambient sound – also sounds on "silent"');
  unlockAudio({ mix: true });
  assert.equal(session.type, 'ambient', 'own music keeps playing');
  delete nav.audioSession;
  assert.doesNotThrow(() => { tone(880); speak('Test'); keepAwake(true); keepAwake(false); });
});

test('Without the 3D stage the picture of the exercise stands there, in the colour of its category; the counter reads as plain seconds', () => {
  const p = programForWorkout(findWorkout('bauch')); const h = openShow(p); const run = h.start(); const still = h.root.querySelector('.show__still');
  const seen = new Set();
  for (const s of run.show.segs) {
    run.seek(s.t0 + 0.01); const id = p.items[s.i].id; seen.add(id);
    assert.ok(still.innerHTML.includes(`/${id}.webp`), `${id}: ${still.innerHTML.slice(0, 120)}`); assert.match(still.innerHTML, /--art:#[0-9a-f]{6}/);
    if (s.kind === 'work' && s.timed) assert.match(h.root.querySelector('.show__big').textContent, s.dur > 60 ? /^\d:\d\d$/ : /^\d{1,2}$/);
  }
  assert.ok(seen.size > 3); h.close();
});

test('Announcements from voice building blocks: every block exists as a file, every announcement is complete', async () => {
  const { EXERCISES } = await import('../js/exercises.js');
  const { voiceTexts, doseKeys } = await import('../js/voice.js');
  const { WORKOUTS, WORKOUT_CATS } = await import('../js/workouts.js');
  const texts = voiceTexts(EXERCISES);
  for (const e of EXERCISES) assert.ok(texts[`ex-${e.id}`], `Name missing: ${e.id}`);
  assert.deepEqual(doseKeys('12×'), ['reps-12']);
  assert.deepEqual(doseKeys('10× je Seite'), ['reps-10', 'per-side']);
  assert.deepEqual(doseKeys('40 s'), ['sec-40']);
  assert.deepEqual(doseKeys('7 s'), [], 'odd seconds: announcement without an amount instead of a wrong number');
  // Every announcement of every session – from the plan and from all workouts – consists only of existing building blocks.
  const programs = [unitProgram(), ...WORKOUTS.map(programForWorkout)];
  for (const p of programs) {
    const show = buildShow(p);
    for (const s of show.segs) for (const line of voiceLines(s, show)) for (const k of line.keys) assert.ok(texts[k], `${p.title}: building block ${k}`);
  }
  // Catalogue: enough workouts, each with a valid filter.
  assert.ok(WORKOUTS.length >= 20);
  const cats = new Set(WORKOUT_CATS.map((c) => c.key));
  for (const w of WORKOUTS) assert.ok(cats.has(w.cat), `${w.id}: filter ${w.cat}`);
});

test('Recorded voices: every language in VOICE_LANGUAGES has a clip for every building block, and no stray ones', async () => {
  const { existsSync, readdirSync, statSync } = await import('node:fs');
  const { EXERCISES } = await import('../js/exercises.js');
  const { voiceTexts, spokenName, VOICE_LANGUAGES } = await import('../js/voice.js');
  const { setLocale, languages } = await import('../js/i18n.js');
  assert.ok(VOICE_LANGUAGES.includes('de'));
  assert.equal(new Set(VOICE_LANGUAGES).size, VOICE_LANGUAGES.length, 'no language twice');
  const keys = Object.keys(voiceTexts(EXERCISES));
  assert.equal(keys.length, 217);
  try {
    for (const lang of VOICE_LANGUAGES) {
      assert.ok(lang in languages(), `${lang} is a language of the app`);
      await setLocale(lang);
      const texts = voiceTexts(EXERCISES);
      assert.deepEqual(Object.keys(texts), keys, `${lang}: same building blocks as German`);
      const dir = new URL(`../assets/voice/${lang}/`, import.meta.url);
      for (const key of keys) {
        assert.ok(String(texts[key]).trim(), `${lang}: text for ${key}`);
        assert.ok(existsSync(new URL(`${key}.m4a`, dir)), `${lang}: building block missing: ${key}`);
        assert.ok(statSync(new URL(`${key}.m4a`, dir)).size > 1000, `${lang}: ${key} is too short to be speech`);
      }
      assert.deepEqual(readdirSync(dir).filter((f) => f.endsWith('.m4a')).map((f) => f.slice(0, -4)).sort(), [...keys].sort(), `${lang}: no clip without a building block`);
    }
    // Pronunciation help is per language and only where a voice cannot read a name.
    const byId = (id) => EXERCISES.find((e) => e.id === id);
    await setLocale('de'); assert.equal(spokenName(byId('dead_bug')), 'Dedd Bagg');
    await setLocale('fr'); assert.equal(spokenName(byId('step_up')), 'Step-eup');
    await setLocale('en'); assert.equal(spokenName(byId('dead_bug')), byId('dead_bug').name);
    await setLocale('pt-BR'); assert.equal(spokenName(byId('dead_bug')), byId('dead_bug').name);
  } finally { await setLocale('de'); }
});
