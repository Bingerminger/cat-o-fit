/* =========================================================================
   trainers.js — who shows the exercises: the figures, their kit, and loading them.

   A trainer is a model (a folder with trainer.json, trainer.bin and textures) and the
   colours of kit, hair and eyes on it. The same three figures lead the session, move in
   the preview of an exercise and stand on the pictures of the library
   (tools/render-exercise-art.mjs).
   ========================================================================= */

import { parseModel } from './skeleton.js';

/** A colour '#rrggbb' as linear light. */
export const linear = (hex) => [1, 3, 5].map((i) => (parseInt(hex.slice(i, i + 2), 16) / 255) ** 2.2);

/** `palette`: top, leggings, trim (linear) · hair [dark strand, bright strand] (linear) · hue of the iris. */
export const TRAINERS = {
  blond: { base: './assets/trainer/', palette: { top: linear('#f2584f'), legs: linear('#1f2a55'), trim: linear('#ffb0a0'), hair: [linear('#8a5a30'), linear('#e9c683')], brow: [0.12, 0.066, 0.03] } },
  red: { base: './assets/trainer/', palette: { top: linear('#118a7e'), legs: linear('#23293a'), trim: linear('#8ff0dc'), hair: [linear('#6a1f10'), linear('#d9682c')], iris: -0.2, brow: [0.13, 0.04, 0.012] } },
  male: { base: './assets/trainer-m/', palette: { top: linear('#2f6df0'), legs: linear('#20242f'), trim: linear('#a9c8ff'), hair: [linear('#241811'), linear('#4a3426')] } },
};
export const DEFAULT_TRAINER = 'blond';
/** A valid name of a trainer for what stands in the settings. */
export const trainerOf = (name) => (TRAINERS[name] ? name : DEFAULT_TRAINER);

const loads = new Map();
/** The model of a trainer with its texture images – fetched once; a failed attempt may be repeated. */
export function loadTrainer(name = DEFAULT_TRAINER) {
  const { base } = TRAINERS[trainerOf(name)]; let loading = loads.get(base);
  if (!loading) {
    loading = (async () => {
      const get = async (url, how) => { const r = await fetch(url, how); if (!r.ok) throw new Error(`${url}: ${r.status}`); return r; };
      // The description is always asked for; it names the state of the other files. Without that a browser could combine
      // it with stored files of an earlier figure (over plain http there is no service worker that asks again).
      const doc = await (await get(`${base}trainer.json`, { cache: 'no-cache' })).json(); const at = (file) => `${base}${file}${doc.stamp ? `?v=${doc.stamp}` : ''}`;
      const bin = await (await get(at('trainer.bin'))).arrayBuffer();
      const model = parseModel(doc, bin); const images = {};
      await Promise.all([...new Set(model.meshes.map((m) => m.texture).filter(Boolean))].map((file) => new Promise((done, fail) => {
        const img = new Image(); img.onload = () => { images[file] = img; done(); }; img.onerror = () => fail(new Error(`texture ${file}`)); img.src = at(file);
      })));
      return { model, images };
    })();
    loads.set(base, loading); loading.catch(() => { loads.delete(base); });
  }
  return loading;
}
