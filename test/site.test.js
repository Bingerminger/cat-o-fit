/* The project site on GitHub Pages (tools/build-site.mjs, since 4.2): start page in English and
   German, the demo under demo/, a 404 page and a worker that retires the demo's old service worker.
   - the built site keeps every rule (S1–S8, see the head of build-site.mjs),
   - each rule fires on a broken page (so a passing check means something),
   - old demo addresses lead to the demo or the German start page,
   - the retiring worker deletes only the caches of the old address, never the demo's,
   - the live stage at the top gets a session it can play, in every exercise the page names,
   - every file the claims register names as evidence exists. */
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { buildSite, checkSite, imageSize, legacyTarget, RETIRE_WORKER, visibleText } from '../tools/build-site.mjs';
import { STAGE, TEXT } from '../tools/site/content.mjs';
import { headShow, stateAt, areaOf } from '../tools/site/stage.js';
import { MOTIONS } from '../js/exercise-motions.js';
import { cycleOf, introOf } from '../js/motion-timeline.js';

let out;
let built;
before(async () => {
  out = mkdtempSync(join(tmpdir(), 'catofit-site-test-'));
  built = await buildSite(out);
});
after(() => rmSync(out, { recursive: true, force: true }));

test('SITE-01: the built site keeps every rule', () => {
  assert.deepEqual(checkSite(out, built), []);
  for (const f of ['index.html', 'de/index.html', '404.html', 'service-worker.js', 'demo/index.html', 'assets/style.css', 'assets/site.js', 'assets/stage.js', 'assets/stage-wide.webp', 'assets/banner.png']) {
    assert.ok(existsSync(join(out, f)), `${f} is missing`);
  }
  assert.match(readFileSync(join(out, 'demo', 'index.html'), 'utf8'), /<html[^>]*data-demo/, 'the demo is built in demo mode');
});

test('SITE-02: each rule fires on a broken page', () => {
  const en = built.pages['index.html'];
  const broken = (rule, page, claims = built.claims, fig = built.fig) => {
    const problems = checkSite(out, { pages: { ...built.pages, 'index.html': page }, claims, fig });
    assert.ok(problems.some((p) => p.startsWith(`${rule}:`)), `${rule} did not fire:\n${problems.join('\n')}`);
  };
  const body = (extra) => en.replace('</main>', `${extra}</main>`);
  broken('S1', body('<script src="https://cdn.example.org/x.js"></script>'));
  broken('S1', en.replace('<link rel="stylesheet" href="assets/style.css">', '<link rel="stylesheet" href="https://fonts.example.org/a.css">'));
  broken('S2', body('<img src="assets/en/missing.png" width="1" height="1" alt="x">'));
  broken('S2', body('<a href="#nowhere">x</a>'));
  broken('S2', body('<a href="nothing-here/">x</a>'));
  broken('S1', body('<video data-src="https://cdn.example.org/a.mp4"></video>'));
  broken('S2', body('<video data-src="assets/en/missing.mp4"></video>'));
  broken('S2', body('<video data-src="assets/en/food.mp4" data-dark="assets/en/missing-dark.mp4"></video>'));
  broken('S3', body('<img src="assets/en/today.webp" width="780" height="1688">'));
  broken('S3', body('<img src="assets/en/today.webp" width="100" height="100" alt="today">'));
  broken('S3', body('<img src="assets/banner.png" width="100" height="100" alt="banner">'));
  broken('S4', body('<p data-c="x">x</p>'), { ...built.claims, en: new Set([...built.claims.en, 'invented-claim']) });
  broken('S4', en, { ...built.claims, en: new Set([...built.claims.en].filter((c) => c !== 'pwa')) });
  broken('S5', body('<h1>Second</h1>'));
  broken('S5', en.replace(/<link rel="alternate" hreflang="de"[^>]*>/, ''));
  broken('S6', body('<p>Used by 1,200 users</p>'));
  broken('S6', body(`<p>${built.fig.exercises + 1} exercises</p>`));
  broken('S6', body('<p>up to 99 people</p>'));
  broken('S6', body('<p>9,999 foods</p>'));
  broken('S8', en, built.claims, { ...built.fig, version: '99.1.0' });
  broken('S7', body('<script>localStorage.setItem("a", 1)</script>'));
  broken('S7', body('<script>fetch("/x")</script>'));
});

test('SITE-02b: the checks read a page like a browser, also with unusual tags', () => {
  const words = (html) => visibleText(html).split(/\s+/).filter(Boolean).join(' ');
  assert.equal(words('<p>120 <b>exercises</b></p><style>.a{}</style><script>12 stars</script>!'), '120 exercises !');
  assert.equal(words('a<SCRIPT type="x">9 users</SCRIPT >b'), 'a b', 'capitals and a space in the closing tag');
  assert.equal(words('a<scr<script>x</script>ipt>9 stars</script>b').includes('<script'), false, 'nothing joins up to a tag');
  assert.equal(words('text <a href="x"'), 'text', 'a tag that never closes');
  const page = built.pages['index.html'].replace('</body>', '<SCRIPT>localStorage.x = 1</SCRIPT ></body>');
  const { claims, fig } = built;
  assert.ok(checkSite(out, { pages: { ...built.pages, 'index.html': page }, claims, fig }).some((p) => p.startsWith('S7')), 'an inline script in capitals is found as well');
  const other = built.pages['index.html'].replace(/(hreflang="de" href="https:\/\/bingerminger)\.github/, '$1xgithub');
  assert.ok(checkSite(out, { pages: { ...built.pages, 'index.html': other }, claims, fig }).some((p) => /S5.*language version de/.test(p)), 'the address of the language version is compared literally');
});

test('SITE-03: old demo addresses lead on', () => {
  assert.equal(legacyTarget('', '#/calendar'), 'demo/#/calendar');
  assert.equal(legacyTarget('', '#/'), 'demo/#/', 'an installed demo app starts at ./index.html#/');
  assert.equal(legacyTarget('?lang=de', '#/stats'), 'demo/?lang=de#/stats');
  assert.equal(legacyTarget('?lang=de', ''), 'de/', 'the German README linked ?lang=de');
  assert.equal(legacyTarget('?lang=de-DE', ''), 'de/');
  // English (and every language without its own start page) stays on the English start page.
  assert.equal(legacyTarget('?lang=en', ''), null);
  assert.equal(legacyTarget('?lang=en-GB', ''), null);
  assert.equal(legacyTarget('?lang=fr', ''), null);
  assert.equal(legacyTarget('', ''), null);
  assert.equal(legacyTarget('', '#install'), null, 'anchors on the start page stay');
  assert.match(built.pages['index.html'], /location\.replace/, 'the English start page carries the redirect');
  assert.doesNotMatch(built.pages['de/index.html'], /location\.replace/);
});

test('SITE-04: the retiring worker deletes only the old address\'s caches and removes itself', async () => {
  const handlers = {};
  const deleted = [];
  let unregistered = false;
  const self = {
    location: { href: 'https://bingerminger.github.io/cat-o-fit/service-worker.js' },
    addEventListener: (type, fn) => { handlers[type] = fn; },
    skipWaiting: () => {},
    registration: { unregister: async () => { unregistered = true; return true; } },
    clients: { matchAll: async () => [] },
  };
  const caches = {
    keys: async () => ['catofit-v118-/cat-o-fit/-shell', 'catofit-v130-/cat-o-fit/demo/-shell', 'catofit-v130-/cat-o-fit-acc/-shell', 'energietracker'],
    delete: async (k) => { deleted.push(k); return true; },
  };
  new Function('self', 'caches', RETIRE_WORKER)(self, caches);
  let work;
  handlers.activate({ waitUntil: (p) => { work = p; } });
  await work;
  assert.deepEqual(deleted, ['catofit-v118-/cat-o-fit/-shell']);
  assert.ok(unregistered);
});

test('SITE-02c: the page\'s own scripts and styles are checked as well', () => {
  for (const [file, extra, rule] of [['site.js', 'localStorage.setItem("a", 1);', 'S7'], ['stage.js', 'fetch("x");', 'S7'], ['site.js', 'import("https://cdn.example.org/x.js");', 'S1'], ['style.css', '@import url("https://fonts.example.org/a.css");', 'S1']]) {
    const path = join(out, 'assets', file); const code = readFileSync(path, 'utf8');
    writeFileSync(path, `${code}\n${extra}`);
    try { assert.ok(checkSite(out, built).some((p) => p.startsWith(`${rule}: assets/${file}`)), `${rule} did not fire for ${file}`); } finally { writeFileSync(path, code); }
  }
});

test('SITE-02d: the size of a WebP is read in all three kinds of file', () => {
  const file = join(out, 'size.webp');
  const webp = (kind, fill) => { const b = Buffer.alloc(40); b.write('RIFF', 0); b.write('WEBP', 8); b.write(kind, 12); fill(b); writeFileSync(file, b); return imageSize(file); };
  assert.deepEqual(webp('VP8 ', (b) => { b.writeUInt16LE(780, 26); b.writeUInt16LE(1688, 28); }), { width: 780, height: 1688 });
  assert.deepEqual(webp('VP8L', (b) => b.writeUInt32LE((779 | (1687 << 14)) >>> 0, 21)), { width: 780, height: 1688 });
  assert.deepEqual(webp('VP8X', (b) => { b.writeUIntLE(779, 24, 3); b.writeUIntLE(1687, 27, 3); }), { width: 780, height: 1688 });
  rmSync(file);
});

test('SITE-05: the stage at the top plays every exercise the page names', () => {
  const items = STAGE.map((id) => { assert.ok(MOTIONS[id], `${id} has no movement`); return { id, m: MOTIONS[id] }; });
  const show = headShow(items, { cycleOf, introOf });
  assert.equal(show.segs[0].kind, 'work', 'it starts with an exercise, not with a break');
  let t = 0;
  for (const seg of show.segs) { assert.ok(seg.dur > 0 && seg.clips[0].list.length, `${items[seg.i].id}: ${seg.kind} without a movement`); assert.ok(Math.abs(seg.t0 - t) < 1e-6, 'no gap between two sections'); t += seg.dur; }
  assert.deepEqual([...new Set(show.segs.map((g) => g.i))], items.map((_, i) => i), 'all of them, in the order of the page');
  assert.ok(Math.abs(show.total - t) < 1e-6);
  const second = show.segs.findIndex((g) => g.kind === 'work' && g.i === 1); const st = stateAt(show, show.segs[second].t0 + 0.5);
  assert.equal(st.index, second); assert.ok(Math.abs(st.local - 0.5) < 1e-6); assert.ok(Math.abs(st.anim.t - 0.5) < 1e-6);
  assert.equal(stateAt(show, show.segs[second].t0 - 0.5).anim.t, 0, 'in the break the way there is the director\'s business');
  // The names under the stage come from the catalogs, so both pages have one for each.
  for (const page of ['index.html', 'de/index.html']) {
    const list = JSON.parse(built.pages[page].match(/data-show="([^"]+)"/)[1].replace(/&quot;/g, '"').replace(/&amp;/g, '&'));
    assert.deepEqual(list.map((x) => x.id), STAGE); for (const x of list) assert.ok(x.name && /^#[0-9a-f]{6}$/.test(x.color), `${page}: ${x.id}`);
  }
  assert.match(built.pages['index.html'], /<h1 data-c="tagline">Training for the whole family, <span class="keep">on your own server\.<\/span><\/h1>/);
  assert.match(built.pages['de/index.html'], /<h1 data-c="tagline">Training für die ganze Familie, <span class="keep">auf deinem Server\.<\/span><\/h1>/);
  // Beside the text on a wide head, below it on a narrow one.
  assert.ok(areaOf(1280, 800).x >= 0.5); assert.ok(areaOf(390, 1000).y >= 0.5);
  assert.ok(areaOf(390, 1000, 560).y * 1000 >= 560, 'a longer text (wide typeface) moves the figure down');
  for (const end of [0, 560, 5000]) { const a = areaOf(390, 1000, end); assert.ok(a.h > 0.2 && a.y + a.h < 0.9, 'and always leaves room for it and the buttons'); }
});

test('SITE-06: films have a still and a twin for the dark scheme, evidence in the register exists', () => {
  for (const lang of Object.keys(TEXT)) {
    for (const x of [...TEXT[lang].fresh.items, ...TEXT[lang].answers.items]) {
      const name = x.film || x.shot; const files = [`${name}.webp`, ...(x.film ? [`${name}.mp4`] : [])];
      for (const f of [...files, ...(x.oneLook ? [] : files.map((n) => n.replace('.', '-dark.')))]) assert.ok(existsSync(join('docs/assets/site', lang, f)), `docs/assets/site/${lang}/${f} is missing (tools/render-site-media.mjs)`);
    }
    assert.deepEqual(TEXT[lang].answers.items.map((x) => [x.id, x.film || x.shot, x.route]), TEXT.en.answers.items.map((x) => [x.id, x.film || x.shot, x.route]), 'the same questions in both languages');
  }
  const register = readFileSync('tools/site/claims.md', 'utf8');
  const paths = [...register.matchAll(/`((?:js|api|docs|test|tools|assets|locales|\.github)\/[\w./-]+)`/g)].map((m) => m[1]);
  assert.ok(paths.length > 40);
  for (const p of new Set(paths)) assert.ok(existsSync(p), `claims.md names ${p}, which does not exist`);
});
