/* Service worker: every module and every stylesheet must be in the offline cache.
   If a new module is missing from SHELL_ASSETS, the app does not load offline – the error
   goes unnoticed online and would only become visible to the user without this test. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const root = new URL('../', import.meta.url);
const sw = readFileSync(new URL('service-worker.js', root), 'utf8');
const block = sw.slice(sw.indexOf('const SHELL_ASSETS = ['), sw.indexOf('];', sw.indexOf('const SHELL_ASSETS = [')));
const assets = [...block.matchAll(/'\.\/([^']*)'/g)].map((m) => m[1]).filter(Boolean);

test('SHELL_ASSETS contains all modules and stylesheets', () => {
  const missing = [
    ...readdirSync(new URL('js/', root)).filter((f) => f.endsWith('.js')).map((f) => `js/${f}`),
    ...readdirSync(new URL('css/', root)).filter((f) => f.endsWith('.css')).map((f) => `css/${f}`),
  ].filter((f) => !assets.includes(f));
  assert.deepEqual(missing, [], `Missing from the service worker: ${missing.join(', ')}`);
});

test('SHELL_ASSETS only refers to existing files', () => {
  const dangling = assets.filter((f) => !existsSync(new URL(f, root)));
  assert.deepEqual(dangling, []);
});

// FE-15: The app icons (home screen, manifest) were missing from the offline cache.
test('SHELL_ASSETS contains the app icons from the manifest and index.html', () => {
  const missing = readdirSync(new URL('assets/icons/', root))
    .map((f) => `assets/icons/${f}`).filter((f) => !assets.includes(f));
  assert.deepEqual(missing, [], `Missing from the service worker: ${missing.join(', ')}`);
});

/** Runs the service worker with caches in memory; returns the cache names → stored paths after an update. */
async function update(old) {
  const base = 'http://home/cat-o-fit/';
  const url = (x) => new URL(typeof x === 'string' ? x : x.url, base).href;
  const store = new Map(Object.entries(old).map(([name, files]) => [name, new Set(files.map(url))]));
  const open = async (name) => {
    if (!store.has(name)) store.set(name, new Set());
    const files = store.get(name);
    return { add: async (x) => { files.add(url(x)); }, match: async (x) => (files.has(url(x)) ? {} : undefined) };
  };
  const on = {}, done = [];
  runInNewContext(sw, {
    self: { location: { href: `${base}service-worker.js` }, addEventListener: (type, fn) => { on[type] = fn; }, skipWaiting() {}, clients: { claim() {} } },
    caches: { open, keys: async () => [...store.keys()], delete: async (k) => store.delete(k) },
    fetch: async () => ({ json: async () => ({ de: 'Deutsch' }) }),
    Request: class { constructor(u) { this.url = u; } }, URL, Promise, setTimeout,
  });
  for (const type of ['install', 'activate']) { on[type]({ waitUntil: (p) => done.push(p) }); await Promise.all(done); }
  return Object.fromEntries([...store].map(([name, files]) => [name, [...files].map((f) => f.slice(base.length))]));
}

test('update: the food table stays offline for those who used it, nobody else loads it', async () => {
  const table = 'assets/foods/bls.json', other = 'catofit-v1-/cat-o-fit-acc/-shell';
  assert.ok(!assets.includes(table), 'not part of the shell (600 KB)');
  const used = await update({ 'catofit-v1-/cat-o-fit/-shell': ['js/app.js', table], [other]: ['js/app.js'] });
  const now = Object.keys(used).find((k) => k !== other);
  assert.deepEqual(Object.keys(used).length, 2, 'the own old cache is gone, the one of the other environment is not');
  assert.ok(used[now].includes(table));
  const unused = await update({ 'catofit-v1-/cat-o-fit/-shell': ['js/app.js'], [other]: [table] });
  assert.ok(!unused[now].includes(table), 'the other environment does not count');
});

// FE-15/UI-22: Landscape on tablets and zooming remain allowed.
test('Manifest locks no orientation, index.html no zooming', () => {
  const manifest = JSON.parse(readFileSync(new URL('manifest.webmanifest', root), 'utf8'));
  assert.equal(manifest.orientation, undefined);
  const html = readFileSync(new URL('index.html', root), 'utf8');
  const viewport = (html.match(/<meta name="viewport" content="([^"]*)"/) || [])[1] || '';
  assert.ok(viewport.includes('width=device-width'));
  assert.doesNotMatch(viewport, /user-scalable\s*=\s*no|maximum-scale\s*=\s*1(?![.\d])/);
});
