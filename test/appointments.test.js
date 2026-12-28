/* Single appointments of a run plan (since 4.4): entered in the editor, moved and deleted in the calendar.
   The plan arranges itself around them only in the weeks they affect – and only when the person says so. */
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import * as store from '../js/storage.js';
import { todayStr, addDays, isoDow, fmtDate } from '../js/ui.js';
import * as plans from '../js/plans.js';
import * as calendar from '../js/calendar.js';
import * as session from '../js/session.js';
import { mkCommit, isSingle } from '../js/commitments.js';
import { PLAN_GEN, PLAN_GEN_VOLUME } from '../js/plangen.js';
import { saveUnitPatch, removeUnit } from '../js/unit-actions.js';
import { offerAdjustment, saveAppointments, unitsAfterChange } from '../js/appointments.js';
import { planBodyHtml } from '../js/plan-share.js';

const doc = globalThis.document;
const wait = () => new Promise((r) => { setTimeout(r, 0); });
const byId = (id) => doc.getElementById(id);
function setupShell() {
  doc.body.childNodes = [];
  for (const id of ['header-title', 'header-subtitle', 'header-back', 'header-actions', 'modal-root', 'toast-root']) {
    const e = doc.createElement('div'); e.setAttribute('id', id); doc.body.appendChild(e);
  }
  const view = doc.createElement('div'); view.setAttribute('id', 'view'); doc.body.appendChild(view);
  return view;
}
const button = (root, name) => root.querySelectorAll('button').find((b) => b.textContent === name || b.getAttribute('aria-label') === name);
const inputs = (type) => byId('modal-root').querySelectorAll('input').filter((i) => i.getAttribute('type') === type);
function type(el, value) { el.value = value; el.dispatchEvent({ type: 'input' }); el.dispatchEvent({ type: 'change' }); }

const ev = () => ({ id: 'e1', name: 'Marathon', date: addDays(todayStr(), 24 * 7), sport: 'run', distanceKm: 42.195, targetTime: '4:00:00' });
/** Day `i` (0 = first) of plan week `w`. */
const day = (plan, w, i) => addDays(plan.startDate, (w - 1) * 7 + i);
const plan1 = () => store.get('plans')[0];
const sessions = (list, keep = () => true) => list.filter(keep).map((u) => `${u.id}|${u.date}|${u.type}|${u.targetDistanceKm ?? ''}`);
const weekOf = (plan) => (u) => Math.floor((Date.parse(u.date) - Date.parse(plan.startDate)) / (7 * 864e5)) + 1;

/** A plan with club training on two days, and matches on the given days. */
function setup(matchDays = () => [], options = {}) {
  const event = ev();
  store.replaceArea('events', [event]);
  store.replaceArea('plans', []);
  const made = plans.createPlanForEvent(event, { level: 'fortgeschritten', daysPerWeek: 4, strengthDays: 2, commitments: [2, 4].map((d) => mkCommit('cross_football', d, { id: `c-${d}` })), ...options });
  const dates = matchDays(made);
  if (dates.length) saveAppointments(made.id, event, [...made.commitments, ...dates.map((date, i) => mkCommit('match', isoDow(date), { id: `m-${i}`, date, time: '14:00' }))]);
  return { event, plan: plan1() };
}

beforeEach(() => {
  ['sessions', 'plans', 'health', 'events', 'checklist', 'cycle'].forEach((a) => store.replaceArea(a, []));
  store.setSetting('modules', {});
  store.setProfile({ name: 'Test', heightCm: 170, weightKg: 70, birthYear: 1990, sex: 'w', paceZones: null });
  setupShell();
});

test('a new match changes only the weeks it affects, every other session stays the very same', () => {
  const { event, plan } = setup();
  const date = day(plan, 9, 6);
  const n = saveAppointments(plan.id, event, [...plan.commitments, mkCommit('match', isoDow(date), { id: 'm', date, time: '15:00' })]);
  const after = plan1();
  assert.ok(n >= 1 && n <= 4, `${n} weeks adjusted`);
  const match = after.units.filter((u) => u.type === 'match');
  assert.deepEqual(match.map((u) => [u.date, u.time, u.fixed]), [[date, '15:00', true]]);
  assert.ok(!after.units.some((u) => !u.fixed && u.date === date), 'nothing else on match day');
  assert.ok(!after.units.some((u) => ['tempo', 'interval', 'long'].includes(u.type) && u.date === addDays(date, 1)), 'no demanding run the day after');
  const wk = weekOf(plan);
  assert.deepEqual(sessions(after.units, (u) => wk(u) < 9), sessions(plan.units, (u) => wk(u) < 9), 'the weeks before');
  assert.deepEqual(sessions(after.units, (u) => wk(u) > 13), sessions(plan.units, (u) => wk(u) > 13), 'the weeks well after');
  assert.deepEqual([after.anchorWeek, after.baseWeekKm, after.gen], [plan.anchorWeek, plan.baseWeekKm, plan.gen], 'the volume does not start anew');
});

test('the adjusted weeks are those of a plan built with the appointment from the start', () => {
  const { event, plan } = setup();
  const commitments = [...plan.commitments, ...[5, 7, 10].map((w) => mkCommit('match', 7, { id: `m-${w}`, date: day(plan, w, w === 7 ? 5 : 6) }))];
  const { units } = unitsAfterChange({ ...plan, commitments }, event, plan.commitments, { today: todayStr(), profile: store.profile() });
  const whole = plans.generatePlanUnits({ ...plan, commitments }, event, store.profile());
  const shape = (list) => list.map((u) => `${u.date}|${u.type}|${u.targetDistanceKm ?? ''}|${u.title}`).sort();
  assert.deepEqual(shape(units), shape(whole));
});

test('done and missed sessions, sessions added by hand and moved ones survive the adjustment', () => {
  const { event, plan } = setup();
  const inWeek = plan.units.filter((u) => weekOf(plan)(u) === 6 && !u.fixed);
  const [done, moved] = [inWeek.find((u) => u.type === 'easy' || u.type === 'recovery'), inWeek.find((u) => u.type === 'strength')];
  saveUnitPatch(plan.id, done.id, { status: 'erledigt' });
  saveUnitPatch(plan.id, moved.id, { date: day(plan, 6, 6), movedFrom: moved.date });
  const own = { id: 'own', planId: plan.id, date: day(plan, 6, 5), type: 'mobility', title: 'Yoga', status: 'geplant', manual: true };
  store.patch('plans', plan.id, { units: [...plan1().units, own] });
  saveAppointments(plan.id, event, [...plan.commitments, mkCommit('match', 5, { id: 'm', date: day(plan, 6, 4) })]);
  const ids = plan1().units.map((u) => u.id);
  for (const id of [done.id, moved.id, 'own']) assert.ok(ids.includes(id), id);
  assert.equal(ids.length, new Set(ids).size, 'no id twice');
});

test('moving a match in the calendar takes the appointment along; recalculating does not bring the old day back', async () => {
  const { plan } = setup((p) => [day(p, 9, 6), day(p, 12, 6)]);
  const match = plan.units.find((u) => u.commitmentId === 'm-0');
  const to = day(plan, 10, 2);
  calendar.render(byId('view'));
  const moving = calendar.reschedule(match, to);
  await wait();
  // Wednesday between two training days: the usual warning first, then the offer.
  button(byId('modal-root'), 'Trotzdem verschieben').click();
  await wait();
  assert.match(byId('modal-root').textContent, /Plan anpassen\?.*Der Termin ist geändert\. \d+ Wochen? im Plan/);
  const c = plan1().commitments.find((x) => x.id === 'm-0');
  assert.deepEqual([c.date, c.dow], [to, isoDow(to)], 'the appointment itself');
  assert.deepEqual(sessions(plan1().units, (u) => !u.fixed), sessions(plan.units, (u) => !u.fixed), 'no run changes before the answer');
  button(byId('modal-root'), 'Plan anpassen').click();
  await moving;
  const now = plan1();
  const m = now.units.filter((u) => u.commitmentId === 'm-0');
  assert.deepEqual(m.map((u) => [u.id, u.date, u.movedFrom ?? null, u.time]), [[match.id, to, null, '14:00']], 'once, on the new day, under its old id');
  assert.ok(!now.units.some((u) => !u.fixed && u.date === to), 'the runs of that day made room');
  assert.match(byId('toast-root').textContent, /Wochen? angepasst/);
  // Undo brings back everything.
  button(byId('toast-root'), 'Rückgängig').click();
  assert.deepEqual(sessions(plan1().units), sessions(plan.units));
  assert.deepEqual(plan1().commitments, plan.commitments);
  // Moved without adjusting: recalculating from today keeps the new day all the same.
  saveUnitPatch(plan.id, match.id, { date: to, movedFrom: match.date });
  const again = plans.updatePlanFromToday(plan1(), store.find('events', 'e1'), {});
  assert.deepEqual(again.units.filter((u) => u.commitmentId === 'm-0').map((u) => u.date), [to]);
});

test('"Leave as is" moves only the match; a run or a weekly training never brings up the question', async () => {
  const { plan } = setup((p) => [day(p, 9, 6)]);
  const match = plan.units.find((u) => u.type === 'match');
  const asked = offerAdjustment(plan.id, saveUnitPatch(plan.id, match.id, { date: day(plan, 9, 5), movedFrom: match.date }));
  await wait();
  button(byId('modal-root'), 'So lassen').click();
  assert.equal(await asked, false);
  assert.deepEqual(sessions(plan1().units, (u) => u.type !== 'match'), sessions(plan.units, (u) => u.type !== 'match'));
  const run = plan.units.find((u) => u.type === 'long' && weekOf(plan)(u) === 5);
  assert.equal(saveUnitPatch(plan.id, run.id, { date: addDays(run.date, -1), movedFrom: run.date }), null);
  assert.equal(plan1().units.find((u) => u.id === run.id).movedFrom, run.date);
  const club = plan.units.find((u) => u.commitmentId === 'c-2' && weekOf(plan)(u) === 5);
  assert.equal(saveUnitPatch(plan.id, club.id, { date: addDays(club.date, 1), movedFrom: club.date }), null);
  assert.equal(plan1().units.find((u) => u.id === club.id).movedFrom, club.date, 'one training moved, the weekly commitment stays');
  assert.deepEqual(plan1().commitments.find((c) => c.id === 'c-2'), plan.commitments.find((c) => c.id === 'c-2'));
});

test('a move that changes no run brings up no question', async () => {
  // A light extra training on a Friday without a run.
  const { event } = setup();
  const date = day(plan1(), 9, 4), to = day(plan1(), 10, 4);
  saveAppointments(plan1().id, event, [...plan1().commitments, mkCommit('cross_football', 5, { id: 'extra', date, intensity: 'leicht' })]);
  const plan = plan1();
  const extra = plan.units.find((u) => u.commitmentId === 'extra');
  const before = saveUnitPatch(plan.id, extra.id, { date: to, movedFrom: date });
  const { weeks, runs } = unitsAfterChange(plan1(), event, before.commitments, { today: todayStr(), profile: store.profile() });
  assert.deepEqual([weeks, runs], [[9, 10], []]);
  assert.equal(await Promise.race([offerAdjustment(plan.id, before), wait().then(() => 'asked')]), false);
});

test('a new plan takes over only the single appointments that lie ahead and before its race', () => {
  const { plan } = setup((p) => [day(p, 3, 6), day(p, 20, 6)]);
  const past = mkCommit('match', isoDow(addDays(todayStr(), -3)), { id: 'over', date: addDays(todayStr(), -3) });
  store.patch('plans', plan.id, { commitments: [...plan.commitments, past] });
  const next = { ...ev(), id: 'e2', name: 'Halbmarathon', date: addDays(todayStr(), 10 * 7), distanceKm: 21.0975, targetTime: '1:55:00' };
  store.replaceArea('events', [ev(), next]);
  plans.openPlanSetup(next);
  const root = byId('modal-root');
  button(root, 'Übernehmen').click();
  assert.match(root.textContent, /1 einzelner Termin am/);
  button(root, 'Plan erstellen').click();
  const made = store.get('plans').find((p) => p.eventId === 'e2');
  assert.deepEqual(made.commitments.map((c) => [c.type, c.date || c.dow]), [['cross_football', 2], ['cross_football', 4], ['match', day(plan, 3, 6)]]);
});

test('what another device changed while the question was open is not lost', async () => {
  const { plan } = setup((p) => [day(p, 9, 6)]);
  const match = plan.units.find((u) => u.type === 'match');
  const asked = offerAdjustment(plan.id, saveUnitPatch(plan.id, match.id, { date: day(plan, 9, 2), movedFrom: match.date }));
  await wait();
  const run = plan1().units.find((u) => u.type === 'easy' && weekOf(plan)(u) === 2);
  saveUnitPatch(plan.id, run.id, { status: 'erledigt' });
  button(byId('modal-root'), 'Plan anpassen').click();
  assert.equal(await asked, true);
  assert.equal(plan1().units.find((u) => u.id === run.id).status, 'erledigt');
});

test('a deleted match is off: the week gets its runs back, and recalculating does not bring the match back', async () => {
  const free = setup().plan;
  const { plan } = setup((p) => [day(p, 9, 6)]);
  const match = plan.units.find((u) => u.type === 'match');
  const asked = offerAdjustment(plan.id, removeUnit(plan.id, match.id));
  await wait();
  button(byId('modal-root'), 'Plan anpassen').click();
  assert.equal(await asked, true);
  assert.ok(!plan1().commitments.some(isSingle));
  const shape = (list) => list.map((u) => `${u.date}|${u.type}|${u.targetDistanceKm ?? ''}`).sort();
  assert.deepEqual(shape(plan1().units), shape(free.units), 'as if there had been no match');
  // A deleted run is just that.
  assert.equal(removeUnit(plan.id, plan1().units.find((u) => u.type === 'easy').id), null);
});

test('a match moved to where the plan has no place for it – race day, later, a season race – never disappears', () => {
  const { event, plan } = setup((p) => [day(p, 9, 6)]);
  const side = day(plan, 11, 5);
  store.upsert('events', { id: 'e2', name: 'Stadtlauf', date: side, sport: 'run', distanceKm: 10, priority: 'C', kind: 'race', status: 'geplant' });
  const base = plans.updatePlanFromToday(plan1(), event, {});
  assert.ok(base.sideRaces.some((r) => r.date === side), 'the season race is part of the plan');
  for (const to of [event.date, addDays(event.date, 3), side]) {
    store.replaceArea('plans', [JSON.parse(JSON.stringify(base))]);
    const match = plan1().units.find((u) => u.type === 'match');
    const at = match.date;
    saveUnitPatch(plan.id, match.id, { date: to, movedFrom: at });
    const where = () => plan1().units.filter((u) => u.type === 'match').map((u) => [u.id, u.date]);
    plans.updatePlanFromToday(plan1(), event, {});
    assert.deepEqual(where(), [[match.id, to]], `${to}: still there after recalculating`);
    // The editor leaves such an appointment alone as long as its date is not changed.
    plans.openCommitmentsEditor(plan1(), event);
    button(byId('modal-root'), 'Übernehmen & Plan berechnen').click();
    assert.doesNotMatch(byId('modal-root').textContent, /Möglich ist|steht schon ein Rennen/, `${to}: the editor can be saved`);
    assert.deepEqual(where(), [[match.id, to]], `${to}: still there after saving the editor`);
    // Back into the plan: an appointment like any other again.
    saveUnitPatch(plan.id, match.id, { date: at, movedFrom: to });
    plans.updatePlanFromToday(plan1(), event, {});
    assert.deepEqual(plan1().units.filter((u) => u.type === 'match').map((u) => [u.id, u.date, u.movedFrom ?? null]), [[match.id, at, null]]);
  }
});

test('the editor offers no day before the plan starts', () => {
  const { event, plan } = setup();
  const start = addDays(todayStr(), 5);
  store.patch('plans', plan.id, { startDate: start });
  plans.openCommitmentsEditor(plan1(), event);
  button(byId('modal-root'), 'Termin hinzufügen').click();
  const date = inputs('date').find((i) => i.getAttribute('max'));
  assert.equal(date.getAttribute('min'), start);
  type(date, addDays(start, -1));
  button(byId('modal-root'), 'Übernehmen & Plan berechnen').click();
  assert.ok(byId('modal-root').textContent.includes(`Möglich ist ${fmtDate(start)} bis`));
});

test('a change of title, duration, note or time stays with the appointment when the plan is recalculated', () => {
  const { event, plan } = setup((p) => [day(p, 9, 6)]);
  const match = plan.units.find((u) => u.type === 'match');
  assert.equal(saveUnitPatch(plan.id, match.id, { title: 'Pokal', targetDurationMin: 130, description: 'Kunstrasen', time: '11:00', date: match.date }), null, 'same day: no question');
  const m = plans.updatePlanFromToday(plan1(), event, {}).units.find((u) => u.type === 'match');
  assert.deepEqual([m.title, m.targetDurationMin, m.description, m.time, m.id], ['Pokal', 130, 'Kunstrasen', '11:00', match.id]);
});

test('the editor: enter, check, store – weekly commitments and past matches stay as they are', () => {
  const { event, plan } = setup();
  const past = mkCommit('match', isoDow(addDays(todayStr(), -3)), { id: 'over', date: addDays(todayStr(), -3) });
  store.patch('plans', plan.id, { commitments: [...plan.commitments, past] });
  plans.openCommitmentsEditor(plan1(), event);
  const root = byId('modal-root');
  assert.equal(inputs('time').length, 0, 'the past match is not offered for editing');
  const save = () => button(root, 'Übernehmen & Plan berechnen').click();
  button(root, 'Termin hinzufügen').click();
  save();
  assert.match(root.textContent, /Bitte ein Datum wählen/);
  const dates = () => inputs('date').filter((i) => i.getAttribute('max'));
  type(dates()[0], event.date);
  save();
  const first = plan.startDate > todayStr() ? plan.startDate : todayStr();
  assert.ok(root.textContent.includes(`Möglich ist ${fmtDate(first)} bis ${fmtDate(addDays(event.date, -1))}.`), 'race day is outside');
  type(dates()[0], day(plan, 5, 6));
  type(inputs('time')[0], '14:30');
  button(root, 'Termin hinzufügen').click();
  assert.deepEqual([dates()[1].value, inputs('time')[1].value], [day(plan, 6, 6), '14:30'], 'the next one a week later at the same time');
  type(dates()[1], day(plan, 5, 6));
  save();
  assert.match(root.textContent, /Diesen Termin gibt es an dem Tag schon/);
  type(dates()[1], day(plan, 7, 5));
  save();
  const now = plan1();
  assert.deepEqual(now.commitments.slice(0, 2), plan.commitments, 'weekly ones untouched, ids included');
  assert.deepEqual(now.commitments.slice(2).map((c) => [c.type, c.date, c.time]), [['match', past.date, null], ['match', day(plan, 5, 6), '14:30'], ['match', day(plan, 7, 5), '14:30']]);
  assert.deepEqual(now.units.filter((u) => u.type === 'match').map((u) => u.date), [day(plan, 5, 6), day(plan, 7, 5)]);
  assert.match(byId('toast-root').textContent, /Termine übernommen, \d+ Wochen angepasst/);
  const view = byId('view');
  plans.render(view, 'e1');
  assert.ok(view.textContent.includes(`2 einzelne Termine, nächster am ${fmtDate(day(plan, 5, 6))}`));
  assert.match(view.textContent, /14:30 · 120\smin/);
  // Taking one out again.
  plans.openCommitmentsEditor(plan1(), event);
  button(byId('modal-root'), 'Termin entfernen').click();
  button(byId('modal-root'), 'Übernehmen & Plan berechnen').click();
  assert.deepEqual(plan1().units.filter((u) => u.type === 'match').map((u) => u.date), [day(plan, 7, 5)]);
});

test('the editor: a plan of 4.4 keeps the weeks a new match does not affect, sessions and generation included', () => {
  const { event, plan } = setup();
  store.patch('plans', plan.id, { gen: PLAN_GEN_VOLUME });
  plans.openCommitmentsEditor(plan1(), event);
  button(byId('modal-root'), 'Termin hinzufügen').click();
  type(inputs('date').find((i) => i.getAttribute('max')), day(plan, 9, 6));
  button(byId('modal-root'), 'Übernehmen & Plan berechnen').click();
  const now = plan1(), wk = weekOf(plan);
  assert.equal(now.gen, PLAN_GEN_VOLUME, 'still offered the new logic');
  assert.equal(now.units.filter((u) => u.type === 'match').length, 1);
  assert.deepEqual(sessions(now.units, (u) => wk(u) < 9), sessions(plan.units, (u) => wk(u) < 9));
  assert.equal(now.anchorWeek, plan.anchorWeek, 'the volume does not start anew');
});

test('the editor asks where strength goes as soon as there is demanding training, and stores the answer', () => {
  const { event } = setup();
  plans.openCommitmentsEditor(plan1(), event);
  const root = byId('modal-root');
  const box = () => root.querySelectorAll('div').filter((x) => /^Kraft neben Fußballtraining/.test(x.textContent) && /Belastung der Woche|Kraft bekommt Tage/.test(x.textContent)).at(-1);
  assert.equal(box().hidden, false);
  button(root, 'leicht').click();
  assert.equal(box().hidden, true, 'light training is no demanding day');
  button(root, 'normal').click();
  button(root, 'An anderen Tagen').click();
  button(root, 'Übernehmen & Plan berechnen').click();
  const now = plan1(), fixed = new Set(now.units.filter((u) => u.fixed).map((u) => u.date));
  assert.equal(now.strengthOnClubDays, false);
  assert.ok(!now.units.some((u) => u.type === 'strength' && fixed.has(u.date)), 'strength moved off the training days');
});

test('the editor: a plan of an older logic is recalculated as a whole, a match on a side race\'s day is refused', () => {
  const { event, plan } = setup();
  store.patch('plans', plan.id, { gen: PLAN_GEN_VOLUME - 1, sideRaces: [{ eventId: 'e2', date: day(plan, 8, 6), priority: 'C', name: 'Stadtlauf', distanceKm: 10 }] });
  plans.openCommitmentsEditor(plan1(), event);
  button(byId('modal-root'), 'Termin hinzufügen').click();
  const date = () => inputs('date').find((i) => i.getAttribute('max'));
  type(date(), day(plan, 8, 6));
  button(byId('modal-root'), 'Übernehmen & Plan berechnen').click();
  assert.match(byId('modal-root').textContent, /An diesem Tag steht schon ein Rennen im Plan/);
  type(date(), day(plan, 9, 6));
  button(byId('modal-root'), 'Übernehmen & Plan berechnen').click();
  assert.equal(plan1().gen, PLAN_GEN);
  assert.equal(plan1().units.filter((u) => u.type === 'match').length, 1);
});

test('rescheduling a match asks for its time as well; the time shows wherever the session does', async () => {
  const { plan } = setup((p) => [day(p, 9, 6)]);
  const match = plan.units.find((u) => u.type === 'match');
  session.openReschedule(plan1(), match);
  assert.equal(inputs('time')[0].value, '14:00');
  type(inputs('time')[0], '18:30');
  button(byId('modal-root'), 'Verschieben').click();
  await wait();
  const now = plan1();
  assert.equal(now.commitments.find((c) => c.id === 'm-0').time, '18:30');
  const view = byId('view');
  session.render(view, match.id);
  assert.match(view.textContent, / · 18:30/);
  assert.match(planBodyHtml(now, 'Plan'), / · 18:30<\/td>/);
  session.openReschedule(now, now.units.find((u) => u.type === 'long'));
  assert.equal(inputs('time').length, 0, 'a run has no time to change');
});
