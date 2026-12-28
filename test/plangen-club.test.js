/* =========================================================================
   plangen-club.test.js — run plans beside club training (since 4.5): the short tempo run in weeks
   without a match, strength on the days of club training, and what the rest of the app makes of
   two sessions the plan stacked on purpose.
   ========================================================================= */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  PLAN_GEN, planWindow, racePlanPhases, weekTemplateFor, generatePlanUnits, buildWeekUnits, volumeConfig, weekVolumes, phaseForWeek,
  planOutdated, planShortfall, coveredFixed,
} from '../js/plangen.js';
import { mkCommit } from '../js/commitments.js';
import { planPaces } from '../js/vdot.js';
import { isHard, mergeFromDate, mergeRegeneratedWeek } from '../js/planflow.js';
import { weekCollisions, destackSuggestion } from '../js/triage.js';
import { footballFollowupEase } from '../js/rolling.js';
import { coachDecision } from '../js/coach.js';
import { addDays, diffDays, isoDow } from '../js/ui.js';

const TODAY = '2027-01-04';   // a Monday
const RUN = new Set(['easy', 'long', 'tempo', 'interval', 'recovery', 'run']);
const isTempo = (u) => !u.fixed && (u.type === 'tempo' || u.type === 'interval');
const isStrength = (u) => !u.fixed && u.type === 'strength';
const fb = (dow, extra = {}) => mkCommit('cross_football', dow, { id: `c-${dow}`, ...extra });
const matchOn = (date) => mkCommit('match', isoDow(date), { id: `m-${date}`, date, time: '14:00' });
/** `n` matches on weekday `dow`, every `every` weeks, from the week of `from` on. */
const matches = (from, dow, every, n) => Array.from({ length: n }, (_, i) => matchOn(addDays(from, dow - 1 + i * 7 * every)));

/** An invented marathon plan of 40 weeks. `extra(start)` adds single appointments. */
function season({ club = [2, 4], extra = () => [], days = 4, level = 'fortgeschritten', strengthDays = 2, weeks = 40, km = 42.195, targetSec = 16200, weekKm = 25, ...fields } = {}) {
  const race = addDays(addDays(TODAY, 7), weeks * 7 - 1);
  const { start, weeks: w } = planWindow(race, TODAY);
  const event = { id: 'e', name: 'R', date: race, distanceKm: km, sport: 'run' };
  const plan = {
    id: 'p', eventId: 'e', startDate: start, endDate: race, weeks: w, level, daysPerWeek: days, baseWeekKm: weekKm, baseLongKm: 12,
    paces: planPaces({ distanceKm: km, targetSec }).zones, phases: racePlanPhases(w, start, race, true), weekTemplate: weekTemplateFor('run', days),
    raceDayJoinsTaper: true, sport: 'run', strengthDays, gen: PLAN_GEN,
    commitments: [...club.map((c) => (typeof c === 'number' ? fb(c) : c)), ...extra(start)], ...fields,
  };
  const units = generatePlanUnits(plan, event, {});
  const targets = weekVolumes(plan, volumeConfig(plan, event, plan.paces));
  /** Build and peak weeks before the taper, with what counts for the tempo run. */
  const key = [];
  for (let n = 1; n < w; n++) {
    if (!['build', 'peak'].includes(phaseForWeek(plan, n).key) || targets[n].taper) continue;
    const list = units.filter((u) => u.week === n);
    key.push({ week: n, from: addDays(start, (n - 1) * 7), list, target: targets[n], deload: targets[n].deload, match: list.some((u) => u.type === 'match'), tempo: list.some(isTempo) });
  }
  return { plan, event, units, targets, key, start };
}
/** The first Monday of the build phase of that plan. */
const buildFrom = (start) => addDays(start, 15 * 7);
const kmOf = (list) => list.filter((u) => RUN.has(u.type) && !u.fixed).reduce((a, u) => a + (u.targetDistanceKm || 0), 0);
const none = (bad, what) => assert.equal(bad.length, 0, `${what}: ${bad.length}, e.g.\n  ${bad.slice(0, 10).join('\n  ')}`);

const CLUBS = { 'Tue+Thu': [2, 4], 'Mon+Wed': [1, 3], 'Tue+Fri': [2, 5], 'Mon+Thu': [1, 4], 'Wed+Fri': [3, 5], 'Tue+Wed': [2, 3], 'Wed+Thu': [3, 4] };
const SEASONS = {
  'no matches': () => [],
  '12 Sundays in a row': (s) => matches(buildFrom(s), 7, 1, 12),
  'every other Sunday': (s) => matches(s, 7, 2, 20),
  'every other Saturday': (s) => matches(s, 6, 2, 20),
  'Sunday and Monday in turn': (s) => [...matches(s, 7, 4, 10), ...matches(addDays(s, 14), 1, 4, 10)],
  'every Sunday': (s) => matches(s, 7, 1, 40),
};

/* ---------------- The short tempo run ---------------- */
test('CLUB-T: with training twice a week, every build and peak week without a match holds a tempo run', () => {
  const bad = [];
  for (const club of ['Tue+Thu', 'Mon+Wed']) for (const [name, extra] of Object.entries(SEASONS)) for (const days of [3, 4, 5]) {
    if (name === 'Sunday and Monday in turn') continue;   // a match on Monday takes the only day some weeks have
    const { key } = season({ club: CLUBS[club], extra, days });
    const off = key.filter((k) => !k.match && !k.deload);
    if (name === 'no matches' && off.length < 12) bad.push(`${club}/${name}: only ${off.length} weeks to look at`);
    if (name === 'every Sunday' && off.length) bad.push(`${club}/${name}: ${off.length} weeks without a match`);
    off.filter((k) => !k.tempo).forEach((k) => bad.push(`${club}/${name}/${days}d W${k.week}: ${k.list.map((u) => `${isoDow(u.date)}${u.type}`).join(' ')}`));
  }
  none(bad, 'weeks without a tempo run');
});

test('CLUB-T: the tempo run borders on one training at most, never on a match, the long run or another hard run', () => {
  const bad = [];
  for (const [club, dows] of Object.entries(CLUBS)) for (const [name, extra] of Object.entries(SEASONS)) for (const days of [3, 4, 5, 6]) for (const level of ['einsteiger', 'fortgeschritten', 'leistung']) {
    const { units, event } = season({ club: dows, extra, days, level });
    const fixedHard = new Map(units.filter((u) => u.fixed && isHard(u)).map((u) => [u.date, u.type]));
    const runs = units.filter((u) => !u.fixed && RUN.has(u.type) && isHard(u));
    for (const u of units.filter(isTempo)) {
      if (diffDays(u.date, event.date) <= 14) continue;
      const tag = `${club}/${name}/${days}d/${level} ${u.date}`;
      const near = [addDays(u.date, -1), addDays(u.date, 1)].map((d) => fixedHard.get(d)).filter(Boolean);
      if (fixedHard.has(u.date)) bad.push(`${tag}: on the day of a commitment`);
      if (near.length > 1) bad.push(`${tag}: between two commitments`);
      if (near.includes('match')) bad.push(`${tag}: next to a match`);
      if (near.length && u.type !== 'tempo') bad.push(`${tag}: ${u.type} beside a training`);
      const other = runs.find((x) => x !== u && Math.abs(diffDays(x.date, u.date)) === 1);
      if (other) bad.push(`${tag}: next to the ${other.type} of ${other.date}`);
      // Not the third hard day in a row either: two trainings on consecutive days are enough.
      if ((fixedHard.has(addDays(u.date, -1)) && fixedHard.has(addDays(u.date, -2))) || (fixedHard.has(addDays(u.date, 1)) && fixedHard.has(addDays(u.date, 2)))) bad.push(`${tag}: a third demanding day in a row`);
    }
  }
  none(bad, 'badly placed tempo runs');
});

test('CLUB-T: only weeks without a match, a deload and a side race get one – and the short session is easy but for its middle', () => {
  const { units, key } = season({ extra: SEASONS['every other Sunday'] });
  for (const k of key.filter((x) => x.match || x.deload)) assert.ok(!k.tempo, `W${k.week}: ${k.match ? 'match' : 'deload'}`);
  const short = units.filter((u) => u.besideClub);
  assert.ok(short.length >= 4);
  for (const u of short) {
    assert.equal(u.type, 'tempo');
    assert.equal(u.paceKey, 'threshold');
    const { warmupKm, cooldownKm, segments } = u.intervals;
    const work = segments.reduce((a, s) => a + s.workSec, 0) / 60;
    assert.ok(work >= 12 && work <= 18, `${work} min of tempo`);
    assert.ok(warmupKm >= 1.5 && cooldownKm >= 1);
    const middle = segments.reduce((a, s) => a + s.workSec / ((u.targetPaceSecPerKm + u.targetPaceMaxSecPerKm) / 2) + s.restSec / 400, 0);
    assert.ok(Math.abs(warmupKm + cooldownKm + middle - u.targetDistanceKm) <= 0.5, `${warmupKm} + ${middle.toFixed(1)} + ${cooldownKm} is not ${u.targetDistanceKm}`);
    assert.ok(u.targetDistanceKm <= 12);
    assert.match(u.title, new RegExp(`${segments.length}×6 min`));
    assert.ok(u.description.includes(`${segments.length}×6 min`) && !/\{\w+\}/.test(u.description), u.description);
  }
  // A side race within the week: the race provides the intensity.
  const free = season();
  const w = free.key.find((k) => !k.deload && k.tempo && k.list.some((u) => u.besideClub));
  const raced = generatePlanUnits({ ...free.plan, sideRaces: [{ eventId: 's', date: addDays(w.from, 6), priority: 'C', name: 'S', distanceKm: 10 }] }, free.event, {});
  assert.ok(!raced.some((u) => u.week === w.week && u.besideClub));
});

test('CLUB-T: the short tempo run is as long as the easy run a match week has in its place, and the week stays near its target', () => {
  const bad = [];   // (at the top of a plan the runs sit at their longest, and a Saturday match takes a run: a week may then stay under its target)
  // The same week of the same plan, without a match (short tempo run) and with one (easy run with strides).
  for (const days of [3, 4, 5]) {
    const free = season({ days }).key, busy = season({ extra: SEASONS['every Sunday'], days }).key;
    const quality = (k) => k.list.find((u) => u.besideClub || u.downgradedFrom === 'quality').targetDistanceKm;
    free.forEach((k, i) => { if (!k.deload && Math.abs(quality(k) - quality(busy[i])) > 0.5) bad.push(`${days}d W${k.week}: ${quality(k)} and ${quality(busy[i])} km`); });
  }
  for (const club of Object.keys(CLUBS)) for (const name of ['no matches', '12 Sundays in a row', 'every other Saturday']) for (const days of [4, 5]) {
    const { key, plan } = season({ club: CLUBS[club], extra: SEASONS[name], days });
    let last = null;
    for (const k of key) {
      const km = kmOf(k.list), tag = `${club}/${name}/${days}d W${k.week}`;
      if ((name !== 'every other Saturday' && km < k.target.km * 0.84) || km > k.target.km + 1) bad.push(`${tag}: ${km} km, target ${k.target.km}`);
      if (!k.deload) { if (last && km > last * 1.1 + 1.5) bad.push(`${tag}: ${last} → ${km} km`); last = km; }
    }
    assert.equal(plan.level, 'fortgeschritten');
  }
  none(bad, 'volume');
});

test('CLUB-T: a week too small for a tempo run keeps the easy run with strides', () => {
  const { units, targets } = season({ level: 'einsteiger', km: 10, targetSec: 4500, weeks: 16, weekKm: 8, days: 3 });
  const short = units.filter((u) => u.besideClub);
  for (const u of short) {
    assert.ok(u.targetDistanceKm <= targets[u.week].km * 0.4 + 0.25, `${u.targetDistanceKm} of ${targets[u.week].km} km`);
    assert.ok(u.intervals.warmupKm >= 1.5 && u.intervals.cooldownKm >= 1, `${u.targetDistanceKm} km leave ${u.intervals.warmupKm} km to warm up`);
  }
  assert.ok(units.some((u) => ['build', 'peak'].includes(u.phase) && !targets[u.week].deload && u.downgradedFrom === 'quality'), 'some weeks are too small');
});

test('CLUB-T: other sports and plans with a calm day do not change', () => {
  const { units } = season({ club: [2] });
  assert.ok(units.some(isTempo));
  assert.ok(!units.some((u) => u.besideClub), 'one training leaves a calm day');
  assert.ok(!season({ club: [fb(2, { intensity: 'leicht' }), fb(4, { intensity: 'leicht' })] }).units.some((u) => u.besideClub || u.withClub), 'light training is no hard day');
  assert.ok(!season({ club: [] }).units.some((u) => u.besideClub || u.withClub));
});

/* ---------------- Strength on the days of club training ---------------- */
/** Longest chain of days with a demanding session, strength included. */
function longestChain(units) {
  const hard = new Set(units.filter(isHard).map((u) => u.date));
  let best = 0;
  for (const d of hard) { if (hard.has(addDays(d, -1))) continue; let n = 1; while (hard.has(addDays(d, n))) n++; best = Math.max(best, n); }
  return best;
}

test('CLUB-S: strength goes on the days of club training, never on a match day or the day before one', () => {
  const bad = [];
  for (const club of ['Tue+Thu', 'Mon+Wed', 'Mon+Thu', 'Tue+Fri']) for (const [name, extra] of Object.entries(SEASONS)) for (const strengthDays of [1, 2]) {
    const { units, plan, targets } = season({ club: CLUBS[club], extra, strengthDays });
    const training = new Set(units.filter((u) => u.type === 'cross_football').map((u) => u.date));
    const match = new Set(units.filter((u) => u.type === 'match').map((u) => u.date));
    const hardRun = new Set(units.filter((u) => !u.fixed && RUN.has(u.type) && isHard(u)).map((u) => u.date));
    for (const u of units.filter(isStrength)) {
      const tag = `${club}/${name}/${strengthDays}× ${u.date}`;
      if (match.has(u.date) || match.has(addDays(u.date, 1))) bad.push(`${tag}: on or before a match`);
      if (hardRun.has(u.date)) bad.push(`${tag}: on a hard run`);
      if (!!u.withClub !== training.has(u.date)) bad.push(`${tag}: marked ${!!u.withClub}, training ${training.has(u.date)}`);
      // Another day only when a training day is not possible (a match on it or the day after).
      const from = addDays(plan.startDate, (u.week - 1) * 7);
      const possible = [...training].filter((d) => d >= from && d <= addDays(from, 6) && !match.has(d) && !match.has(addDays(d, 1)));
      const used = units.filter((x) => isStrength(x) && x.week === u.week && x.withClub).length;
      if (!training.has(u.date) && used < Math.min(strengthDays, possible.length)) bad.push(`${tag}: a training day was left`);
    }
    for (let w = 1; w <= plan.weeks; w++) {
      const n = units.filter((u) => isStrength(u) && u.week === w).length;
      if (n > strengthDays || (targets[w].taper && n)) bad.push(`${club}/${name} W${w}: ${n} strength sessions`);
      if (!targets[w].taper && phaseForWeek(plan, w).key !== 'taper' && n < strengthDays && !SEASONS[name](plan.startDate).length) bad.push(`${club}/${name} W${w}: ${n} of ${strengthDays}`);
    }
  }
  none(bad, 'strength');
});

test('CLUB-S: hard days are bundled – two in a row beside two trainings, three with matches', () => {
  for (const club of ['Tue+Thu', 'Mon+Wed']) for (const [name, extra] of Object.entries(SEASONS)) {
    if (name === 'Sunday and Monday in turn') continue;
    const own = longestChain(season({ club: CLUBS[club], extra }).units);
    assert.ok(own <= (name === 'no matches' ? 2 : 3), `${club}/${name}: ${own} hard days in a row`);
    const apart = longestChain(season({ club: CLUBS[club], extra, strengthOnClubDays: false }).units);
    assert.ok(apart > own, `${club}/${name}: with strength on days of its own ${apart}`);
  }
});

test('CLUB-S: switched off, strength keeps days of its own', () => {
  for (const extra of Object.values(SEASONS)) {
    const { units } = season({ extra, strengthOnClubDays: false });
    const fixed = new Set(units.filter((u) => u.fixed).map((u) => u.date));
    assert.ok(units.some(isStrength));
    assert.ok(!units.some((u) => isStrength(u) && (fixed.has(u.date) || u.withClub)));
  }
});

test('CLUB-S: the note on a shared day says so, a strength session on a day of its own does not', () => {
  const { units } = season({ club: [2] });
  const shared = units.find((u) => isStrength(u) && u.withClub), alone = units.find((u) => isStrength(u) && !u.withClub);
  assert.match(shared.description, /Fußballtraining/);
  assert.doesNotMatch(alone.description, /Fußballtraining/);
});

test('CLUB-S: training another plan enters counts as well', () => {
  const a = season({ strengthDays: 0 });
  const b = season({ club: [], km: 21.0975, targetSec: 6900 });
  const units = generatePlanUnits(b.plan, b.event, {}, { coveredFixed: coveredFixed([a.plan].map((p) => ({ ...p, units: a.units })), 'other') });
  const training = new Set(a.units.filter((u) => u.fixed).map((u) => u.date));
  const strength = units.filter(isStrength);
  assert.ok(strength.length > 20 && strength.every((u) => training.has(u.date) && u.withClub));
  assert.ok(units.some((u) => u.besideClub));
});

test('CLUB-W: a week built alone equals that week of the whole plan', () => {
  const shape = (u) => `${u.date}|${u.type}|${u.targetDistanceKm ?? ''}|${!!u.withClub}|${!!u.besideClub}`;
  const bad = [];
  for (const club of ['Tue+Thu', 'Mon+Wed']) for (const [name, extra] of Object.entries(SEASONS)) {
    const { plan, event, units } = season({ club: CLUBS[club], extra });
    for (let w = 1; w <= plan.weeks; w++) {
      if (buildWeekUnits(plan, event, {}, w).map(shape).sort().join() !== units.filter((u) => u.week === w).map(shape).sort().join()) bad.push(`${club}/${name} W${w}`);
    }
  }
  none(bad, 'weeks');
});

/* ---------------- What the rest of the app makes of it ---------------- */
test('CLUB-C: the week check does not object to what the plan stacked on purpose', () => {
  const { plan, key, units } = season();
  for (const k of key) assert.deepEqual(weekCollisions(units, k.from, plan.startDate).map((c) => c.kind), [], `W${k.week}`);
  // With a match on Sunday the week does hold many demanding sessions, and the check goes on saying so.
  const s = season({ extra: SEASONS['every Sunday'] });
  const withMatch = s.key.find((k) => !k.deload);
  assert.ok(weekCollisions(s.units, withMatch.from, s.plan.startDate).some((c) => c.kind === 'too-many-hard'));
});

test('CLUB-C: a session the person moved is judged like any other', () => {
  const { plan, key, units } = season();
  const k = key.find((x) => !x.deload && x.list.some((u) => u.besideClub));
  const move = (pick, date) => units.map((u) => (u === k.list.find(pick) ? { ...u, date, movedFrom: u.date } : u));
  const kinds = (list) => weekCollisions(list, k.from, plan.startDate).map((c) => c.kind);
  const tempo = k.list.find((u) => u.besideClub), long = k.list.find((u) => u.type === 'long');
  assert.ok(kinds(move((u) => u === tempo, addDays(k.from, 2))).includes('hard-b2b'), 'tempo between the two trainings');
  assert.ok(kinds(move((u) => u === tempo, addDays(k.from, 1))).includes('double-hard'), 'tempo on the day of a training');
  assert.ok(kinds(move((u) => u === long, addDays(tempo.date, -1))).includes('hard-b2b'), 'the long run right before the tempo run');
  const more = [...units, { id: 'x', planId: 'p', date: addDays(k.from, 4), type: 'interval', title: 'Intervalle', status: 'geplant' }];
  const crowded = weekCollisions(more, k.from, plan.startDate).filter((c) => c.kind === 'too-many-hard');
  assert.equal(crowded.length, 1, 'one more demanding session is one too many');
  assert.match(crowded[0].text, /^7 /, 'and the note counts all of them');
  const third = [...units, { id: 'x', planId: 'p', date: addDays(k.from, 1), type: 'interval', title: 'Intervalle', status: 'geplant' }];
  assert.ok(weekCollisions(third, k.from, plan.startDate).some((c) => c.kind === 'double-hard'), 'a third demanding session on a training day');
  const eve = kinds(move((u) => u.withClub && isoDow(u.date) === 4, addDays(long.date, -1)));
  assert.ok(eve.includes('hard-b2b') && eve.includes('too-many-hard'), 'strength the day before the long run');
});

test('CLUB-C: nobody suggests moving the strength session off the training day', () => {
  const { units, key } = season();
  const k = key.find((x) => !x.deload);
  const day = k.list.find((u) => u.withClub).date;
  assert.equal(destackSuggestion(units, addDays(day, -1)), null);
  // Also with a free day in reach: strength shares the day on purpose.
  const alone = k.list.filter((u) => u.date === day);
  assert.equal(destackSuggestion(alone, addDays(day, -1)), null);
  assert.equal(destackSuggestion(alone.map(({ withClub, ...u }) => u), addDays(day, -1)).move.type, 'strength', 'without the mark it would be moved');
  // Another session on that day still is a stack – and the other session is the one to move.
  const extra = { id: 'x', planId: 'p2', date: day, type: 'easy', title: 'Locker', targetDistanceKm: 6, status: 'geplant' };
  const s = destackSuggestion([...units, extra], addDays(day, -1));
  assert.ok(!s || s.move.id === 'x');
});

test('CLUB-C: after club training the coach leaves alone what the plan put beside it, after a match it does not', () => {
  const { units, key } = season({ club: CLUBS['Mon+Wed'] });
  const k = key.find((x) => !x.deload && x.list.some((u) => u.besideClub));
  const tempo = k.list.find((u) => u.besideClub), training = addDays(tempo.date, -1);
  const done = (type) => units.map((u) => (u.date === training ? { ...u, type: u.fixed ? type : u.type, status: 'erledigt' } : u));
  assert.equal(footballFollowupEase({ units: done('cross_football'), sessions: [], today: training }), null);
  assert.equal(footballFollowupEase({ units: done('match'), sessions: [], today: training }).unit.id, tempo.id);
  // A match nobody had planned, logged on the day of the training.
  const played = [{ id: 's', date: training, type: 'match', durationSec: 5400 }];
  assert.equal(footballFollowupEase({ units: done('cross_football'), sessions: played, today: training }).unit.id, tempo.id);
  // The strength session of the training day itself, the training done before it.
  const strength = k.list.find((u) => u.withClub);
  const only = units.filter((u) => u.date <= strength.date).map((u) => (u.fixed && u.date === strength.date ? { ...u, status: 'erledigt' } : u));
  assert.equal(footballFollowupEase({ units: only, sessions: [], today: strength.date }), null);
});

test('CLUB-C: whoever follows the plan hears nothing about it from the coach', () => {
  for (const club of ['Tue+Thu', 'Mon+Wed']) {
    const { plan, event, units, key } = season({ club: CLUBS[club] });
    const weeks = key.filter((k) => !k.deload).slice(1, 5);
    const RPE = { easy: 3, recovery: 2, long: 5, tempo: 7, interval: 8, strength: 6, cross_football: 7 };
    const log = (u) => ({ id: `s-${u.id}`, date: u.date, type: u.type, plannedId: u.id, intensity: u.intensity, rpe: RPE[u.type] || 3, durationSec: 60 * (u.targetDurationMin || (u.targetDistanceKm || 0) * 6 || 20), distanceKm: RUN.has(u.type) ? u.targetDistanceKm : null });
    const heard = {};
    for (const k of weeks) for (let i = 0; i < 7; i++) {
      const today = addDays(k.from, i);
      const now = units.map((u) => (u.date < today ? { ...u, status: 'erledigt' } : u));
      const c = coachDecision({ plans: [{ ...plan, units: now }], sessions: units.filter((u) => u.date < today).map(log), today });
      if (c.primary) heard[c.primary.kind] = (heard[c.primary.kind] || 0) + 1;
      assert.ok(!c.primary || !['destack', 'rest'].includes(c.primary.kind), `${club} ${today}: ${c.primary && c.primary.kind}`);
      const hit = c.primary && c.primary.kind === 'football' && c.primary.fb.unit;
      assert.ok(!hit || hit.type === 'long', `${club} ${today}: football → ${hit && hit.type}`);
    }
    assert.equal(event.id, 'e');
  }
});

/* ---------------- Two sessions on one day when the plan is recalculated ---------------- */
test('CLUB-M: recalculating on a training day keeps the training when strength is done, and strength when the training is done', () => {
  const { units, key } = season();
  const k = key.find((x) => !x.deload);
  const strength = k.list.find((u) => u.withClub), day = strength.date;
  const fresh = season().units;   // the same plan with new ids
  const on = (list) => list.filter((u) => u.date === day).map((u) => `${u.type}${u.status === 'erledigt' ? ' done' : ''}`).sort();
  const with1 = (type) => units.map((u) => (u.date < day || (u.date === day && u.type === type) ? { ...u, status: 'erledigt' } : u));
  assert.deepEqual(on(mergeFromDate(with1('strength'), fresh, day)), ['cross_football', 'strength done']);
  assert.deepEqual(on(mergeFromDate(with1('cross_football'), fresh, day)), ['cross_football done', 'strength']);
  const both = units.map((u) => (u.date <= day ? { ...u, status: 'erledigt' } : u));
  assert.deepEqual(on(mergeFromDate(both, fresh, day)), ['cross_football done', 'strength done']);
  // Missed: the strength session is not planned a second time.
  const missed = units.map((u) => (u.date === day && u.type === 'strength' ? { ...u, status: 'verpasst' } : u));
  assert.equal(mergeFromDate(missed, fresh, day).filter((u) => u.date === day && u.type === 'strength').length, 1);
  // The same for one week.
  const week = (list) => list.filter((u) => u.week === k.week);
  assert.deepEqual(on(mergeRegeneratedWeek(week(with1('strength')), week(fresh))), ['cross_football', 'strength done']);
  assert.deepEqual(on(mergeRegeneratedWeek(week(with1('cross_football')), week(fresh))), ['cross_football done', 'strength']);
});

test('CLUB-M: a run done on a training day does not push the training out, and no run is added on top', () => {
  const { units, key } = season();
  const k = key.find((x) => !x.deload);
  const day = k.list.find((u) => u.withClub).date;
  const swapped = units.map((u) => (u === k.list.find((x) => x.besideClub) ? { ...u, date: day, status: 'erledigt' } : u));
  const list = mergeFromDate(swapped, season().units, day).filter((u) => u.date === day);
  assert.deepEqual(list.map((u) => u.type).sort(), ['cross_football', 'tempo']);
});

/* ---------------- The week before counts as it really is ---------------- */
test('CLUB-T: with training on Wednesday and Friday the tempo run no longer follows the long run of Sunday', () => {
  for (const days of [3, 4, 5, 6]) {
    const { units, key } = season({ club: CLUBS['Wed+Fri'], days });
    const runs = new Set(units.filter((u) => !u.fixed && ['long', 'tempo', 'interval'].includes(u.type)).map((u) => u.date));
    assert.ok(![...runs].some((d) => runs.has(addDays(d, 1))), `${days} days`);
    for (const k of key.filter((x) => !x.deload)) assert.equal(isoDow(k.list.find(isTempo).date), 2, `W${k.week}: on Tuesday, beside one training`);
  }
});

/* ---------------- Plans made before ---------------- */
test('CLUB-G: a plan of the version before is offered the new logic only when it gains from it', () => {
  const asBefore = (s) => ({ ...s.plan, gen: 5, units: s.units.map(({ withClub, besideClub, ...u }) => u) });
  const s = season();
  assert.deepEqual(planOutdated(asBefore(s), TODAY, s.event), ['club']);
  assert.equal(planOutdated({ ...s.plan, units: s.units }, TODAY, s.event), null, 'the current logic');
  const calm = season({ club: [] });
  assert.equal(planOutdated(asBefore(calm), TODAY, calm.event), null, 'no training');
  const light = season({ club: [fb(2, { intensity: 'leicht' })] });
  assert.equal(planOutdated(asBefore(light), TODAY, light.event), null, 'light training only');
  const only = season({ extra: SEASONS['every Sunday'], strengthDays: 0 });
  assert.equal(planOutdated(asBefore(only), TODAY, only.event), null, 'a match every Sunday and no strength: nothing to gain');
  assert.equal(planOutdated(asBefore(s), addDays(s.event.date, -10), s.event), null, 'the taper has begun');
});

test('CLUB-F: the plan names a missing tempo run only for the weeks that really have none', () => {
  const free = season();
  assert.equal(planShortfall({ ...free.plan, units: free.units }, free.event, { today: free.plan.startDate }), null);
  const s = season({ extra: SEASONS['every other Sunday'] });
  const note = planShortfall({ ...s.plan, units: s.units }, s.event, { today: s.plan.startDate });
  assert.equal(note.tempo.weeks, s.key.filter((k) => k.match && !k.deload).length);
  assert.equal(note.strength, null);
});
