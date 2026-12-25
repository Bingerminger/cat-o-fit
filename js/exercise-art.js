/* =========================================================================
   exercise-art.js — the still picture of an exercise for tiles and lists.

   The pictures are rendered from the same figures and movements as the stage
   (tools/render-exercise-art.mjs): where the movement starts as a ghost, its goal in
   full, the way between them as a trail of light, the working muscles glowing. They are
   transparent; the tile puts them into the light of the category (`color`, motion.css).
   Shown is the trainer the person has chosen for their sessions.
   ========================================================================= */

import { MOTIONS } from './exercise-motions.js';
import { trainerOf } from './trainers.js';
import { settings } from './storage.js';

export const ART_KEYS = Object.keys(MOTIONS);
const idOf = (key) => (MOTIONS[key] ? key : 'squat');

/** The trainer on the pictures. */
export const artTrainer = () => trainerOf((settings() || {}).showTrainer);
/** Where the picture of an exercise lies (the squat stands in for an unknown one). */
export const artUrl = (key, trainer = artTrainer()) => `./assets/exercises/${trainerOf(trainer)}/${idOf(key)}.webp`;

/** The picture as HTML. It is decoration beside the exercise's name, hence without a text of its own. */
export function exerciseArt(key, { color = '', eager = false } = {}) {
  const tone = /^#[0-9a-f]{6}$/i.test(color) ? ` style="--art:${color}"` : '';
  return `<span class="ex-art"${tone}><img src="${artUrl(key)}" alt="" width="432" height="288" decoding="async"${eager ? '' : ' loading="lazy"'} draggable="false"></span>`;
}

/** After a change of the trainer: every picture on the page shows the new one. */
export function repaintPictures(root = document) {
  const to = `/exercises/${artTrainer()}/`;
  root.querySelectorAll('.ex-art').forEach((art) => { const img = art.querySelector('img'); if (!img) return; const src = img.getAttribute('src') || ''; const next = src.replace(/\/exercises\/\w+\//, to); if (next !== src) img.setAttribute('src', next); });
}

let kept = '';
/**
 * Fetches the remaining pictures of the trainer in the background, once per visit, so that the library is complete without a
 * network too (the service worker keeps what was fetched). Not when the device asks to save data.
 */
export function keepPictures({ after = 4000 } = {}) {
  const trainer = artTrainer(); if (kept === trainer || typeof window === 'undefined' || !window.caches || !navigator.serviceWorker || !navigator.serviceWorker.controller) return;
  if (navigator.connection && navigator.connection.saveData) return;
  kept = trainer; const list = ART_KEYS.map((key) => artUrl(key, trainer));
  const next = async () => {
    for (let url = list.shift(); url && kept === trainer; url = list.shift()) { try { if (!(await window.caches.match(url))) await fetch(url); } catch { return; /* offline: the next visit goes on */ } }
  };
  setTimeout(() => { for (let i = 0; i < 3; i++) next(); }, after);
}
