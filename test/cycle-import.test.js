/* Periods from the automatic import (since 4.5): entries that broke apart are offered to be joined, never joined
   by themselves; what is still growing does not spoil the averages. The server side: tools/test-health-ingest.php
   (hi_cycle_record) and tools/test-api.php (day by day over HTTP). */
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as store from '../js/storage.js';
import { todayStr, addDays, fmtDate } from '../js/ui.js';
import * as cycle from '../js/cycle.js';
import { splitPeriods, samePeriod, typicalPeriodLength, MIN_PERIOD_GAP } from '../js/cyclecalc.js';
import { importResult } from '../js/health-import.js';

const doc = globalThis.document;
function draw() {
  doc.body.childNodes = [];
  for (const id of ['header-title', 'header-subtitle', 'header-back', 'header-actions', 'modal-root', 'toast-root']) { const e = doc.createElement('div'); e.setAttribute('id', id); doc.body.appendChild(e); }
  const view = doc.createElement('div'); view.setAttribute('id', 'view'); doc.body.appendChild(view);
  cycle.render(view);
  return view;
}
const button = (root, name) => root.querySelectorAll('button').find((b) => b.textContent === name);
const auto = (startDate, periodLength, more = {}) => ({ id: `cyc-apple-health-${startDate}`, startDate, periodLength, source: 'apple-health', ...more });
const hand = (startDate, periodLength = 5) => ({ id: `cyc_${startDate}`, startDate, periodLength });
const starts = () => store.get('cycle').filter((c) => c.startDate).map((c) => [c.startDate, c.periodLength]).sort();

beforeEach(() => {
  ['cycle', 'plans', 'sessions', 'health'].forEach((a) => store.replaceArea(a, []));
  store.setSetting('modules', { cycle: true });
  store.setSetting('cycleHormonal', false);
});

test('fragments of one period are found: up to three of them, also behind an entry by hand', () => {
  const groups = splitPeriods([auto('2026-10-05', 2), auto('2026-10-01', 1), auto('2026-10-09', 1), auto('2026-10-29', 5), hand('2026-11-26'), auto('2026-12-02', 1), auto('2026-12-24', 5)]);
  assert.deepEqual(groups.map((g) => [g.keep.startDate, g.drop.map((d) => d.startDate), g.length, g.lastDay]), [
    ['2026-10-01', ['2026-10-05', '2026-10-09'], 9, '2026-10-09'], ['2026-11-26', ['2026-12-02'], 7, '2026-12-02'],
  ]);
});

test('entries by hand are never offered to go, and what the person kept apart is not asked again', () => {
  assert.deepEqual(splitPeriods([auto('2026-10-01', 1), hand('2026-10-06', 2)]), []);
  assert.deepEqual(splitPeriods([auto('2026-10-01', 1), auto('2026-10-05', 2, { separate: true })]), []);
  assert.deepEqual(splitPeriods([auto('2026-10-01', 5), auto('2026-10-15', 5)]), [], 'two weeks apart: two periods');
  assert.deepEqual(splitPeriods([auto('2026-10-01', 5), { id: 'cycle-check', _kind: 'check', for: '2026-10-01' }, { ...auto('2026-10-05', 1), deleted: true }]), []);
});

test('the server and the app draw the same line between two periods', () => {
  const php = readFileSync(new URL('../api/health-map.php', import.meta.url), 'utf8');
  assert.equal(Number(php.match(/const HI_CYCLE_MIN_DAYS = (\d+);/)[1]), MIN_PERIOD_GAP);
  assert.deepEqual([-4, -3, 0, 13, 14].map((n) => samePeriod('2026-10-10', addDays('2026-10-10', n))), [false, true, true, true, false]);
});

test('the cycle page offers to join them – only on a tap, with undo', () => {
  const a = addDays(todayStr(), -40), b = addDays(a, 4);
  store.replaceArea('cycle', [auto(a, 1), auto(b, 3)]);
  const view = draw();
  assert.ok(view.textContent.includes(`${fmtDate(a)} + ${fmtDate(b)} → ${fmtDate(a)}, 7 Tage`), view.textContent.slice(0, 400));
  assert.deepEqual(starts(), [[a, 1], [b, 3]], 'showing the offer changes nothing');
  button(view, 'Zusammenführen').click();
  assert.deepEqual(starts(), [[a, 7]]);
  assert.doesNotMatch(draw().textContent, /Gehören diese Einträge zusammen/);
  store.replaceArea('cycle', [auto(a, 1), auto(b, 3)]);
  button(draw(), 'Zusammenführen').click();
  button(doc.getElementById('toast-root'), 'Rückgängig').click();
  assert.deepEqual(starts(), [[a, 1], [b, 3]]);
});

test('… or to leave them as they are, for good', () => {
  const a = addDays(todayStr(), -40), b = addDays(a, 4);
  store.replaceArea('cycle', [auto(a, 1), auto(b, 3)]);
  button(draw(), 'So lassen').click();
  assert.deepEqual(starts(), [[a, 1], [b, 3]]);
  assert.doesNotMatch(draw().textContent, /Gehören diese Einträge zusammen/);
});

test('the usual length: a period under way and the short entries of before do not pull it down', () => {
  const T = '2026-12-20';
  assert.equal(typicalPeriodLength([hand('2026-10-25', 6), hand('2026-11-22', 6), auto('2026-12-19', 2, { lastDay: '2026-12-20' })], T), 6);
  assert.equal(typicalPeriodLength([auto('2026-12-19', 2, { lastDay: '2026-12-20' })], T), 5, 'nothing known yet: the default');
  assert.equal(typicalPeriodLength([auto('2026-10-25', 1), auto('2026-11-22', 1)], T), 5, 'from before 4.5: their length was never known');
  assert.equal(typicalPeriodLength([auto('2026-10-25', 5), auto('2026-11-22', 3, { lastDay: '2026-11-24' })], T), 4);
});

test('a period longer than usual protects every day that was recorded', () => {
  const start = addDays(todayStr(), -60);
  store.replaceArea('cycle', [hand(addDays(start, -56), 4), hand(addDays(start, -28), 4), auto(start, 8, { lastDay: addDays(start, 7) })]);
  assert.deepEqual([0, 4, 7, 8].map((n) => cycle.isProtectedDay(addDays(start, n))), [true, true, true, false]);
  assert.equal(cycle.isProtectedDay(addDays(start, -28 + 5)), false, 'the others keep the usual length');
});

test('full import: a start inside a recorded period is no new one', () => {
  store.replaceArea('cycle', [hand('2026-08-02')]);
  importResult({ health: [], workouts: [], periods: [{ start: '2026-08-08', length: 1 }, { start: '2026-08-30', length: 5 }] }, { cycle: true });
  assert.deepEqual(starts(), [['2026-08-02', 5], ['2026-08-30', 5]]);
});
