#!/usr/bin/env node
/* Writes the checksum of a trainer's files into its trainer.json. The app asks for them with it in the address, so
   that a browser never puts a stored file of the old figure and the new description together.
     node tools/stamp-trainers.mjs            # after a new export of a figure */
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { TRAINERS } from '../js/trainers.js';

/** The checksum over the vertex data and the textures in a trainer's folder (a URL that ends with a slash). */
export function trainerStamp(dir) {
  const sum = createHash('sha256');
  for (const f of readdirSync(dir).filter((x) => /\.(bin|jpg|png|webp)$/.test(x)).sort()) sum.update(f).update(readFileSync(new URL(f, dir)));
  return sum.digest('hex').slice(0, 12);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  for (const base of new Set(Object.values(TRAINERS).map((t) => t.base))) {
    const dir = new URL(`../${base.replace('./', '')}`, import.meta.url); const file = new URL('trainer.json', dir);
    const doc = JSON.parse(readFileSync(file, 'utf8')); doc.stamp = trainerStamp(dir); writeFileSync(file, JSON.stringify(doc)); console.log(base, doc.stamp);
  }
}
