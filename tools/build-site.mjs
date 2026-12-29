#!/usr/bin/env node
/* =========================================================================
   build-site.mjs — the project site on GitHub Pages (since 4.2):

     /cat-o-fit/                 start page in English
     /cat-o-fit/de/              start page in German
     /cat-o-fit/demo/            the demo (tools/build-demo.mjs)
     /cat-o-fit/404.html         for every address that does not exist
     /cat-o-fit/service-worker.js  removes a demo worker an earlier version may have left at the old
                                   address (the demo lived at /cat-o-fit/ until 4.1)

   Texts: tools/site/content.mjs, claims: tools/site/claims.md, style: tools/site/style.css, the live stage at the
   top: tools/site/stage.js, films and lists: tools/site/site.js. Films and pictures are made by
   tools/render-site-media.mjs and copied from docs/assets/site/ at build time.

     node tools/build-site.mjs              # into dist/site
     node tools/build-site.mjs --out /tmp/x
     node tools/build-site.mjs --check      # builds into a temporary folder and checks the rules

   Rules (--check and test/site.test.js):
     S1  nothing is loaded from other servers (src, srcset, films, stylesheets, icons, url()); the preview
         image (og:image) lies on the site itself
     S2  every local link, anchor and image exists in the built site
     S3  every image has alternative text and its real width and height
     S4  every claim id is in claims.md, every row there is used, English and German back the same ids
     S5  one h1, the language set, both language versions linked (hreflang), a canonical address
     S6  no download, star or user figures; counts of exercises, people, languages and foods match the code
     S7  inline scripts only read the address, the page's own scripts neither store nor send: no storage, no
         cookies, no requests
     S8  “New in …” names the release this is (js/version.js)
   ========================================================================= */

import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { buildDemo } from './build-demo.mjs';
import { TEXT, LINKS, PAGE_PATHS, SITE_URL, DOCKER_RUN, STAGE } from './site/content.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SITE = join(ROOT, 'tools', 'site');
const LANGS = Object.keys(PAGE_PATHS);

/** The app's figures (the modules need the browser shim of the tests). */
async function figures() {
  if (!globalThis.location) await import('../test-setup.js');
  const { EXERCISES, categoryMeta } = await import('../js/exercises.js');
  const { MAX_MEMBERS } = await import('../js/storage.js');
  const languages = JSON.parse(readFileSync(join(ROOT, 'locales', 'languages.json'), 'utf8'));
  const foods = JSON.parse(readFileSync(join(ROOT, 'assets', 'foods', 'bls.json'), 'utf8')).foods.length;
  const stage = STAGE.map((id) => ({ id, color: categoryMeta(EXERCISES.find((e) => e.id === id).category).color }));
  const { APP_VERSION } = await import('../js/version.js');
  return { version: APP_VERSION, exercises: EXERCISES.length, people: MAX_MEMBERS, languages: Object.keys(languages).length, languageNames: languages, foods, stage };
}

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** Width and height of a PNG or WebP file. */
export function imageSize(file) {
  const b = readFileSync(file);
  if (b.toString('ascii', 0, 4) === 'RIFF' && b.toString('ascii', 8, 12) === 'WEBP') {
    const kind = b.toString('ascii', 12, 16);
    if (kind === 'VP8 ') return { width: b.readUInt16LE(26) & 0x3fff, height: b.readUInt16LE(28) & 0x3fff };
    if (kind === 'VP8L') { const v = b.readUInt32LE(21); return { width: (v & 0x3fff) + 1, height: ((v >> 14) & 0x3fff) + 1 }; }
    if (kind === 'VP8X') return { width: b.readUIntLE(24, 3) + 1, height: b.readUIntLE(27, 3) + 1 };
    return null;
  }
  if (b.toString('ascii', 1, 4) !== 'PNG') return null;
  return { width: b.readUInt32BE(16), height: b.readUInt32BE(20) };
}

/**
 * Where an old address of the demo should go. Until 4.1 the demo lived at /cat-o-fit/: links with a
 * route (#/…) and installed demo apps (./index.html#/) continue in demo/, the German README's
 * ?lang=de lands on the German start page. Runs inline on the English start page.
 */
export function legacyTarget(search, hash) {
  if (/^#\//.test(hash)) return 'demo/' + search + hash;
  const m = /[?&]lang=([^&#]*)/.exec(search);
  if (m && /^de\b/i.test(decodeURIComponent(m[1]))) return 'de/';
  return null;
}

/** Removes the service worker and the caches of a demo that lived at the site root until 4.1. */
export const RETIRE_WORKER = `/* The demo moved to ./demo/ with Cat-O-Fit 4.2. A demo before that may have installed a service
   worker here; this one replaces it, deletes that worker's caches (only those of this address,
   never the demo's under ./demo/) and removes itself. */
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const scope = new URL('./', self.location.href).pathname;
    for (const key of await caches.keys()) if (key.includes('-' + scope + '-')) await caches.delete(key);
    await self.registration.unregister();
    for (const client of await self.clients.matchAll({ type: 'window' })) client.navigate(client.url);
  })());
});
`;

/* ------------------------------- Pages ------------------------------- */

/** Play and pause, drawn with the text colour; which one shows depends on the state of the button. */
const PLAY_PAUSE = '<svg viewBox="0 0 24 24" aria-hidden="true"><path class="i-pause" d="M7 5h3.6v14H7zM13.4 5H17v14h-3.6z"/><path class="i-play" d="M8 5.2v13.6L19 12z"/></svg>';
const SKIP_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 5.6v12.8L15.4 12zM16 5.6h2.6v12.8H16z"/></svg>';

function renderPage(lang, fig, images) {
  const T = TEXT[lang];
  const L = { ...LINKS.common, ...LINKS[lang] };
  const up = PAGE_PATHS[lang] ? '../' : '';          // from this page to the site root
  const claims = new Set();
  const number = new Intl.NumberFormat(T.htmlLang === 'de' ? 'de-DE' : 'en-GB');
  const names = JSON.parse(readFileSync(join(ROOT, 'locales', lang, 'ui.json'), 'utf8')).exerciseNames;
  const fill = (t) => t
    .replace(/\{exercises\}/g, fig.exercises).replace(/\{people\}/g, fig.people)
    .replace(/\{foods\}/g, number.format(fig.foods))
    .replace(/\{languages\}/g, fig.languages)
    .replace(/\{languageList\}/g, Object.values(fig.languageNames).join(', '));
  const said = (tag, item, cls = '') => {
    claims.add(item.c);
    return `<${tag}${cls ? ` class="${cls}"` : ''} data-c="${item.c}">${esc(fill(item.t))}</${tag}>`;
  };
  /** The headline: its last words, joined by \u00a0 in the text, stay together on a line as long as that line fits. */
  const headline = (item) => {
    claims.add(item.c); const text = esc(fill(item.t)); const at = text.lastIndexOf(' ') + 1; const line = text.slice(at);
    return `<h1 data-c="${item.c}">${text.slice(0, at)}${line.includes('\u00a0') ? `<span class="keep">${line.replaceAll('\u00a0', ' ')}</span>` : line}</h1>`;
  };
  const asset = (file) => { images.add(`${lang}/${file}`); return `${up}assets/${lang}/${file}`; };
  /** A phone with a still in light and dark; `film` lays the film over it once it runs. */
  const phone = ({ film, shot, alt, oneLook = false }) => {
    const name = film || shot; const size = imageSize(join(ROOT, 'docs', 'assets', 'site', lang, `${name}.webp`));
    const still = `<picture>${oneLook ? '' : `<source media="(prefers-color-scheme: dark)" srcset="${asset(`${name}-dark.webp`)}">`}<img src="${asset(`${name}.webp`)}" width="${size.width}" height="${size.height}" alt="${esc(alt)}" loading="lazy" decoding="async"></picture>`;
    if (!film) return `<div class="phone">${still}</div>`;
    return `<div class="phone" data-film>${still}<video muted loop playsinline preload="none" aria-hidden="true" tabindex="-1" data-src="${asset(`${film}.mp4`)}"${oneLook ? '' : ` data-dark="${asset(`${film}-dark.mp4`)}"`}></video><button type="button" class="round" hidden data-play="${esc(T.film.play)}" data-pause="${esc(T.film.pause)}">${PLAY_PAUSE}</button></div>`;
  };
  const other = LANGS.find((l) => l !== lang);
  const demo = (route = '') => `${up}demo/?lang=${lang}${route}`;
  const url = (l) => SITE_URL + PAGE_PATHS[l];
  const banner = imageSize(join(ROOT, 'docs', 'assets', 'promo', T.banner.file));
  const still = (name) => { const { width, height } = imageSize(join(ROOT, 'docs', 'assets', 'site', `${name}.webp`)); return { src: `${up}assets/${name}.webp`, width, height }; };
  const [wide, tall] = [still('stage-wide'), still('stage-tall')];
  const show = fig.stage.map((x) => ({ ...x, name: names[x.id] }));
  const legacy = lang === 'en'
    ? `<script>(function(){var t=(${legacyTarget.toString()})(location.search,location.hash);if(t)location.replace(t);})();</script>\n`
    : '';
  const step = (x) => `<li>${esc(x).replace(/http:\/\/localhost:8080/, '<code>$&</code>')}</li>`;
  const command = `<div class="code"><pre tabindex="0"><code id="docker-run">${esc(DOCKER_RUN)}</code></pre><button type="button" class="copy" hidden data-copy="docker-run" data-done="${esc(T.install.copied)}">${esc(T.install.copy)}</button></div>`;

  const html = `<!doctype html>
<html lang="${T.htmlLang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(T.title)}</title>
<meta name="description" content="${esc(T.description)}">
<link rel="canonical" href="${url(lang)}">
${LANGS.map((l) => `<link rel="alternate" hreflang="${l}" href="${url(l)}">`).join('\n')}
<link rel="alternate" hreflang="x-default" href="${url('en')}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="Cat-O-Fit">
<meta property="og:title" content="${esc(T.title)}">
<meta property="og:description" content="${esc(T.description)}">
<meta property="og:url" content="${url(lang)}">
<meta property="og:image" content="${SITE_URL}assets/${T.banner.file}">
<meta property="og:image:width" content="${banner.width}">
<meta property="og:image:height" content="${banner.height}">
<meta property="og:image:alt" content="${esc(T.banner.alt)}">
<meta property="og:locale" content="${T.ogLocale}">
<meta property="og:locale:alternate" content="${TEXT[other].ogLocale}">
<meta name="twitter:card" content="summary_large_image">
<meta name="theme-color" content="#3d2a92">
<link rel="icon" href="${up}assets/icon.svg" type="image/svg+xml">
<link rel="apple-touch-icon" href="${up}assets/icon-180.png">
<link rel="stylesheet" href="${up}assets/style.css">
<script type="module" src="${up}assets/site.js"></script>
<script type="module" src="${up}assets/stage.js"></script>
${legacy}</head>
<body>
<a class="skip" href="#content">${esc(T.skip)}</a>
<header class="top"><div class="wrap">
<a class="brand" href="./"><img src="${up}assets/icon.svg" width="32" height="32" alt="" aria-hidden="true">Cat-O-Fit</a>
<nav aria-label="${esc(T.nav.label)}">
${['answers', 'who', 'data', 'faq', 'install'].map((id) => `<a href="#${id}">${esc(T.nav[id])}</a>`).join('\n')}
</nav>
<a class="lang" href="${other === 'en' ? '../' : `${PAGE_PATHS[other]}`}" hreflang="${other}" lang="${other}" aria-label="${esc(T.nav.otherLabel)}">${esc(T.nav.other)}</a>
<a class="button small" href="${demo()}">${esc(T.nav.demo)}</a>
</div></header>
<main id="content">
<section class="hero" data-stage>
<picture class="hero__still"><source media="(max-width: 1079px)" srcset="${tall.src}" width="${tall.width}" height="${tall.height}"><img src="${wide.src}" width="${wide.width}" height="${wide.height}" alt="${esc(T.hero.still)}" fetchpriority="high"></picture>
<canvas aria-hidden="true" data-show="${esc(JSON.stringify(show))}"></canvas>
<div class="wrap">
<div class="hero__text">
${headline(T.hero.h)}
${said('p', T.hero.lead, 'lead')}
<div class="actions">
<a class="button light" href="${demo()}">${esc(T.hero.demo)}</a>
<a class="button ghost" href="#install">${esc(T.hero.install)}</a>
</div>
${said('p', T.hero.note, 'note')}
</div>
<div class="deck">
<button type="button" class="round" data-stage-toggle aria-label="${esc(T.hero.pause)}" data-play="${esc(T.hero.play)}" data-pause="${esc(T.hero.pause)}">${PLAY_PAUSE}</button>
<button type="button" class="round quiet" data-stage-next aria-label="${esc(T.hero.next)}">${SKIP_ICON}</button>
<p><strong data-stage-name>${esc(show[0].name)}</strong>${said('span', T.hero.stage)}</p>
<div class="deck__bar" data-stage-bar aria-hidden="true">${show.map(() => '<i></i>').join('')}</div>
</div>
</div>
</section>

<section class="fresh" id="new"><div class="wrap">
<h2>${esc(T.fresh.h)}</h2>
<p class="intro">${esc(T.fresh.lead)}</p>
<div class="pair">
${T.fresh.items.map((x) => `<article>
<div class="scene ${x.tone}">${phone(x)}</div>
<h3>${esc(x.h)}</h3>
${x.text.map((p) => said('p', p)).join('\n')}
</article>`).join('\n')}
</div>
<dl class="more">
${T.fresh.more.map((x) => `<div><dt>${esc(x.h)}</dt>${said('dd', x)}</div>`).join('\n')}
</dl>
${said('p', T.fresh.note, 'aside')}
<p class="links"><a class="button" href="${demo('#/nutrition')}">${esc(T.fresh.demo)}</a> <a href="${L.changelog}">${esc(T.fresh.changelog)}</a></p>
</div></section>

<section class="alt" id="answers"><div class="wrap">
<h2>${esc(T.answers.h)}</h2>
<p class="intro">${esc(T.answers.lead)}</p>
<div class="answers" data-answers>
${T.answers.items.map((x, i) => `<details name="answers"${i ? '' : ' open'}>
<summary>${esc(x.q)}</summary>
<div class="answer">
${x.text.map((p) => said('p', p)).join('\n')}
<p><a href="${demo(x.route)}">${esc(T.answers.demo)}</a></p>
</div>
<div class="scene ${x.tone}">${phone(x)}</div>
</details>`).join('\n')}
</div>
</div></section>

<section id="who"><div class="wrap">
<h2>${esc(T.who.h)}</h2>
<ul class="who">
${T.who.items.map((x) => `<li><h3>${esc(x.h)}</h3>${said('p', x)}<a href="${demo(x.route)}" aria-label="${esc(`${T.who.demo}: ${x.h}`)}">${esc(T.who.demo)}</a></li>`).join('\n')}
</ul>
</div></section>

<section class="alt" id="data"><div class="wrap">
<h2>${esc(T.data.h)}</h2>
${said('p', T.data.lead, 'intro')}
<div class="table"><table>
<thead><tr>${T.data.head.map((x) => `<th scope="col">${esc(x)}</th>`).join('')}</tr></thead>
<tbody>${T.data.rows.map((r) => `<tr><th scope="row">${esc(r[0])}</th>${r.slice(1).map((x, i) => `<td data-h="${esc(T.data.head[i + 1])}">${esc(x)}</td>`).join('')}</tr>`).join('\n')}</tbody>
</table></div>
<dl class="more five">
${T.data.points.map((x) => `<div><dt>${esc(x.h)}</dt>${said('dd', x)}</div>`).join('\n')}
</dl>
${said('p', T.data.warn, 'callout')}
<p class="links"><a href="${L.privacy}">${esc(T.data.more)}</a></p>
</div></section>

<section id="faq"><div class="wrap">
<h2>${esc(T.faq.h)}</h2>
<div class="faq">
${T.faq.items.map((x) => `<details><summary>${esc(x.q)}</summary><div>
${x.a.map((p) => said('p', p)).join('\n')}${x.demos ? `
<ul class="langs">
${Object.entries(fig.languageNames).map(([code, name]) => `<li><a href="${up}demo/?lang=${code}" hreflang="${code}" lang="${code}">${esc(name)}</a></li>`).join('\n')}
</ul>` : ''}
</div></details>`).join('\n')}
</div>
</div></section>

<section class="alt" id="install"><div class="wrap">
<h2>${esc(T.install.h)}</h2>
<div class="ways">
${T.install.ways.map((w) => `<article>
<div>
<h3>${esc(w.h)}</h3>
<ol>
${w.steps.map(step).join('\n')}
</ol>
<p><a href="${L[w.to]}">${esc(w.link)}</a></p>
</div>${w.code ? `
${command}` : ''}
</article>`).join('\n')}
</div>
</div></section>
</main>
<footer><div class="wrap">
<ul>
${['docs', 'github', 'roadmap', 'changelog', 'security', 'licence', 'support'].map((k) => `<li><a href="${L[k]}">${esc(T.footer[k])}</a></li>`).join('\n')}
</ul>
${said('p', T.footer.privacy)}
</div></footer>
</body>
</html>
`;
  return { html, claims };
}

function render404() {
  const base = new URL(SITE_URL).pathname;   // a 404 page is served at any depth: absolute paths
  const [en, de] = [TEXT.en.notFound, TEXT.de.notFound];
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(en.h)} | ${esc(de.h)} – Cat-O-Fit</title>
<meta name="robots" content="noindex">
<link rel="icon" href="${base}assets/icon.svg" type="image/svg+xml">
<link rel="stylesheet" href="${base}assets/style.css">
</head>
<body>
<main id="content"><section><div class="wrap">
<h1>${esc(en.h)}</h1>
<p>${esc(en.text)} <a href="${base}">${esc(en.home)}</a> · <a href="${base}demo/?lang=en">${esc(en.demo)}</a></p>
<p lang="de">${esc(de.text)} <a href="${base}de/">${esc(de.home)}</a> · <a href="${base}demo/?lang=de">${esc(de.demo)}</a></p>
</div></section></main>
</body>
</html>
`;
}

/**
 * Builds the whole site into `out` (emptied first). Returns the pages (path → HTML) and the claim ids
 * per language.
 */
export async function buildSite(out = join(ROOT, 'dist', 'site')) {
  const fig = await figures();
  if (existsSync(out)) rmSync(out, { recursive: true, force: true });
  mkdirSync(join(out, 'assets'), { recursive: true });
  buildDemo(join(out, 'demo'));

  const images = new Set(['stage-wide.webp', 'stage-tall.webp']);
  const pages = {};
  const claims = {};
  for (const lang of LANGS) {
    const r = renderPage(lang, fig, images);
    pages[`${PAGE_PATHS[lang]}index.html`] = r.html;
    claims[lang] = r.claims;
  }
  pages['404.html'] = render404();
  for (const [file, html] of Object.entries(pages)) {
    mkdirSync(dirname(join(out, file)), { recursive: true });
    writeFileSync(join(out, file), html);
  }
  writeFileSync(join(out, 'service-worker.js'), RETIRE_WORKER);
  writeFileSync(join(out, '.nojekyll'), '');

  for (const f of ['style.css', 'site.js', 'stage.js']) cpSync(join(SITE, f), join(out, 'assets', f));
  cpSync(join(ROOT, 'assets', 'icons', 'icon.svg'), join(out, 'assets', 'icon.svg'));
  cpSync(join(ROOT, 'assets', 'icons', 'icon-180.png'), join(out, 'assets', 'icon-180.png'));
  for (const lang of LANGS) cpSync(join(ROOT, 'docs', 'assets', 'promo', TEXT[lang].banner.file), join(out, 'assets', TEXT[lang].banner.file));
  for (const rel of images) {
    mkdirSync(dirname(join(out, 'assets', rel)), { recursive: true });
    cpSync(join(ROOT, 'docs', 'assets', 'site', rel), join(out, 'assets', rel));
  }
  return { pages, claims, fig };
}

/* ------------------------------- Checks ------------------------------- */

/** The text a reader sees: tags become a space, scripts and styles go with their content. Read once from front to
    back – what is left out can never join up to a new tag. */
export function visibleText(html) {
  const lower = html.toLowerCase();
  let text = ''; let at = 0;
  while (at < html.length) {
    const open = html.indexOf('<', at);
    if (open < 0) return text + html.slice(at);
    text += `${html.slice(at, open)} `;
    const skip = ['script', 'style'].find((n) => lower.startsWith(`<${n}`, open));
    const last = skip ? lower.indexOf(`</${skip}`, open) : open;
    const end = last < 0 ? -1 : html.indexOf('>', last);
    if (end < 0) return text;   // a tag that never closes: nothing readable follows
    at = end + 1;
  }
  return text;
}

/** Checks a built site; returns the problems (empty = all rules hold). */
export function checkSite(out, { pages, claims, fig }) {
  const problems = [];
  const bad = (rule, msg) => problems.push(`${rule}: ${msg}`);
  const base = new URL(SITE_URL).pathname;
  /** The file in `out` that a reference on page `file` points to (a folder means its index.html). */
  const local = (file, u) => {
    const path = u.replace(/[?#].*$/, '');
    if (path === '') return join(out, file);
    let p;
    if (path.startsWith(base)) p = join(out, path.slice(base.length));
    else if (path.startsWith('/')) p = join(out, '(outside the site)', path);
    else p = resolve(dirname(join(out, file)), path);
    return path.endsWith('/') ? join(p, 'index.html') : p;
  };

  for (const [file, html] of Object.entries(pages)) {
    const attr = (re) => [...html.matchAll(re)].map((m) => m[1]);
    // S1 + S2: what the page loads
    const loaded = [
      ...attr(/<(?:img|script|source|video|audio|iframe)\b[^>]*\ssrc="([^"]+)"/g),
      ...attr(/<video\b[^>]*\s(?:data-src|poster)="([^"]+)"/g), ...attr(/<video\b[^>]*\sdata-dark="([^"]+)"/g),
      ...attr(/\ssrcset="([^"]+)"/g).flatMap((s) => s.split(',').map((x) => x.trim().split(/\s+/)[0])),
      ...[...html.matchAll(/<link\b([^>]*)>/g)]
        .filter((m) => /rel="(?:stylesheet|icon|preload|apple-touch-icon|manifest|modulepreload)"/.test(m[1]))
        .map((m) => (m[1].match(/href="([^"]+)"/) || [])[1]),
    ];
    for (const u of loaded) {
      if (!u) continue;
      if (/^(?:[a-z]+:)?\/\//i.test(u) || /^data:/i.test(u)) { bad('S1', `${file} loads from outside: ${u}`); continue; }
      if (!existsSync(local(file, u))) bad('S2', `${file} loads a missing file: ${u}`);
    }
    for (const u of attr(/<meta property="og:image" content="([^"]+)"/g)) {
      if (!u.startsWith(SITE_URL)) bad('S1', `${file}: preview image not on the site: ${u}`);
      else if (!existsSync(join(out, u.slice(SITE_URL.length)))) bad('S2', `${file}: preview image missing: ${u}`);
    }
    // S2: links and anchors
    const ids = new Set(attr(/\sid="([^"]+)"/g));
    for (const u of attr(/<a\b[^>]*\shref="([^"]+)"/g)) {
      if (/^(?:https?:|mailto:)/.test(u)) continue;
      if (u.startsWith('#')) { if (!ids.has(u.slice(1))) bad('S2', `${file}: anchor ${u} missing`); continue; }
      if (!existsSync(local(file, u))) bad('S2', `${file} links a missing page: ${u}`);
    }
    // S3: images
    for (const m of html.matchAll(/<img\b[^>]*>/g)) {
      const tag = m[0];
      const alt = tag.match(/\salt="([^"]*)"/);
      if (!alt || (!alt[1].trim() && !/aria-hidden="true"/.test(tag))) bad('S3', `${file}: image without alternative text: ${tag.slice(0, 90)}`);
      const w = Number((tag.match(/\swidth="(\d+)"/) || [])[1]);
      const h = Number((tag.match(/\sheight="(\d+)"/) || [])[1]);
      if (!w || !h) { bad('S3', `${file}: image without width and height: ${tag.slice(0, 90)}`); continue; }
      const src = (tag.match(/\ssrc="([^"]+)"/) || [])[1];
      if (src && /\.(?:png|webp)$/.test(src) && existsSync(local(file, src))) {
        const size = imageSize(local(file, src));
        if (size && (size.width !== w || size.height !== h)) bad('S3', `${file}: ${src} is ${size.width}×${size.height}, the page says ${w}×${h}`);
      }
    }
    // S7: inline scripts
    for (const s of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script\b[^>]*>/gi)) {
      if (/\ssrc=/.test(s[1])) continue;
      if (/localStorage|sessionStorage|indexedDB|document\.cookie|fetch\(|XMLHttpRequest|sendBeacon|import\(|WebSocket/.test(s[2])) bad('S7', `${file}: an inline script stores, sets cookies or makes requests`);
    }
    if (file === '404.html') continue;
    // S5: structure
    if ((html.match(/<h1\b/g) || []).length !== 1) bad('S5', `${file}: not exactly one h1`);
    if (!/<html lang="[a-z-]+">/.test(html)) bad('S5', `${file}: language missing`);
    for (const l of LANGS) if (!html.includes(`hreflang="${l}" href="${SITE_URL}${PAGE_PATHS[l]}"`)) bad('S5', `${file}: language version ${l} not linked`);
    if (!/<link rel="canonical" href="https:\/\//.test(html)) bad('S5', `${file}: canonical address missing`);
    // S6: figures
    const text = visibleText(html);
    const crowd = text.match(/\d[\d.,]*\s*(?:downloads?|stars?|Sterne|users?|Nutzer\w*|installs?|Installationen|pulls?)\b/i);
    if (crowd) bad('S6', `${file}: download, star or user figure: ${crowd[0]}`);
    for (const [re, want, what] of [
      [/(?<![\d.,])(\d+) (?:animated exercises|animierte Übungen|exercises|Übungen)\b/g, fig.exercises, 'exercises'],
      [/(?:up to|bis zu) (\d+) (?:people|Personen)/g, fig.people, 'people'],
      [/(?<![\d.,])(\d+) (?:languages|Sprachen)\b/g, fig.languages, 'languages'],
      [/(?<![\d.,])(\d{1,3}(?:[.,]\d{3})+|\d+) (?:foods|Lebensmittel)\b/g, fig.foods, 'foods'],
    ]) for (const m of text.matchAll(re)) if (Number(m[1].replace(/[.,]/g, '')) !== want) bad('S6', `${file}: "${m[0]}" – the code has ${want} ${what}`);
  }

  for (const [file, html] of Object.entries(pages)) {
    const named = (html.match(/<section[^>]*\sid="new"[\s\S]*?<h2>[^<]*?(\d+\.\d+)/) || [])[1];
    if (file !== '404.html' && named !== fig.version.split('.').slice(0, 2).join('.')) bad('S8', `${file}: "new in" names ${named || 'no release'}, this is ${fig.version}`);
  }
  // S1 + S7: the page's own files
  for (const f of ['site.js', 'stage.js']) {
    const code = readFileSync(join(out, 'assets', f), 'utf8');
    if (/localStorage|sessionStorage|indexedDB|document\.cookie|\bfetch\(|XMLHttpRequest|sendBeacon|WebSocket|EventSource/.test(code)) bad('S7', `assets/${f} stores, sets cookies or makes requests`);
    if (/https?:\/\//.test(code)) bad('S1', `assets/${f} names another server`);
  }
  if (/url\(\s*['"]?(?:https?:)?\/\/|@import/i.test(readFileSync(join(out, 'assets', 'style.css'), 'utf8'))) bad('S1', 'assets/style.css loads from outside');

  // S4: claims
  const register = readFileSync(join(SITE, 'claims.md'), 'utf8');
  const backed = new Set([...register.matchAll(/^\| `([a-z0-9-]+)` \|/gm)].map((m) => m[1]));
  const used = new Set(Object.values(claims).flatMap((s) => [...s]));
  for (const c of used) if (!backed.has(c)) bad('S4', `claim id without a row in claims.md: ${c}`);
  for (const c of backed) if (!used.has(c)) bad('S4', `row in claims.md that no page uses: ${c}`);
  const [a, b] = LANGS;
  for (const c of claims[a]) if (!claims[b].has(c)) bad('S4', `only ${a} backs ${c}`);
  for (const c of claims[b]) if (!claims[a].has(c)) bad('S4', `only ${b} backs ${c}`);
  return problems;
}

/* ------------------------------- CLI ------------------------------- */

function option(args, name, fallback = null) {
  const i = args.indexOf(name);
  return i >= 0 && args[i + 1] ? args[i + 1] : fallback;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const args = process.argv.slice(2);
  if (args.includes('--check')) {
    const out = mkdtempSync(join(tmpdir(), 'catofit-site-'));
    try {
      const problems = checkSite(out, await buildSite(out));
      console.log(problems.length ? `site: ${problems.length} problem(s)\n  ${problems.join('\n  ')}` : 'site: all rules hold');
      process.exitCode = problems.length ? 1 : 0;
    } finally { rmSync(out, { recursive: true, force: true }); }
  } else {
    const out = resolve(option(args, '--out', join(ROOT, 'dist', 'site')));
    const { pages } = await buildSite(out);
    console.log(`Site built in ${out} (${Object.keys(pages).length} pages, demo under demo/).`);
  }
}
