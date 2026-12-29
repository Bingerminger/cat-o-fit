/* Blood sugar and blood lipids (4.5): HbA1c, glucose, cholesterol (total, LDL, HDL), triglycerides.
   They are general health values with a recommended limit: the app says on which side a value lies and nothing
   more – no sport target, no projection, no “usual”. What is new about them: a unit with an offset (HbA1c in %), ranges
   with one side only, and the question whether the blood was drawn fasting. */
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import * as store from '../js/storage.js';
import { addDays, todayStr } from '../js/ui.js';
import { setLocale } from '../js/i18n.js';
import { setUnits, METRIC } from '../js/units.js';
import { labsCsv } from '../js/csv-export.js';
import {
  ANALYTES, ANALYTE_GROUPS, assess, fastingMatters, fromCanonical, groupLabel, hasOwnRef, implausible, labRecordsFromReport, limitsProblem,
  openSide, overview, refRange, toCanonical, toShown, toShownDelta, trend,
} from '../js/labs.js';
import { redFlags } from '../js/redflags.js';
import * as labsView from '../js/labs-view.js';

const NEW = ['hba1c', 'glucose', 'cholesterol', 'ldl', 'hdl', 'triglycerides'];
const T = '2026-12-29';
const lab = (analyte, value, date = T, extra = {}) => ({ id: `l-${analyte}-${date}-${value}`, analyte, value, date, schema: 2, ...extra });
const rate = (key, value, extra = {}, opts = {}) => assess(key, value, { today: T, record: lab(key, value, T, extra), ...opts });
const doc = globalThis.document;

beforeEach(async () => {
  localStorage.clear();
  store.clearActiveUser();
  store.saveFamily({ members: [{ id: 'u-1', name: 'Test', role: 'admin' }], settings: {}, pantry: [] });
  await store.login('u-1', '');
  store.setProfile({ name: 'Test', sex: 'w', birthYear: 1990 });
  store.setSetting('labsGate', { chronicCondition: false, medication: false, pregnancy: false, eatingDisorder: false });
});
afterEach(async () => { setUnits(METRIC); await setLocale('de'); });

/* ---- Catalogue and units ---- */

test('the six values: a group of their own, recommended limits only, with source and explanation', () => {
  assert.deepEqual(Object.keys(ANALYTES).filter((k) => ANALYTES[k].group === 'Blutzucker & Blutfette'), NEW);
  assert.ok(ANALYTE_GROUPS.includes('Blutzucker & Blutfette'));
  assert.equal(groupLabel('Blutzucker & Blutfette'), 'Blutzucker & Blutfette');
  for (const key of NEW) {
    const a = ANALYTES[key];
    assert.ok(a.source.length > 20 && a.hint.length > 20, key);
    for (const f of ['sport', 'sportBySex', 'higherBetter', 'lowerBetter']) assert.equal(a[f], undefined, `${key}: no ${f}`);
  }
});

test('HbA1c: mmol/mol and % by the master equation, there and back', () => {
  // Pairs as printed in guidelines.
  for (const [percent, mmol] of [[5, 31], [5.7, 39], [6, 42], [6.5, 48], [7, 53], [8, 64], [10, 86]]) {
    assert.equal(Math.round(toCanonical('hba1c', percent, '%')), mmol, `${percent} %`);
    assert.equal(Number(fromCanonical('hba1c', mmol, '%').toFixed(1)), percent, `${mmol} mmol/mol`);
  }
  for (const v of [5.2, 5.6, 6.4]) assert.equal(Number(fromCanonical('hba1c', toCanonical('hba1c', v, '%'), '%').toFixed(2)), v);
});

test('glucose and lipids: mg/dl and mmol/l', () => {
  for (const [key, mg, mmol] of [['glucose', 100, 5.55], ['glucose', 126, 6.99], ['cholesterol', 200, 5.17], ['ldl', 116, 3], ['hdl', 40, 1.03], ['triglycerides', 150, 1.69]]) {
    assert.equal(Number(toCanonical(key, mg, 'mg/dl').toFixed(2)), mmol, `${key} ${mg} mg/dl`);
    assert.equal(Math.round(fromCanonical(key, toCanonical(key, mg, 'mg/dl'), 'mg/dl')), mg);
  }
});

test('shown as labs print it; a change per month never carries the offset of the % scale', () => {
  assert.equal(toShown('hba1c', 37.698), 37.7);
  assert.equal(toShown('ldl', 3.3618), 3.36);
  setUnits({ labs: 'conventional' });
  assert.equal(toShown('hba1c', 38), 5.6);
  assert.equal(toShown('ldl', 3), 116);
  assert.equal(toShown('glucose', 5.5), 99);
  assert.equal(toShown('vitaminD', 75), 30, 'the others as before');
  assert.equal(toShownDelta('hba1c', 1), 0.0915, 'not 2.2');
  assert.equal(toShownDelta('ferritin', -4), -4);
  assert.equal(toShownDelta('ck', 3), 3);
});

test('wrong unit: noticed in both directions, real extremes stay possible', () => {
  for (const [key, value, unit] of [
    ['hba1c', 5.6, 'mmol/mol'], ['hba1c', 36, '%'], ['glucose', 92, 'mmol/l'], ['glucose', 5.1, 'mg/dl'], ['cholesterol', 190, 'mmol/l'], ['cholesterol', 5, 'mg/dl'],
    ['ldl', 116, 'mmol/l'], ['ldl', 3, 'mg/dl'], ['hdl', 55, 'mmol/l'], ['hdl', 1.4, 'mg/dl'], ['triglycerides', 95, 'mmol/l'], ['triglycerides', 1.1, 'mg/dl'],
  ]) assert.equal(implausible(key, toCanonical(key, value, unit)), true, `${key} ${value} ${unit}`);
  for (const [key, value, unit] of [
    ['hba1c', 34, 'mmol/mol'], ['hba1c', 11.5, '%'], ['glucose', 88, 'mg/dl'], ['glucose', 22, 'mmol/l'], ['cholesterol', 310, 'mg/dl'], ['ldl', 40, 'mg/dl'],
    ['ldl', 8, 'mmol/l'], ['hdl', 95, 'mg/dl'], ['triglycerides', 45, 'mg/dl'], ['triglycerides', 12, 'mmol/l'],
  ]) assert.equal(implausible(key, toCanonical(key, value, unit)), false, `${key} ${value} ${unit}`);
});

/* ---- Rating ---- */

test('rating: inside or outside the recommended limit, in calm words – no “favourable”, no sport', () => {
  const ok = rate('ldl', 2.6);
  assert.deepEqual([ok.status, ok.tone, ok.label, ok.sport], ['gut', 'good', 'im empfohlenen Bereich', null]);
  const high = rate('ldl', 3.4);
  assert.deepEqual([high.status, high.side, high.tone, high.label], ['hoch', 'high', 'warn', 'über der empfohlenen Grenze']);
  const low = rate('hdl', 0.8);
  assert.deepEqual([low.status, low.side, low.tone], ['niedrig', 'low', 'warn']);
  assert.equal(rate('hdl', 2.4).status, 'gut', 'no upper limit');
  assert.deepEqual(['w', 'm', null].map((sex) => rate('hdl', 1.1, {}, { sex }).status), ['niedrig', 'gut', 'gut'], 'a limit per sex, the lower one without');
  assert.equal(rate('hba1c', toCanonical('hba1c', 5.6, '%')).status, 'gut');
  assert.equal(rate('hba1c', toCanonical('hba1c', 5.7, '%')).status, 'hoch');
  assert.equal(rate('hba1c', 38).status, 'gut');
  assert.equal(rate('hba1c', 39).status, 'hoch');
});

test('rating: a value on its shown limit lies within, in both units', () => {
  for (const key of NEW) for (const unit of [ANALYTES[key].unit, Object.keys(ANALYTES[key].alt)[0]]) {
    setUnits({ labs: unit === ANALYTES[key].unit ? 'si' : 'conventional' });
    for (const sex of ['w', 'm', null]) for (const fasting of [true, false]) refRange(key, sex, { fasting }).forEach((limit) => {
      if (limit == null) return;
      const v = toCanonical(key, toShown(key, limit), unit);
      assert.equal(rate(key, v, { fasting }, { sex }).status, 'gut', `${key} ${toShown(key, limit)} ${unit} ${sex}`);
    });
  }
});

test('far outside: the text sends the person to a doctor, the supplement suggestions stay', () => {
  for (const [key, value, unit, extra] of [
    ['hba1c', 6.5, '%'], ['hba1c', 48, 'mmol/mol'], ['glucose', 126, 'mg/dl', { fasting: true }], ['glucose', 200, 'mg/dl', { fasting: false }], ['glucose', 14, 'mmol/l', {}],
    ['ldl', 195, 'mg/dl'], ['triglycerides', 10.5, 'mmol/l', { fasting: true }],
  ]) {
    const v = toCanonical(key, value, unit), a = rate(key, v, extra);
    assert.deepEqual([a.status, a.tone], ['hoch', 'bad'], `${key} ${value} ${unit}`);
    assert.ok(a.caveats.some((c) => /ärztlich abgeklärt/.test(c)), key);
    assert.deepEqual(redFlags({ labs: [lab(key, v, T, extra)], today: T, period: null }), []);
  }
  for (const [key, v] of [['hba1c', 41], ['glucose', 6], ['ldl', 3.8], ['triglycerides', 3]]) {
    assert.ok(!rate(key, v, { fasting: true }).caveats.some((c) => /ärztlich/.test(c)), `${key} ${v}`);
  }
});

test('typed in mg/dl, a value on the mg/dl limit is inside for a person who sees mmol/l, too', () => {
  const v = toCanonical('hdl', 46, 'mg/dl');
  assert.equal(rate('hdl', v, { enteredValue: 46, enteredUnit: 'mg/dl' }, { sex: 'w' }).status, 'gut');
  assert.equal(rate('hdl', v, {}, { sex: 'w' }).status, 'niedrig', '1.19 typed in mmol/l is below 1.2');
});

test('one step beyond the shown limit is outside, in both units', () => {
  for (const [key, value, unit, sex] of [['hdl', 45, 'mg/dl', 'w'], ['hdl', 38, 'mg/dl', 'm'], ['ldl', 117, 'mg/dl', 'w'], ['cholesterol', 195, 'mg/dl', 'w'], ['glucose', 100, 'mg/dl', 'w'], ['hba1c', 5.7, '%', 'w'],
    ['hdl', 1.18, 'mmol/l', 'w'], ['ldl', 3.1, 'mmol/l', 'm'], ['triglycerides', 153, 'mg/dl', 'w']]) {
    assert.notEqual(rate(key, toCanonical(key, value, unit), { fasting: true }, { sex }).status, 'gut', `${key} ${value} ${unit}`);
  }
});

test('pregnancy: not rated against the usual range, but against that of the own lab', () => {
  for (const key of NEW) {
    const v = ANALYTES[key].ref[1] ?? 1.4;
    assert.equal(rate(key, v, { fasting: true }, { sex: 'w', pregnant: true }).status, 'unbeurteilbar', key);
  }
  assert.match(rate('ldl', 4, {}, { sex: 'w', pregnant: true }).blocked, /Schwangerschaft/);
  assert.equal(rate('ldl', 4, { refHigh: 5.2, refSource: 'lab' }, { sex: 'w', pregnant: true }).status, 'gut');
});

/* ---- Fasting ---- */

test('glucose: the range applies fasting; “not stated” is not “no”, and a normal value is normal in any case', () => {
  assert.equal(rate('glucose', 6.2, { fasting: true }).status, 'hoch');
  const no = rate('glucose', 6.2, { fasting: false }), open = rate('glucose', 6.2);
  assert.deepEqual([no.status, open.status], ['unbeurteilbar', 'unbeurteilbar']);
  assert.match(no.blocked, /Nach dem Essen/);
  assert.match(open.blocked, /steht nicht, ob du nüchtern warst/);
  for (const extra of [{ fasting: true }, { fasting: false }, {}]) {
    assert.equal(rate('glucose', 4.9, extra).status, 'gut');
    assert.equal(rate('glucose', 3.4, extra).status, 'gut', 'no source names a lower limit');
    const low = rate('glucose', 2.6, extra);
    assert.deepEqual([low.status, low.tone, low.label], ['niedrig', 'bad', 'auffällig niedrig']);
    assert.ok(low.caveats.some((c) => /ärztlich abgeklärt/.test(c)));
  }
});

test('triglycerides: a wider range without fasting; without an answer the app says which one it used', () => {
  assert.deepEqual(refRange('triglycerides', 'w', { fasting: true }), ANALYTES.triglycerides.ref);
  assert.deepEqual(refRange('triglycerides', 'w', { fasting: false }), ANALYTES.triglycerides.refNotFasting);
  const between = (ANALYTES.triglycerides.ref[1] + ANALYTES.triglycerides.refNotFasting[1]) / 2;
  assert.equal(rate('triglycerides', between, { fasting: true }).status, 'hoch');
  assert.equal(rate('triglycerides', between, { fasting: false }).status, 'gut');
  const open = rate('triglycerides', between);
  assert.equal(open.status, 'gut');
  assert.ok(open.caveats.some((c) => /ob du nüchtern warst/.test(c)));
  assert.deepEqual(rate('triglycerides', 1).caveats, [], 'fine either way: nothing to say');
});

test('the forms only ask where the answer changes the rating', () => {
  assert.deepEqual([4.9, 6.2, 12].map((v) => fastingMatters('glucose', v)), [false, true, false]);
  assert.deepEqual([1, 1.85, 3].map((v) => fastingMatters('triglycerides', v)), [false, true, false]);
  assert.equal(fastingMatters('ldl', 9), false);
  const rows = [{ key: 'glucose', value: '6,2' }, { key: 'ldl', value: '3,1' }];
  assert.deepEqual(labRecordsFromReport({ date: T, rows, ctx: { fasting: null } }).askFasting, [ANALYTES.glucose.label]);
  for (const fasting of [true, false]) {
    const res = labRecordsFromReport({ date: T, rows, ctx: { fasting } });
    assert.deepEqual(res.askFasting, []);
    assert.ok(res.records.every((r) => r.fasting === fasting), 'the answer is stored, also a “no”');
  }
});

test('trend: only values drawn alike are compared – a meal is no trend; no projection', () => {
  const days = [-300, -200, -100, 0];
  const g = [4.9, 5, 4.9].map((v, i) => lab('glucose', v, addDays(T, days[i]), { fasting: true }));
  assert.equal(trend([...g, lab('glucose', 8.4, T, { fasting: false })], 'glucose').dir, 'flat', 'the value after a meal does not count');
  assert.equal(trend(g.map((l) => ({ ...l, fasting: null })), 'glucose'), null);
  const tg = [[1, true], [1.1, true], [2.6, false], [1.05, true]].map(([v, f], i) => lab('triglycerides', v, addDays(T, days[i]), { fasting: f }));
  assert.equal(trend(tg, 'triglycerides').n, 3);
  const ldl = [2.1, 2.6, 3].map((v, i) => lab('ldl', v, addDays(T, days[i + 1])));
  const tr = trend(ldl, 'ldl');
  assert.deepEqual([tr.dir, tr.daysToLimit], ['up', null]);
});

/* ---- One-sided ranges ---- */

test('own range: one limit is enough where the usual range has one side only', () => {
  assert.deepEqual(['ldl', 'hdl', 'b12', 'glucose', 'ferritin', 'crp'].map(openSide), ['low', 'high', 'high', 'low', null, null]);
  assert.equal(limitsProblem('ldl', null, 3.4), null);
  assert.equal(limitsProblem('ldl', 3.4, null), 'missing', 'a lower limit alone makes no sense for LDL');
  assert.equal(limitsProblem('hdl', 1.2, null), null);
  assert.equal(limitsProblem('ferritin', null, 300), 'missing');
  assert.equal(limitsProblem('ferritin', 300, 15), 'order');
  const rec = lab('ldl', 3.3, T, { refHigh: 3.4, refSource: 'lab' });
  assert.equal(hasOwnRef(rec), true);
  assert.deepEqual(refRange('ldl', 'w', rec), [null, 3.4]);
  const own = assess('ldl', 3.3, { record: rec });
  assert.deepEqual([own.status, own.ownRef, own.label], ['gut', true, 'im Referenzbereich']);
  assert.equal(assess('ldl', 3.6, { record: { ...rec, value: 3.6 } }).label, 'über dem Referenzbereich');
  const res = labRecordsFromReport({ date: T, rows: [
    { key: 'ldl', value: '130', unit: 'mg/dl', refHigh: '116' }, { key: 'hdl', value: '1,5', refLow: '1,2' }, { key: 'ferritin', value: '40', refHigh: '300' },
  ] });
  assert.equal(res.records.length, 2);
  assert.deepEqual([res.records[0].refLow, res.records[0].refHigh, res.records[0].refSource], [null, 3, 'lab']);
  assert.deepEqual([res.records[1].refLow, res.records[1].refHigh, res.records[1].refSource], [1.2, null, 'lab']);
  assert.match(res.errors.join(), /Ferritin: bitte beide Grenzen/);
});

/* ---- View ---- */

function shell() {
  doc.body.childNodes = [];
  for (const id of ['header-title', 'header-subtitle', 'header-back', 'header-actions', 'modal-root', 'toast-root']) {
    const e = doc.createElement('div'); e.setAttribute('id', id); doc.body.appendChild(e);
  }
  const view = doc.createElement('div'); view.setAttribute('id', 'view'); doc.body.appendChild(view);
  return view;
}
const button = (root, re) => root.querySelectorAll('button').find((b) => re.test(b.textContent));
const field = (root, name) => [...root.querySelectorAll('input'), ...root.querySelectorAll('select')].find((i) => i.getAttribute('aria-label') === name);
const change = (node, value) => { node.value = value; node.dispatchEvent({ type: 'change', target: node }); };
const openForm = () => {
  const view = shell();
  labsView.render(view);
  button(view, /Wert erfassen/).click();
  return doc.getElementById('modal-root');
};

test('detail: “up to”, the wording of the report, the source; in both unit systems', () => {
  store.replaceArea('labs', [
    lab('ldl', 3.362, todayStr(), { enteredValue: 130, enteredUnit: 'mg/dl' }), lab('hdl', 1.4, todayStr()), lab('hba1c', 34, todayStr()),
  ]);
  const text = () => {
    const view = shell();
    labsView.render(view);
    view.querySelectorAll('button').filter((b) => b.className === 'list-item').forEach((b) => b.click());
    return view.textContent;
  };
  const si = text();
  assert.match(si, /Empfohlen\sbis\s3\smmol\/l/);
  assert.match(si, /Auf dem Befund:\s130\smg\/dl\s=\s3,36\smmol\/l/);
  assert.match(si, /Empfohlen\sab\s1,2\smmol\/l/);
  assert.match(si, /Empfohlen\sbis\s38\smmol\/mol/);
  assert.doesNotMatch(si, /Sport-Zielbereich \d|günstigen Bereich/);
  setUnits({ labs: 'conventional' });
  const us = text();
  assert.match(us, /bis\s116\smg\/dL/);
  assert.match(us, /bis\s5,6\s%/);
});

test('form: the question stands below the value for glucose, is asked once before saving, and “no” is kept', () => {
  const root = openForm();
  assert.doesNotMatch(root.querySelectorAll('.field').map((f) => (f.parentNode.hidden || f.parentNode.parentNode.hidden ? '' : f.textContent)).join(), /Nüchtern \(/, 'ferritin: with the other circumstances');
  change(root.querySelectorAll('select')[0], 'glucose');
  field(root, 'Messwert').value = '6.2';
  button(root, /^Speichern/).click();
  assert.match(root.textContent, /Warst du nüchtern\?/);
  assert.equal(store.get('labs').length, 0);
  button(root, /^Nein$/).click();
  assert.doesNotMatch(root.querySelectorAll('div').find((d) => d.getAttribute('role') === 'alert' && !d.hidden)?.textContent || '', /nüchtern/);
  button(root, /^Speichern/).click();
  const [saved] = store.get('labs');
  assert.deepEqual([saved.analyte, saved.value, saved.fasting], ['glucose', 6.2, false]);
});

test('form: one limit for LDL is accepted, the unit is remembered for the next time', () => {
  let root = openForm();
  change(root.querySelectorAll('select')[0], 'ldl');
  change(field(root, 'Einheit'), 'mg/dl');
  field(root, 'Messwert').value = '110';
  field(root, 'Referenz bis').value = '116';
  button(root, /^Speichern/).click();
  const [saved] = store.get('labs');
  assert.deepEqual([saved.enteredValue, saved.enteredUnit, saved.refLow, saved.refHigh, saved.refSource], [110, 'mg/dl', null, 3, 'lab']);
  root = openForm();
  change(root.querySelectorAll('select')[0], 'ldl');
  assert.equal(root.querySelectorAll('option').filter((o) => o.selected && /mg\/dl|mmol\/l/.test(o.textContent)).at(-1).textContent, 'mg/dl');
});

test('report: one unit for all lipids, the question comes back only when it matters', () => {
  const view = shell();
  labsView.render(view);
  button(view, /Befund mit mehreren Werten/).click();
  const root = doc.getElementById('modal-root');
  change(field(root, `${ANALYTES.cholesterol.label}: Einheit`), 'mg/dl');
  assert.equal(field(root, `${ANALYTES.triglycerides.label}: Einheit`).value, 'mg/dl');
  assert.notEqual(field(root, `${ANALYTES.hba1c.label}: Einheit`).value, 'mg/dl');
  field(root, `${ANALYTES.cholesterol.label}: Messwert`).value = '185';
  field(root, `${ANALYTES.glucose.label}: Messwert`).value = '108';
  button(root, /Befund speichern/).click();
  assert.match(root.textContent, /Warst du nüchtern\?/);
  button(root, /^Ja$/).click();
  button(root, /Befund speichern/).click();
  const labs = store.get('labs');
  assert.equal(labs.length, 2);
  assert.ok(labs.every((l) => l.fasting === true));
});

test('overview and table: the values show up in every language', async () => {
  const labs = [lab('hba1c', 34), lab('glucose', 4.9, T, { fasting: true }), lab('cholesterol', 4.6), lab('ldl', 2.5), lab('hdl', 1.7), lab('triglycerides', 0.9)];
  for (const lang of ['de', 'en', 'fr', 'es', 'it', 'pt-BR', 'nl']) {
    await setLocale(lang);
    const rows = overview(labs, { sex: 'w', today: T });
    assert.equal(rows.length, 6, lang);
    assert.ok(rows.every((r) => r.assessment.status === 'gut' && r.label && !/labs\./.test(r.label + r.hint + r.assessment.label + r.assessment.source)), lang);
    assert.equal(new Set(rows.map((r) => r.label)).size, 6, lang);
    assert.match(labsCsv(labs), /HbA1c/);
  }
});
