/* =========================================================================
   layout-fixes.test.js — rendering defects that became visible when the docs images
   were re-rendered (tools/render-screenshots.mjs, 390 × 844): words that run over
   tiles or break in the middle of a word, a banner at half width,
   weather above the cell edge. What is checked is the rule in the CSS and the class in the DOM.
   ========================================================================= */
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as store from '../js/storage.js';
import * as events from '../js/events.js';
import * as health from '../js/health.js';
import * as calendar from '../js/calendar.js';
import { render as renderSession } from '../js/session.js';
import { routeMap } from '../js/charts.js';
import { encodePolyline, decodePolyline } from '../js/gpx.js';
import { todayStr, addDays, trackInput } from '../js/ui.js';

const read = (f) => readFileSync(new URL(`../css/${f}`, import.meta.url), 'utf8');
/** Declaration block of a selector (first match). */
function rule(css, selector) {
  const i = css.indexOf(`${selector} {`);
  assert.ok(i >= 0, `Rule ${selector} is missing`);
  return css.slice(i, css.indexOf('}', i));
}

const doc = globalThis.document;
function setupShell() {
  doc.body.childNodes = [];
  for (const id of ['header-title', 'header-subtitle', 'header-back', 'header-actions']) {
    const e = doc.createElement('div'); e.setAttribute('id', id); doc.body.appendChild(e);
  }
  const view = doc.createElement('div'); view.setAttribute('id', 'view'); doc.body.appendChild(view);
  return view;
}

beforeEach(() => {
  ['sessions', 'plans', 'health', 'events'].forEach((a) => store.replaceArea(a, []));
  store.setProfile({ name: 'Test', heightCm: 170, weightKg: 70, birthYear: 1990, sex: 'w' });
});

test('Badges break at the soft hyphens ("Tausend-sassa") – not in the middle of a word', () => {
  const css = read('cards.css');
  for (const sel of ['.badge-card__name', '.badge-card__desc']) {
    const r = rule(css, sel);
    assert.doesNotMatch(r, /hyphens:\s*none/, `${sel}: "hyphens: none" also switches off soft hyphens`);
    assert.match(r, /hyphens:\s*manual/);
  }
});

test('Metric tiles: long words wrap instead of running over the edge', () => {
  const css = read('cards.css');
  assert.match(rule(css, '.stat'), /min-width:\s*0/);
  assert.match(rule(css, '.stat__label'), /hyphens:\s*auto/);
  assert.match(rule(css, '.stat-grid--pairs'), /minmax\(140px,\s*1fr\)/);
});

test('Race detail: distance as a number, distance name below', () => {
  store.replaceArea('events', [{ id: 'e1', name: 'Stadtlauf', kind: 'race', date: addDays(todayStr(), 40), distanceType: 'HM', distanceKm: 21.0975, targetTime: '01:55:00' }]);
  const view = setupShell();
  events.renderDetail(view, 'e1');
  const stat = view.querySelectorAll('.stat')[0];
  assert.equal(stat.querySelector('.stat__val').textContent, '21,1\u00a0km', 'previously the label "Halbmarathon" – did not fit in the tile');
  assert.equal(stat.querySelector('.stat__label').textContent, 'Halbmarathon');
});

test('Body measurements: tiles in pairs (iPhone) instead of four that are too narrow side by side', () => {
  const t = todayStr();
  store.replaceArea('health', [
    { id: 'h1', date: addDays(t, -9), weight: 72.6, bodyFat: 25, muscleMass: 28, restingHr: 52 },
    { id: 'h2', date: t, weight: 72.3, bodyFat: 24.7, muscleMass: 28.2, restingHr: 50 },
  ]);
  const view = setupShell();
  health.render(view);
  const grid = view.querySelectorAll('.stat-grid').find((g) => g.querySelector('.metric-tile'));
  assert.ok(grid, 'tile overview present');
  assert.ok(grid.className.includes('stat-grid--pairs'));
});

test('Workout: the drink-break banner takes its text width, not half the screen width', () => {
  assert.match(rule(read('workout-mode.css'), '.workout__drink'), /width:\s*max-content/);
});

test('Calendar: weather slips below the date in narrow cells', () => {
  assert.match(rule(read('calendar.css'), '.cal-cell__head'), /flex-wrap:\s*wrap/);
  const view = setupShell();
  calendar.render(view);
  const cell = view.querySelectorAll('.cal-cell')[0];
  assert.ok(cell.querySelector('.cal-cell__head'), 'header row of the cell carries the class');
});

/* UI review 4.4: photographed at 320, 390, 1024 and 1280 px in seven languages. */
test('Key figures of a finished session: four in pairs, three in smaller type – "1:51:38" never breaks', () => {
  const full = { id: 's1', date: '2026-12-20', type: 'run', title: 'Lauf', distanceKm: 17, durationSec: 6698, paceSecPerKm: 394, avgHr: 146 };
  const show = (session) => {
    store.replaceArea('sessions', [session]);
    const view = setupShell();
    renderSession(view, session.id);
    return view.querySelector('.stat-grid');
  };
  const four = show(full);
  assert.equal(four.querySelectorAll('.stat').length, 4);
  assert.ok(four.className.includes('stat-grid--pairs'));
  const three = show({ ...full, avgHr: null });
  assert.equal(three.querySelectorAll('.stat__val--sm').length, 3);
  assert.ok(!three.className.includes('stat-grid--pairs'));
});

test('Lists: a title may take two lines, a task even more; icons and round buttons keep their size', () => {
  const css = read('cards.css');
  assert.doesNotMatch(rule(css, '.list-item__title'), /nowrap/);
  assert.match(rule(css, '.list-item__title'), /-webkit-line-clamp:\s*2/);
  assert.match(rule(css, '.list-item__btn .list-item__title'), /-webkit-line-clamp:\s*5/);
  assert.match(rule(css, '.ring-wrap'), /flex:\s*0 0 auto/);
  assert.match(rule(css, '.compare__arrow svg'), /width:\s*16px/, 'an icon without a size is not drawn at all');
  assert.match(rule(read('style.css'), '.icon-btn'), /flex:\s*0 0 auto/);
});

test('Elevation profile: drawn at the real width, so its labels keep their size on a tablet', () => {
  const had = globalThis.ResizeObserver;
  const seen = [];
  globalThis.ResizeObserver = class { constructor(cb) { this.cb = cb; } observe(host) { seen.push([this.cb, host]); } disconnect() {} };
  try {
    const box = routeMap({ poly: encodePolyline([[51, 13], [51.01, 13.01]]), ele: [100, 120, 110] }, { distanceKm: 5, decode: decodePolyline });
    doc.body.appendChild(box);
    const svg = box.querySelector('.route-map__ele');
    assert.equal(svg.getAttribute('viewBox'), '0 0 320 72');
    Object.defineProperty(box, 'isConnected', { value: true, configurable: true });
    seen[0][0]([{ contentRect: { width: 694 } }]);
    assert.equal(svg.getAttribute('viewBox'), '0 0 694 72');
    assert.equal(svg.querySelectorAll('text').length, 4, 'redrawn, not drawn twice');
  } finally { globalThis.ResizeObserver = had; }
});

test('Focus ring: only for the keyboard – a tap hides it, Tab brings it back, typing in a field changes nothing', () => {
  const classes = new Set(), on = {};
  const root = { classList: { add: (c) => classes.add(c), remove: (c) => classes.delete(c) } };
  trackInput(root, { addEventListener: (type, fn) => { on[type] = fn; } });
  assert.ok(!classes.has('by-pointer'), 'until the first tap a keyboard is possible');
  on.pointerdown();
  assert.ok(classes.has('by-pointer'));
  on.keydown({ key: 'Enter', target: { tagName: 'INPUT' } });
  assert.ok(classes.has('by-pointer'), 'the PIN typed on a phone');
  on.keydown({ key: 'Tab', target: { tagName: 'INPUT' } });
  assert.ok(!classes.has('by-pointer'));
  const css = read('style.css');
  assert.match(css, /:where\(html:not\(\.by-pointer\)\) :focus-visible, :where\(input, select, textarea\):focus-visible \{\s*outline: 2px solid/);
});
