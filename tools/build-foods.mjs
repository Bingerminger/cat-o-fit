#!/usr/bin/env node
/* =========================================================================
   build-foods.mjs — the food table of the app (assets/foods/bls.json) from the
   official download of the German nutrient database (Bundeslebensmittelschlüssel,
   BLS 4.0, Max Rubner-Institut, CC BY 4.0).

   Only what the food diary uses is kept: the German and the English name, kcal
   and protein per 100 g. The download itself (14 MB) does not belong in the
   repository:

     1. https://blsdb.de/download → unpack → BLS_4_0_Daten_2025_DE.xlsx
     2. node tools/build-foods.mjs path/to/BLS_4_0_Daten_2025_DE.xlsx

   The tool stops if the file is not the one it was written for (checksum, columns,
   number of foods, energy values that do not fit the nutrients) – a new edition of
   the database gets a look by a person first.
   ========================================================================= */

import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { inflateRawSync } from 'node:zlib';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
export const OUT = join(ROOT, 'assets', 'foods', 'bls.json');
const SHA256 = '524bbefe25b691f5cb3de7a9f3e27fa2967aebfeabf217d99414ba7806e78c60';
const FOODS = 7140;

/** Source, licence and what was changed – part of the file, because CC BY asks for all three. */
export const NOTICE = {
  title: 'Bundeslebensmittelschlüssel (BLS), Version 4.0 — Deutsche Nährstoffdatenbank',
  source: 'Max Rubner-Institut (2025): Bundeslebensmittelschlüssel (BLS), Version 4.0 — Deutsche Nährstoffdatenbank. Karlsruhe. DOI: 10.25826/Data20251217-134202-0',
  url: 'https://doi.org/10.25826/Data20251217-134202-0',
  license: 'CC BY 4.0',
  licenseUrl: 'https://creativecommons.org/licenses/by/4.0/',
  changes: 'Shortened for Cat-O-Fit: names (German, English), energy in kcal and protein in g per 100 g only; values rounded, traces and values below the detection limit counted as 0; the spelling “Potatoe” corrected.',
  columns: ['de', 'en', 'kcal', 'protein'],
};

/** One file out of a ZIP archive (an .xlsx is one). js/zip.js stops at 64 MB per file, this sheet has 100 MB. */
export function zipEntry(buf, name) {
  let end = buf.length - 22;
  while (end >= 0 && buf.readUInt32LE(end) !== 0x06054b50) end--;
  if (end < 0) throw new Error('not a ZIP archive');
  let p = buf.readUInt32LE(end + 16);
  for (let n = buf.readUInt16LE(end + 10); n > 0; n--) {
    const method = buf.readUInt16LE(p + 10), size = buf.readUInt32LE(p + 20), at = buf.readUInt32LE(p + 42);
    const nameLen = buf.readUInt16LE(p + 28), skip = buf.readUInt16LE(p + 30) + buf.readUInt16LE(p + 32);
    if (buf.toString('utf8', p + 46, p + 46 + nameLen) === name) {
      const start = at + 30 + buf.readUInt16LE(at + 26) + buf.readUInt16LE(at + 28);
      const raw = buf.subarray(start, start + size);
      return (method === 8 ? inflateRawSync(raw) : raw).toString('utf8');
    }
    p += 46 + nameLen + skip;
  }
  throw new Error(`${name} is missing from the archive`);
}

const ENTITY = { lt: '<', gt: '>', quot: '"', apos: "'", amp: '&' };
const unescapeXml = (s) => s.replace(/&(?:#x([\da-f]+)|#(\d+)|(lt|gt|quot|apos|amp));/gi, (_, hex, dec, word) => (word ? ENTITY[word.toLowerCase()] : String.fromCodePoint(hex ? parseInt(hex, 16) : +dec)));
const texts = (xml) => unescapeXml([...xml.matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)].map((m) => m[1]).join(''));

/** Rows of the first sheet as arrays, column A = index 0. */
export function sheetRows(xlsx) {
  const shared = [...zipEntry(xlsx, 'xl/sharedStrings.xml').matchAll(/<si>([\s\S]*?)<\/si>/g)].map((m) => texts(m[1]));
  const column = (ref) => [...ref].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0) - 1;
  const rows = [];
  for (const [, row] of zipEntry(xlsx, 'xl/worksheets/sheet1.xml').matchAll(/<row [^>]*>([\s\S]*?)<\/row>/g)) {
    const cells = [];
    for (const [, ref, attrs, body = ''] of row.matchAll(/<c r="([A-Z]+)\d+"([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const v = (body.match(/<v>([\s\S]*?)<\/v>/) || [])[1];
      cells[column(ref)] = /t="s"/.test(attrs) ? shared[+v] : /t="inlineStr"/.test(attrs) ? texts(body) : v === undefined ? '' : unescapeXml(v);
    }
    rows.push(cells);
  }
  return rows;
}

/** A value of the table: number, 0 for traces and values below the detection limit, null for “no data” (documentation, 4.4). */
export function value(cell) {
  const s = String(cell ?? '').trim();
  if (s === '' || s === '-') return null;
  if (/^(TR|<\s*LO[DQ].*)$/.test(s)) return 0;
  const n = Number(s);
  if (!Number.isFinite(n) || n < 0) throw new Error(`unknown value “${s}”`);
  return n;
}

const clean = (s) => String(s || '').replace(/\s+/g, ' ').trim();
const round1 = (n) => (n === null ? null : Math.round(n * 10) / 10);

/** The rows of the app's table: [German name, English name, kcal, protein in g], per 100 g. */
export function foodsFrom(rows) {
  const head = rows[0].map(clean);
  const col = (re) => {
    const hits = head.flatMap((h, i) => (re.test(h) ? [i] : []));
    if (hits.length !== 1) throw new Error(`column ${re}: ${hits.length} matches`);
    return hits[0];
  };
  const de = col(/^Lebensmittelbezeichnung$/), en = col(/^Food name$/i);
  const [kcal, prot, fat, carb, polyol, fibre, alcohol, acids] = ['ENERCC', 'PROT625', 'FAT', 'CHO', 'POLYL', 'FIBT', 'ALC', 'OA']
    .map((code) => col(new RegExp(`^${code} .*\\[(kcal|g)/100g\\]$`)));
  let off = 0;
  const foods = rows.slice(1).filter((r) => clean(r[de])).map((r) => {
    const n = (i) => value(r[i]) ?? 0;
    const k = value(r[kcal]);
    if (k === null || !clean(r[en])) throw new Error(`${r[de]}: no energy value or English name`);
    // The formula of the documentation (5.2) as a check that the columns are the right ones. A few sweets differ
    // (33 in version 4.0: the carbohydrates of glucose syrup are not all in CHO) – the published energy value counts.
    const sum = n(prot) * 4 + n(fat) * 9 + (n(carb) - n(polyol)) * 4 + n(fibre) * 2 + n(alcohol) * 7 + n(acids) * 3 + n(polyol) * 2.4;
    if (Math.abs(sum - k) > Math.max(6, k * 0.03)) off++;
    return [clean(r[de]), clean(r[en]).replace(/\bPotatoe\b/g, 'Potato'), Math.round(k), round1(value(r[prot]))];
  });
  if (off > foods.length / 100) throw new Error(`energy does not fit the nutrients in ${off} of ${foods.length} foods`);
  return foods;
}

/** The file: one food per line, so a new edition shows up readably in a diff. */
export const fileText = (foods) => `${JSON.stringify(NOTICE).slice(0, -1)},"foods":[\n${foods.map((f) => JSON.stringify(f)).join(',\n')}\n]}\n`;

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const path = process.argv[2];
  if (!path) { console.error('usage: node tools/build-foods.mjs BLS_4_0_Daten_2025_DE.xlsx'); process.exit(2); }
  const xlsx = readFileSync(path);
  const sum = createHash('sha256').update(xlsx).digest('hex');
  if (sum !== SHA256) { console.error(`Not the file this tool was written for (sha256 ${sum}).`); process.exit(1); }
  const foods = foodsFrom(sheetRows(xlsx));
  if (foods.length !== FOODS) { console.error(`${foods.length} foods instead of ${FOODS}.`); process.exit(1); }
  const text = fileText(foods);
  mkdirSync(dirname(OUT), { recursive: true });
  writeFileSync(OUT, text);
  console.log(`${foods.length} foods, ${Math.round(text.length / 1024)} KB → ${OUT}`);
}
