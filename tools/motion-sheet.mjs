/* Check sheets for the movements of the exercises: one row per exercise, its repetition in even steps, drawn by the
   same stage as in the app – for proofreading a movement before it goes into the app.

   PLAYWRIGHT_MODULE=… node tools/motion-sheet.mjs [--only=squat,plank] [--trainer=male] [--steps=8] [--per=8] [--size=240]
                                                   [--shot=1] [--out=<dir>]
   `--shot` takes the second, third … camera of an exercise. Goes with tools/motion-audit.mjs, which measures what the
   eye misses (joints beyond their range, slipping feet, a hand off the bar). */

import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT, withPage } from './page-runner.mjs';
import { MOTIONS } from '../js/exercise-motions.js';

const opt = (name, def) => { const a = process.argv.find((x) => x.startsWith(`--${name}=`)); return a ? a.slice(name.length + 3) : def; };
const only = opt('only', '').split(',').filter(Boolean); const unknown = only.filter((id) => !MOTIONS[id]);
if (unknown.length) { console.error('unknown:', unknown.join(', ')); process.exit(1); }
const ids = only.length ? only : Object.keys(MOTIONS); const per = Number(opt('per', 8)); const out = opt('out', join(ROOT, '.playwright-mcp', 'motion-sheet')); mkdirSync(out, { recursive: true });
const how = { who: opt('trainer', 'blond'), steps: Number(opt('steps', 8)), size: Number(opt('size', 240)), shot: Number(opt('shot', 0)) };

await withPage(async (page) => {
  for (let i = 0; i < ids.length; i += per) {
    const file = join(out, `motion-sheet-${String(i / per + 1).padStart(2, '0')}.png`);
    writeFileSync(file, Buffer.from((await page.run('/tools/motion-sheet.page.js', 'sheet', ids.slice(i, i + per), how)).split(',')[1], 'base64')); console.log('✓', file);
  }
});
