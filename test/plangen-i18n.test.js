// Plans generated in English must give the follow-along player the same exercises and doses as
// the German ones: the player reads them from the unit text (js/show-program.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { setLocale } from '../js/i18n.js';
import { addDays } from '../js/ui.js';
import { generatePlanUnits, makePhases, weekTemplateFor } from '../js/plangen.js';
import { mkCommit } from '../js/commitments.js';
import { buildProgramUnits, PROGRAM_TYPES } from '../js/program.js';
import { dosesFromText } from '../js/show-program.js';

const START = '2026-10-05';
function raceUnits(key, sport, commitments = []) {
  const km = { hm: 21.0975, hyrox: 8, tri_olympic: 10 }[key];
  const distanceType = key === 'tri_olympic' ? 'tri-olympic' : null;
  const event = { id: 'e', name: 'Race', date: addDays(START, 11 * 7 + 5), distanceKm: km, sport, distanceType };
  const plan = { id: 'p', eventId: 'e', startDate: START, weeks: 12, phases: makePhases(12), level: 'fortgeschritten', daysPerWeek: 5,
    weekTemplate: weekTemplateFor(sport, 5), commitments, paces: null, sport, strengthDays: sport === 'run' ? 2 : 0 };
  return generatePlanUnits(plan, event, {});
}
const programUnits = () => Object.keys(PROGRAM_TYPES).flatMap((type) =>
  buildProgramUnits({ type, weeks: 8, daysPerWeek: 4 }, 'p', START));
const doses = (units) => units.filter((u) => ['strength', 'mobility', 'gym'].includes(u.type)).map((u) => {
  const d = dosesFromText(`${u.title || ''} · ${u.description || ''}`);
  return { rounds: d.rounds, roundRest: d.roundRest, items: d.items.map(({ id, reps, holdS, perSide }) => ({ id, reps, holdS, perSide })) };
});

// Every language whose catalog already has the plan texts (the others fall back to English).
const ROOT = new URL('../', import.meta.url);
const LANGS = Object.keys(JSON.parse(readFileSync(new URL('locales/languages.json', ROOT), 'utf8'))).filter((l) => l !== 'de')
  .filter((l) => { const ui = JSON.parse(readFileSync(new URL(`locales/${l}/ui.json`, ROOT), 'utf8')); return ui.plangen && ui.exerciseNames; });

for (const lang of LANGS) {
  for (const [name, make] of [['run (HM)', () => raceUnits('hm', 'run')], ['Hyrox', () => raceUnits('hyrox', 'hyrox')],
    ['triathlon', () => raceUnits('tri_olympic', 'triathlon')], ['programmes', programUnits],
    ['run beside club training', () => raceUnits('hm', 'run', [mkCommit('cross_football', 2, { id: 'a' }), mkCommit('cross_football', 4, { id: 'b' })])]]) {
    test(`${name}: ${lang} plan texts carry the same exercises and doses as German`, async () => {
      const de = doses(make());
      assert.ok(de.some((d) => d.items.length), 'the German plan names exercises');
      await setLocale(lang);
      try { assert.deepEqual(doses(make()), de); } finally { await setLocale('de'); }
    });
  }
}

test('the note about the training of the day adds no exercise to a strength session', () => {
  const of = (commitments) => doses(raceUnits('hm', 'run', commitments).filter((u) => u.type === 'strength' && u.phase === 'base')).map((d) => JSON.stringify(d));
  const own = new Set(of([])), shared = new Set(of([mkCommit('cross_football', 2, { id: 'a' }), mkCommit('cross_football', 4, { id: 'b' })]));
  assert.deepEqual([...shared], [...own]);
});
