/* render-exercise-art.mjs — renders the still picture of every exercise with every trainer to
   assets/exercises/<trainer>/<exercise>.webp (what js/exercise-art.js shows in tiles and lists).

   PLAYWRIGHT_MODULE=… node tools/render-exercise-art.mjs            only exercises whose movement changed
   … --all                                                           every picture (after changes to figure, light or camera)
   … --only=squat,plank                                              these exercises
   … --check                                                         renders nothing, says what is out of date

   assets/exercises/stamp.json keeps a checksum of the movement each picture was made from; test/exercise-art.test.js
   fails when a movement changed and its pictures did not. */

import { mkdirSync, readFileSync, writeFileSync, existsSync, readdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import '../test-setup.js';
import { ROOT, withPage } from './page-runner.mjs';
import { stampOf } from './exercise-stamp.mjs';

const { MOTIONS } = await import('../js/exercise-motions.js'); const { TRAINERS } = await import('../js/trainers.js');
const OUT = join(ROOT, 'assets/exercises'); const STAMP = join(OUT, 'stamp.json');
const args = process.argv.slice(2); const only = (args.find((a) => a.startsWith('--only=')) || '').slice(7).split(',').filter(Boolean);
const ids = Object.keys(MOTIONS); const trainers = Object.keys(TRAINERS); const unknown = only.filter((id) => !MOTIONS[id]); if (unknown.length) { console.error('unknown:', unknown.join(', ')); process.exit(1); }
const stamp = existsSync(STAMP) ? JSON.parse(readFileSync(STAMP, 'utf8')) : {}; const file = (who, id) => join(OUT, who, `${id}.webp`);
const stale = ids.filter((id) => stamp[id] !== stampOf(MOTIONS[id]) || trainers.some((who) => !existsSync(file(who, id))));
if (args.includes('--check')) { console.log(stale.length ? `out of date: ${stale.join(', ')}` : 'all pictures are up to date'); process.exit(stale.length ? 1 : 0); }
const todo = only.length ? only : args.includes('--all') ? ids : stale; if (!todo.length) { console.log('all pictures are up to date'); process.exit(0); }

let bytes = 0; const started = Date.now();
await withPage(async (page) => {
  for (const who of trainers) {
    mkdirSync(join(OUT, who), { recursive: true });
    for (const id of todo) { const url = await page.run('/tools/exercise-art.page.js', 'picture', id, who); const data = Buffer.from(url.split(',')[1], 'base64'); writeFileSync(file(who, id), data); bytes += data.length; }
    console.log(`${who}: ${todo.length} pictures`);
  }
});
// Pictures of exercises that no longer exist go; the stamp keeps the order of the names.
for (const who of trainers) for (const f of readdirSync(join(OUT, who))) if (f.endsWith('.webp') && !MOTIONS[f.slice(0, -5)]) rmSync(join(OUT, who, f));
for (const id of todo) stamp[id] = stampOf(MOTIONS[id]);
writeFileSync(STAMP, `${JSON.stringify(Object.fromEntries(ids.filter((id) => stamp[id]).sort().map((id) => [id, stamp[id]])), null, 1)}\n`);
console.log(`${todo.length * trainers.length} pictures, ${(bytes / 1024).toFixed(0)} kB, ${((Date.now() - started) / 1000).toFixed(0)} s`);
