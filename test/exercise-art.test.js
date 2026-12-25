/* The still pictures of the exercises: one per exercise and trainer, made from the movement as it is now, in the
   light of the category – and the trainer the person has chosen on all of them. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import * as store from '../js/storage.js';
import { MOTIONS } from '../js/exercise-motions.js';
import { TRAINERS, DEFAULT_TRAINER, loadTrainer } from '../js/trainers.js';
import { ART_KEYS, artUrl, exerciseArt, repaintPictures } from '../js/exercise-art.js';
import { stampOf } from '../tools/exercise-stamp.mjs';
import { trainerStamp } from '../tools/stamp-trainers.mjs';

const DIR = new URL('../assets/exercises/', import.meta.url); const ids = Object.keys(MOTIONS).sort();

test('One picture per exercise and trainer, 432 × 288, small, and none left over', () => {
  for (const who of Object.keys(TRAINERS)) {
    const dir = new URL(`${who}/`, DIR); assert.deepEqual(readdirSync(dir).filter((f) => !f.startsWith('.')).sort(), ids.map((id) => `${id}.webp`).sort(), who);
    let all = 0;
    for (const id of ids) {
      const f = new URL(`${id}.webp`, dir); const b = readFileSync(f); all += statSync(f).size;
      assert.equal(b.toString('latin1', 0, 4) + b.toString('latin1', 8, 12), 'RIFFWEBP', `${who}/${id}`);
      // Extended format (with transparency): width and height minus one, 24 bits each.
      assert.equal(b.toString('latin1', 12, 16), 'VP8X', `${who}/${id}: without transparency`); assert.ok(b[20] & 0x10, `${who}/${id}: alpha`);
      assert.deepEqual([b.readUIntLE(24, 3) + 1, b.readUIntLE(27, 3) + 1], [432, 288], `${who}/${id}`); assert.ok(b.length > 2500 && b.length < 40000, `${who}/${id}: ${b.length} bytes`);
    }
    assert.ok(all < 2_200_000, `${who}: ${all} bytes for the whole library`);
  }
});

test('The pictures show the movements as they are now (else: node tools/render-exercise-art.mjs)', () => {
  const stamp = JSON.parse(readFileSync(new URL('stamp.json', DIR), 'utf8')); assert.deepEqual(Object.keys(stamp).sort(), ids);
  assert.deepEqual(ids.filter((id) => stamp[id] !== stampOf(MOTIONS[id])), [], 'movement changed, picture not');
  // The stamp follows the movement, not the words around it.
  const m = structuredClone(MOTIONS.squat); m.seq[0].cue = 'Something else'; assert.equal(stampOf(m), stamp.squat); m.keys.down.y = (m.keys.down.y || 0) + 0.01; assert.notEqual(stampOf(m), stamp.squat);
});

test('The markup: a lazy picture in the light of the category; an unknown key shows the squat, a strange colour nothing', () => {
  assert.deepEqual([...ART_KEYS].sort(), ids);
  const html = exerciseArt('plank', { color: '#19b9c9' });
  assert.match(html, /^<span class="ex-art" style="--art:#19b9c9"><img src="\.\/assets\/exercises\/\w+\/plank\.webp" alt="" [^>]*loading="lazy"[^>]*><\/span>$/);
  assert.ok(!exerciseArt('plank', { eager: true }).includes('lazy')); assert.ok(exerciseArt('nope').includes('/squat.webp'));
  assert.ok(!exerciseArt('plank', { color: 'red"><script>' }).includes('script'));
});

test('The trainer of the sessions stands on the pictures, and a change repaints what is on the page', () => {
  assert.equal(artUrl('squat'), `./assets/exercises/${DEFAULT_TRAINER}/squat.webp`);
  const box = document.createElement('div'); const wrap = document.createElement('span'); wrap.className = 'ex-art'; const img = document.createElement('img'); img.setAttribute('src', artUrl('lunge')); wrap.appendChild(img); box.appendChild(wrap);
  const before = store.settings().showTrainer;
  try { store.setSetting('showTrainer', 'male'); assert.equal(artUrl('squat'), './assets/exercises/male/squat.webp'); repaintPictures(box); assert.equal(img.getAttribute('src'), './assets/exercises/male/lunge.webp'); } finally { store.setSetting('showTrainer', before || DEFAULT_TRAINER); }
});

test('A figure is loaded in one piece: its description names the state of its files (else: node tools/stamp-trainers.mjs)', async () => {
  const real = { fetch: globalThis.fetch, Image: globalThis.Image }; const asked = [];
  const file = (url) => new URL(`../${url.replace('./', '').split('?')[0]}`, import.meta.url);
  globalThis.fetch = async (url, how = {}) => { asked.push([url, how.cache]); const b = readFileSync(file(url)); return { ok: true, status: 200, json: async () => JSON.parse(b), arrayBuffer: async () => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) }; };
  globalThis.Image = class { set src(url) { asked.push([url]); statSync(file(url)); queueMicrotask(() => this.onload()); } };
  try {
    for (const who of ['blond', 'male']) {
      const { base } = TRAINERS[who]; const dir = new URL(`../${base.replace('./', '')}`, import.meta.url); const stamp = trainerStamp(dir);
      assert.equal(JSON.parse(readFileSync(new URL('trainer.json', dir), 'utf8')).stamp, stamp, who);
      asked.length = 0; await loadTrainer(who); const [first, ...rest] = asked;
      assert.deepEqual(first, [`${base}trainer.json`, 'no-cache']); assert.ok(rest.length >= 4, who);
      for (const [url] of rest) assert.ok(url.startsWith(base) && url.endsWith(`?v=${stamp}`), url);
    }
  } finally { Object.assign(globalThis, real); }
});
