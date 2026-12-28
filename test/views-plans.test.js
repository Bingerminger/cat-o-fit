/* Package "Plans that fit" – store and view tests: creating a plan without
   phantom appointments, updating from today, programmes with duration and instructions,
   free workouts (calendar, Today, statistics), import assignment. */
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import * as store from '../js/storage.js';
import { todayStr, addDays, isoDow } from '../js/ui.js';
import * as plans from '../js/plans.js';
import * as calendar from '../js/calendar.js';
import * as session from '../js/session.js';
import * as dashboard from '../js/dashboard.js';
import * as statistics from '../js/statistics.js';
import { saveImportedActivity } from '../js/health-import.js';
import { importedMatches } from '../js/planflow.js';
import { mkCommit } from '../js/commitments.js';
import { makePhases, DEFAULT_WEEK_TEMPLATE, LEGACY_COMMITMENT_IDS, PLAN_GEN } from '../js/plangen.js';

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
  ['sessions', 'plans', 'health', 'events', 'nutrition', 'shopping', 'checklist', 'cycle'].forEach((a) => store.replaceArea(a, []));
  store.setSetting('modules', {});
  store.setProfile({ name: 'Test', heightCm: 170, weightKg: 70, birthYear: 1990, sex: 'w', paceZones: null });
});

test('TRAIN-02/04/47: new plan without phantom appointments, with paces from the target time; no plan for past races', () => {
  const today = todayStr();
  const ev = { id: 'e1', name: 'HM', date: addDays(today, 70), distanceKm: 21.0975, sport: 'run', targetTime: '01:55:00' };
  store.replaceArea('events', [ev]);
  const plan = plans.createPlanForEvent(ev, { level: 'fortgeschritten', daysPerWeek: 4 });
  assert.deepEqual(plan.commitments, []);
  assert.equal(plan.units.filter((u) => u.fixed).length, 0, 'no unrequested football training');
  assert.equal(plan.gen, PLAN_GEN);
  assert.equal(plan.level, 'fortgeschritten');
  assert.ok(plan.paces && plan.paces.race, 'paces stored per plan');
  assert.ok(plan.paceInfo.goalVdot > 37 && plan.paceInfo.goalVdot < 40);
  const run = plan.units.filter((u) => ['easy', 'long', 'tempo', 'interval', 'recovery', 'race'].includes(u.type));
  assert.ok(run.length > 20 && run.every((u) => u.targetPaceSecPerKm), 'every run unit with a target pace – even without form data');
  assert.equal(plans.createPlanForEvent({ ...ev, id: 'e2', date: addDays(today, -3) }), null, 'race over → no empty plan');
  assert.equal(plans.createPlanForEvent({ ...ev, id: 'e3', date: today }), null, 'race today → no plan');
});

test('TRAIN-19/offer: update plan from today – the past stays, legacy-plan football becomes explicit', () => {
  const today = todayStr();
  const start = addDays(today, -21);
  const ev = { id: 'e1', name: 'HM', date: addDays(start, 11 * 7 + 5), distanceKm: 21.0975, sport: 'run', targetTime: '01:55:00' };
  store.replaceArea('events', [ev]);
  // Legacy plan without `commitments` and without generator version – with a sickness absence in the past.
  const past = [
    { id: 'old-1', planId: 'p1', date: addDays(today, -5), type: 'tempo', title: 'Schwelle', status: 'verpasst', missedReason: 'sick' },
    { id: 'old-2', planId: 'p1', date: addDays(today, -3), type: 'long', title: 'Long Run', status: 'erledigt', executedSessionId: 's1' },
    { id: 'old-3', planId: 'p1', date: addDays(today, -1), type: 'easy', title: 'Locker', status: 'geplant' },
    { id: 'fut-1', planId: 'p1', date: addDays(today, 2), type: 'easy', title: 'Alt künftig', status: 'geplant' },
  ];
  store.replaceArea('plans', [{ id: 'p1', eventId: 'e1', name: 'Plan', startDate: start, endDate: ev.date, weeks: 12, phases: makePhases(12), weekTemplate: DEFAULT_WEEK_TEMPLATE, units: past, generated: true }]);
  let view = setupShell();
  plans.render(view, 'e1');
  assert.match(view.textContent, /Neue Planlogik verfügbar/);
  const updated = plans.updatePlanFromToday(store.find('plans', 'p1'), ev, { level: 'fortgeschritten', daysPerWeek: 4 });
  const byId = (id) => updated.units.find((u) => u.id === id);
  assert.equal(byId('old-1').missedReason, 'sick', 'reason for missing stays');
  assert.equal(byId('old-2').executedSessionId, 's1');
  assert.ok(byId('old-3'), 'past open unit stays (is not regenerated)');
  assert.equal(byId('fut-1'), undefined, 'future recalculated');
  assert.ok(!updated.units.some((u) => u.date < today && !u.id.startsWith('old-')), 'nothing new in the past');
  assert.equal(updated.gen, PLAN_GEN);
  assert.deepEqual(updated.commitments.map((c) => c.id), LEGACY_COMMITMENT_IDS, 'football stays – now explicitly');
  assert.ok(updated.units.some((u) => u.type === 'race' && u.date === ev.date));
  view = setupShell();
  plans.render(view, 'e1');
  assert.doesNotMatch(view.textContent, /Neue Planlogik verfügbar/);
  assert.match(view.textContent, /Niveau Fortgeschritten/);
});

test('a plan from a newer app is shown, but never recalculated with the older logic here', () => {
  const today = todayStr();
  const ev = { id: 'e-new', name: 'Lauf', date: addDays(today, 60), sport: 'run', distanceKm: 21.1, targetTime: '2:00:00', status: 'aktiv' };
  store.replaceArea('events', [ev]);
  store.replaceArea('plans', []);
  const made = plans.createPlanForEvent(ev, { level: 'fortgeschritten', daysPerWeek: 4 });
  store.patch('plans', made.id, { gen: PLAN_GEN + 1 });
  const before = JSON.stringify(store.find('plans', made.id).units);
  const view = setupShell();
  plans.render(view, 'e-new');
  assert.doesNotMatch(view.textContent, /Neue Planlogik verfügbar/, 'the older app offers no "new" logic');
  assert.match(view.textContent, /neueren Version der App/);
  assert.match(view.textContent, /Niveau Fortgeschritten/, 'the plan itself is shown as usual');
  assert.doesNotMatch(view.textContent, /Diese Woche neu berechnen/);
  const same = plans.updatePlanFromToday(store.find('plans', made.id), ev, { level: 'einsteiger', daysPerWeek: 3 });
  assert.equal(same.gen, PLAN_GEN + 1, 'the generator refuses as well');
  assert.equal(JSON.stringify(store.find('plans', made.id).units), before, 'sessions unchanged');
});

/** A race plan as version 4.3 stored it: the taper phase 12 % of the plan, whatever its length. */
function storePlanOf43(ev) {
  store.replaceArea('events', [ev]);
  store.replaceArea('plans', []);
  const made = plans.createPlanForEvent(ev, { level: 'fortgeschritten', daysPerWeek: 4, strengthDays: 2 });
  const taper = Math.max(1, Math.round(0.12 * made.weeks));
  const phases = made.phases.map((p) => (p.key === 'taper' ? { ...p, startWeek: made.weeks - taper + 1 } : p.key === 'peak' ? { ...p, endWeek: made.weeks - taper } : p));
  store.patch('plans', made.id, { gen: 4, phases });
  return { id: made.id, phases, taper };
}

// A race on Monday, the first day of a plan week: that last week holds race day only and comes on top of the taper.
for (const [day, raceDow, taperWeeks] of [['Sunday', 7, 3], ['Monday', 1, 4]]) test(`long plan from 4.3 (race on a ${day}): recalculating shortens the taper phase, the phases before it keep their weeks`, () => {
  const ev = { id: 'e-long', name: 'Marathon', date: addDays(todayStr(), 48 * 7 + raceDow - isoDow(todayStr())), sport: 'run', distanceKm: 42.195, targetTime: '4:00:00' };
  const old = storePlanOf43(ev);
  assert.ok(old.taper > taperWeeks, `the stored taper phase is long (${old.taper} weeks)`);
  let view = setupShell();
  plans.render(view, ev.id);
  assert.match(view.textContent, /Neue Planlogik verfügbar/, 'the recalculation is offered');
  assert.deepEqual(store.find('plans', old.id).phases, old.phases, 'nothing changes silently');
  const updated = plans.updatePlanFromToday(store.find('plans', old.id), ev, {});
  const span = (list, key) => { const p = list.find((x) => x.key === key); return [p.startWeek, p.endWeek]; };
  assert.deepEqual(span(updated.phases, 'base'), span(old.phases, 'base'));
  assert.deepEqual(span(updated.phases, 'build'), span(old.phases, 'build'));
  assert.deepEqual(span(updated.phases, 'peak'), [span(old.phases, 'peak')[0], updated.weeks - taperWeeks]);
  assert.deepEqual(span(updated.phases, 'taper'), [updated.weeks - taperWeeks + 1, updated.weeks]);
  assert.equal(updated.units.filter((u) => u.type === 'strength' && u.week === updated.weeks - taperWeeks).length, 2, 'strength until the volume falls');
  view = setupShell();
  plans.render(view, ev.id);
  assert.doesNotMatch(view.textContent, /Neue Planlogik verfügbar/);
});

test('shorter plan from 4.3: the new logic would change nothing, so nothing is offered', () => {
  const ev = { id: 'e-short', name: 'HM', date: addDays(todayStr(), 16 * 7), sport: 'run', distanceKm: 21.0975, targetTime: '1:55:00' };
  storePlanOf43(ev);
  const view = setupShell();
  plans.render(view, ev.id);
  assert.doesNotMatch(view.textContent, /Neue Planlogik verfügbar/);
  assert.match(view.textContent, /Niveau Fortgeschritten/, 'the key facts are shown as for a current plan');
});

test('plan from 4.3 with easy runs longer than the long run: the recalculation is offered for that reason, and settles it', () => {
  const ev = { id: 'e-10k', name: '10 km', date: addDays(todayStr(), 12 * 7), sport: 'run', distanceKm: 10, targetTime: '0:50:00' };
  const old = storePlanOf43(ev);
  const longest = (plan, week, types) => Math.max(0, ...plan.units.filter((u) => u.week === week && types.includes(u.type)).map((u) => u.targetDistanceKm || 0));
  const render = () => { const view = setupShell(); plans.render(view, ev.id); return view.textContent; };
  assert.doesNotMatch(render(), /Neue Planlogik verfügbar/, 'level runs: nothing to offer');
  const plan = store.find('plans', old.id);
  store.patch('plans', old.id, { units: plan.units.map((u) => (u.type === 'long' && u.week === 5 ? { ...u, targetDistanceKm: longest(plan, 5, ['easy', 'recovery']) - 3 } : u)) });
  // The week concerned is over: too late, nothing to offer.
  const shift = (days) => {
    store.patch('events', ev.id, { date: addDays(ev.date, -days) });
    store.patch('plans', old.id, { startDate: addDays(plan.startDate, -days), endDate: addDays(ev.date, -days) });
  };
  shift(42);
  assert.doesNotMatch(render(), /Neue Planlogik verfügbar/);
  shift(0);
  const text = render();
  assert.match(text, /In einigen Wochen ist ein lockerer Lauf länger als der Long Run\..* Vergangenes bleibt unverändert/);
  assert.doesNotMatch(text, /Tapering früher als nötig/, 'only the reason that applies');
  const stored = store.find('plans', old.id);
  assert.equal(longest(stored, 5, ['easy', 'recovery']) - longest(stored, 5, ['long']), 3, 'showing the offer changes no session');
  assert.equal(stored.gen, 4);
  const updated = plans.updatePlanFromToday(store.find('plans', old.id), ev, {});
  // (A week without a long run lies within six days of the race – depending on its weekday.)
  const weeks = Array.from({ length: updated.weeks }, (_, i) => i + 1).filter((w) => longest(updated, w, ['long']));
  assert.ok(weeks.length >= 9, `${weeks.length} weeks with a long run`);
  for (const w of weeks) assert.ok(longest(updated, w, ['easy', 'recovery']) <= longest(updated, w, ['long']) + 0.5, `week ${w}`);
  assert.doesNotMatch(render(), /Neue Planlogik verfügbar/);
});

test('long plan from 4.3 with only its last weeks left: too late for a change, nothing is offered', () => {
  const ev = { id: 'e-late', name: 'Marathon', date: addDays(todayStr(), 48 * 7), sport: 'run', distanceKm: 42.195, targetTime: '4:00:00' };
  const old = storePlanOf43(ev);
  const plan = store.find('plans', old.id);
  const shift = (plan.weeks - 2) * 7;   // the plan is now in its last but one week
  const race = addDays(ev.date, -shift);
  store.patch('events', ev.id, { date: race });
  store.patch('plans', old.id, { startDate: addDays(plan.startDate, -shift), endDate: race });
  const view = setupShell();
  plans.render(view, ev.id);
  assert.doesNotMatch(view.textContent, /Neue Planlogik verfügbar/);
});

test('the plan says what does not fit into the week, and why – and nothing when everything fits', () => {
  const ev = { id: 'e-fit', name: 'HM', date: addDays(todayStr(), 16 * 7), sport: 'run', distanceKm: 21.0975, targetTime: '1:55:00' };
  const football = (dow, extra = {}) => mkCommit('cross_football', dow, { id: `c-${dow}`, ...extra });
  const text = (commitments, options = {}) => {
    store.replaceArea('events', [ev]);
    store.replaceArea('plans', []);
    plans.createPlanForEvent(ev, { level: 'fortgeschritten', daysPerWeek: 5, strengthDays: 2, commitments, ...options });
    const view = setupShell();
    plans.render(view, ev.id);
    return view.textContent;
  };
  assert.doesNotMatch(text([]), / statt \d×| Long Run:|Kein Tempolauf/);
  const two = text([football(2), football(4)]);
  assert.doesNotMatch(two, / statt \d×| Long Run:/, 'five days are free for five runs');
  // … and from the build phase on a short tempo run finds its place beside one of the trainings (since 4.5) – not with a match.
  assert.doesNotMatch(two, /Kein Tempolauf/);
  assert.match(text([football(2), football(4), mkCommit('match', 7, { id: 'c-m' })]), /Kein Tempolauf \(in \d+ von \d+ Wochen\): Neben festen Terminen und Long Run bleibt dafür kein ruhiger Tag\./);
  assert.doesNotMatch(text([football(3)], { daysPerWeek: 4 }), /Kein Tempolauf/, 'one training a week leaves a calm day');
  assert.match(text([football(1), football(3), football(5)]), /Laufen 4× statt 5× pro Woche: Die übrigen Tage sind mit festen Terminen belegt\./);
  // Free are Wednesday, Friday and Sunday – each the day after football.
  const dense = text([football(1), football(2), football(4), football(6)]);
  assert.match(dense, /Kein Long Run: Jeder freie Tag folgt direkt auf einen fordernden festen Termin\./);
  assert.doesNotMatch(text([1, 2, 3, 4, 5].map((d) => football(d))), /Kraft \d× statt/, 'strength shares the training days');
  assert.match(text([1, 2, 3, 4, 5].map((d) => football(d)), { strengthOnClubDays: false }), /Kraft 1× statt 2× pro Woche: Neben Terminen, Tempo und Long Run bleibt kein weiterer Tag\./);
  // A commitment that ends during the plan: the weeks concerned are named.
  const some = text([football(1), football(3), football(5, { untilDate: addDays(todayStr(), 6 * 7) })], { daysPerWeek: 5 });
  assert.match(some, /Laufen 4× statt 5× pro Woche \(in \d+ von \d+ Wochen\): /);
});

test('a commitment entered by another plan explains the missing run as well; a deleted run is no conflict', () => {
  const ev = { id: 'e-a', name: 'HM', date: addDays(todayStr(), 16 * 7), sport: 'run', distanceKm: 21.0975, targetTime: '1:55:00' };
  const other = { id: 'e-b', name: '10 km', date: addDays(todayStr(), 17 * 7), sport: 'run', distanceKm: 10, targetTime: '0:50:00' };
  store.replaceArea('events', [ev, other]);
  store.replaceArea('plans', []);
  plans.createPlanForEvent(other, { daysPerWeek: 3, commitments: [1, 3, 5].map((d) => mkCommit('cross_football', d, { id: `c-${d}` })) });
  const made = plans.createPlanForEvent(ev, { daysPerWeek: 5 });
  let view = setupShell();
  plans.render(view, ev.id);
  assert.match(view.textContent, /Laufen 4× statt 5× pro Woche/);
  store.replaceArea('plans', store.get('plans').filter((p) => p.id === made.id));
  const free = plans.updatePlanFromToday(store.find('plans', made.id), ev, { daysPerWeek: 5 });
  store.patch('plans', free.id, { units: free.units.filter((u) => u.type !== 'long') });
  view = setupShell();
  plans.render(view, ev.id);
  assert.doesNotMatch(view.textContent, / statt \d×|Kein Long Run/, 'the person took the runs out, no commitment did');
});

test('TRAIN-06: programme unit from earlier versions shows duration and instructions', () => {
  const today = todayStr();
  store.replaceArea('events', [{ id: 'prog', name: 'Fit', kind: 'program', programType: 'fitness' }]);
  store.replaceArea('plans', [{ id: 'pp', eventId: 'prog', kind: 'program', startDate: today, endDate: addDays(today, 27), weeks: 4, phases: [], units: [
    { id: 'pu', planId: 'pp', eventId: null, date: today, type: 'strength', title: 'Kraft – Ganzkörper', dur: 40, desc: 'Ganzkörper, 3 Runden: Kniebeugen 12×', status: 'geplant', done: false },
  ] }]);
  const view = setupShell();
  session.render(view, 'pu');
  assert.match(view.textContent, /40\u00a0min/);
  assert.match(view.textContent, /Kniebeugen 12×/);
});

test('UI-06: free workouts appear in the calendar, on "Today" and in the statistics', () => {
  const today = todayStr();
  store.replaceArea('sessions', [{ id: 'free1', date: today, type: 'cross_bike', title: 'Radtour an der Elbe', distanceKm: 32, durationSec: 5400, plannedId: null, source: 'manual' }]);
  let view = setupShell();
  calendar.render(view);
  assert.ok(view.querySelector('.cal-dot--free'), 'dot for the free workout in the month');
  view = setupShell();
  dashboard.render(view);
  assert.match(view.textContent, /Radtour an der Elbe/);
  assert.match(view.textContent, /Training erfassen/);
  assert.doesNotMatch(view.textContent, /Ruhetag/, 'no "rest day" when training has already happened');
  view = setupShell();
  statistics.render(view);
  assert.match(view.textContent, /Trainings ohne Plan/);
  assert.match(view.textContent, /Radtour an der Elbe/);
});

test('TRAIN-28/MKT-05: import assigns to planned units – otherwise free workout; suggestions on "Today"', () => {
  const today = todayStr();
  store.replaceArea('plans', [{ id: 'p1', eventId: 'e1', units: [
    { id: 'u-run', planId: 'p1', date: today, type: 'easy', title: 'Lockerer Dauerlauf', status: 'geplant', targetDistanceKm: 8 },
    { id: 'u-run2', planId: 'p1', date: addDays(today, -1), type: 'long', title: 'Long Run', status: 'geplant', targetDistanceKm: 14 },
  ] }]);
  const run = saveImportedActivity({ date: today, durationSec: 2700, distanceKm: 8.1, avgHr: 140, splits: [{ km: 1, sec: 330 }], timeInZones: { 2: 2000 } }, 'run');
  assert.equal(run.matched.id, 'u-run');
  assert.equal(store.find('plans', 'p1').units.find((u) => u.id === 'u-run').status, 'erledigt');
  assert.equal(run.session.plannedId, 'u-run');
  assert.deepEqual(run.session.splits, [{ km: 1, sec: 330 }]);
  const bike = saveImportedActivity({ date: today, durationSec: 3600, distanceKm: 25 }, 'cross_bike');
  assert.equal(bike.matched, null, 'bike does not match a run');
  assert.equal(store.find('sessions', bike.session.id).plannedId, null);
  // Automatically imported run from yesterday: suggestion on "Today".
  store.upsert('sessions', { id: 'ah', date: addDays(today, -1), type: 'easy', title: 'Lauf (Apple Health)', distanceKm: 14, durationSec: 5000, source: 'apple-health', plannedId: null });
  const m = importedMatches(store.get('plans'), store.get('sessions'), today);
  assert.equal(m.length, 1);
  assert.equal(m[0].unit.id, 'u-run2');
  const view = setupShell();
  dashboard.render(view);
  assert.match(view.textContent, /Importierte Trainings zuordnen/);
  session.linkSession(m[0].plan, m[0].unit, m[0].session);
  assert.equal(importedMatches(store.get('plans'), store.get('sessions'), today).length, 0);
  assert.equal(store.find('sessions', 'ah').plannedId, 'u-run2');
});

test('UI-09: ▶ on "Today" starts directly, the unit has an action bar, runs collapse exercises', () => {
  const today = todayStr();
  store.replaceArea('events', [{ id: 'e9', name: 'HM', date: addDays(today, 60), distanceKm: 21.0975, sport: 'run' }]);
  store.replaceArea('plans', [{ id: 'p9', eventId: 'e9', startDate: addDays(today, -7), weeks: 10, phases: [], commitments: [], units: [
    { id: 'u9', planId: 'p9', date: today, dow: 1, week: 2, type: 'easy', title: 'Lockerer Dauerlauf', targetDistanceKm: 8, status: 'geplant' },
  ] }]);
  let view = setupShell();
  dashboard.render(view);
  const play = view.querySelectorAll('a').find((a) => a.getAttribute('href') === '#/workout/u9');
  assert.ok(play, '▶ is a link to the workout');
  assert.equal(play.getAttribute('aria-label'), 'Training starten: Lockerer Dauerlauf');

  view = setupShell();
  session.render(view, 'u9');
  const bar = view.querySelectorAll('.action-bar')[0];
  assert.ok(bar, 'action bar present');
  assert.match(bar.textContent, /Starten/);
  assert.match(bar.textContent, /Erledigt erfassen/);
  const ics = doc.getElementById('header-actions').querySelectorAll('button').map((b) => b.getAttribute('aria-label'));
  assert.ok(ics.includes('In Kalender übernehmen (.ics)'), `Header actions: ${ics.join(', ')}`);
  const details = view.querySelectorAll('details');
  if (details.length) assert.match(details[0].textContent, /Übungen für diese Einheit/);
});

test('UI-34: plan header only with "+" and "…" – rare actions with text in the menu', () => {
  const today = todayStr();
  store.replaceArea('events', [{ id: 'e8', name: 'HM', date: addDays(today, 60), distanceKm: 21.0975, sport: 'run' }]);
  store.replaceArea('plans', [{ id: 'p8', eventId: 'e8', startDate: today, weeks: 8, phases: [], commitments: [], units: [] }]);
  const view = setupShell();
  plans.render(view, 'e8');
  const labels = doc.getElementById('header-actions').querySelectorAll('button').map((b) => b.getAttribute('aria-label'));
  assert.deepEqual(labels, ['Einheit hinzufügen', 'Weitere Aktionen']);
  const titles = doc.getElementById('header-actions').querySelectorAll('button').map((b) => b.getAttribute('title'));
  assert.deepEqual(titles, labels, 'tooltip = name');
});

test('UI-29: Moving – "next free day" skips occupied days', () => {
  const units = [
    { id: 'a', date: '2026-10-01', type: 'easy', status: 'geplant' },
    { id: 'b', date: '2026-10-02', type: 'tempo', status: 'geplant' },
    { id: 'c', date: '2026-10-03', type: 'rest', status: 'geplant' },
  ];
  assert.equal(session.nextFreeDay(units, 'x', '2026-10-01'), '2026-10-03', 'rest day counts as free');
  assert.equal(session.nextFreeDay(units, 'a', '2026-10-01'), '2026-10-01', 'the unit itself does not block');
});

test('UI-23: dragging in the calendar – on a conflict first a confirmation prompt, then "Undo"', async () => {
  const today = todayStr();
  const mon = addDays(today, 7);
  const wed = addDays(today, 9);
  store.replaceArea('events', [{ id: 'e7', name: 'HM', date: addDays(today, 60), distanceKm: 21.1, sport: 'run' }]);
  store.replaceArea('plans', [{ id: 'p7', eventId: 'e7', startDate: today, weeks: 8, phases: [], commitments: [], units: [
    { id: 'm1', planId: 'p7', date: mon, dow: 1, type: 'cross_football', title: 'Fußball', status: 'geplant' },
    { id: 'w1', planId: 'p7', date: wed, dow: 3, type: 'cross_football', title: 'Fußball', status: 'geplant' },
  ] }]);
  for (const id of ['modal-root', 'toast-root']) if (!doc.getElementById(id)) doc.body.appendChild(doc.createElement('div')).setAttribute('id', id);
  const view = setupShell();
  for (const id of ['modal-root', 'toast-root']) { const e = doc.createElement('div'); e.setAttribute('id', id); doc.body.appendChild(e); }
  calendar.render(view);
  const unit = () => store.get('plans')[0].units.find((u) => u.id === 'm1');
  const pending = calendar.reschedule(unit(), wed);
  await new Promise((r) => setTimeout(r, 0));
  assert.equal(unit().date, mon, 'nothing saved without confirmation');
  const sheet = doc.getElementById('modal-root');
  assert.match(sheet.textContent, /An diesem Tag liegt bereits „Fußball“/);
  sheet.querySelectorAll('button').find((b) => b.textContent === 'Trotzdem verschieben').click();
  await pending;
  assert.equal(unit().date, wed);
  const undo = doc.getElementById('toast-root').querySelectorAll('button').find((b) => b.textContent === 'Rückgängig');
  assert.ok(undo, '"Undo" in the toast');
  undo.click();
  assert.equal(unit().date, mon, 'taken back');
});

test('UI-17: month calendar names units as short titles and for screen readers', () => {
  const today = todayStr();
  store.replaceArea('events', [{ id: 'e6', name: 'HM', date: addDays(today, 60), distanceKm: 21.1, sport: 'run' }]);
  store.replaceArea('plans', [{ id: 'p6', eventId: 'e6', startDate: today, weeks: 8, phases: [], commitments: [], units: [
    { id: 'l1', planId: 'p6', date: today, dow: 1, type: 'long', title: 'Long Run', targetDistanceKm: 14, status: 'geplant' },
  ] }]);
  const view = setupShell();
  calendar.render(view);
  const cell = view.querySelectorAll('button').find((b) => /\(heute\)/.test(b.getAttribute('aria-label') || ''));
  assert.ok(cell, 'cell for today');
  assert.match(cell.getAttribute('aria-label'), /Long 14 km/);
  assert.match(cell.textContent, /Long 14\u00a0km/);
});

test('strength beside club training: the choice shows only where it matters, is stored, and survives a recalculation', () => {
  const ev = { id: 'e-club', name: 'HM', date: addDays(todayStr(), 18 * 7), sport: 'run', distanceKm: 21.0975, targetTime: '1:55:00' };
  const football = (dow, extra = {}) => mkCommit('cross_football', dow, { id: `c-${dow}`, ...extra });
  const make = (commitments, options = {}) => {
    store.replaceArea('events', [ev]);
    store.replaceArea('plans', []);
    return plans.createPlanForEvent(ev, { level: 'fortgeschritten', daysPerWeek: 4, strengthDays: 2, commitments, ...options });
  };
  const doc = globalThis.document;
  const opened = (plan) => {
    setupShell();
    const root = doc.createElement('div'); root.setAttribute('id', 'modal-root'); doc.body.appendChild(root);
    plans.openPlanSetup(ev, { plan });
    return root.querySelectorAll('div').filter((x) => /^Kraft neben Fußballtraining/.test(x.textContent) && /Belastung der Woche|Kraft bekommt Tage/.test(x.textContent)).at(-1);
  };
  const strengthOn = (plan) => { const days = new Set(plan.units.filter((u) => u.fixed).map((u) => u.date)); return plan.units.filter((u) => u.type === 'strength' && days.has(u.date)).length; };

  let plan = make([football(2), football(4)]);
  assert.equal(plan.strengthOnClubDays, true);
  assert.ok(strengthOn(plan) > 10);
  assert.equal(opened(plan).hidden, false);
  assert.match(opened(plan).textContent, /An Trainingstagen.*An anderen Tagen.*Belastung der Woche wird dadurch nicht kleiner/);
  assert.equal(opened(make([])).hidden, true, 'no training');
  assert.equal(opened(make([football(2, { intensity: 'leicht' })])).hidden, true, 'light training only');
  assert.equal(opened(make([football(2)], { strengthDays: 0 })).hidden, true, 'no strength in the plan');

  plan = plans.updatePlanFromToday(make([football(2), football(4)]), ev, { strengthOnClubDays: false });
  assert.equal(plan.strengthOnClubDays, false);
  assert.equal(strengthOn(plan), 0);
  plan = plans.updatePlanFromToday(plan, ev, { commitments: [football(1), football(3)] });   // the editor of the commitments does not ask
  assert.equal(plan.strengthOnClubDays, false, 'the choice stays');
});

test('a plan from 4.4 beside club training: the new logic is offered with its reason, a plan without training hears nothing', () => {
  const ev = { id: 'e-44', name: 'HM', date: addDays(todayStr(), 18 * 7), sport: 'run', distanceKm: 21.0975, targetTime: '1:55:00' };
  const text = (commitments) => {
    store.replaceArea('events', [ev]);
    store.replaceArea('plans', []);
    const made = plans.createPlanForEvent(ev, { level: 'fortgeschritten', daysPerWeek: 4, strengthDays: 2, commitments });
    store.patch('plans', made.id, { gen: 5, strengthOnClubDays: undefined });
    const view = setupShell();
    plans.render(view, ev.id);
    return view.textContent;
  };
  const club = text([2, 4].map((d) => mkCommit('cross_football', d, { id: `c-${d}` })));
  assert.match(club, /Neue Planlogik verfügbar.*in Wochen ohne Spiel einen kurzen Tempolauf.*Vergangenes bleibt unverändert/);
  assert.doesNotMatch(club, /Tapering früher als nötig|länger als der Long Run/);
  assert.doesNotMatch(text([]), /Neue Planlogik verfügbar/);
});
