/* Invariants of the generated race plans (since 4.2), checked over a fixed matrix of plans:
   distance × level × run days × training history, and twelve patterns of fixed commitments –
   weekly ones, and since 4.4 single appointments with a date.
   What the documentation promises about the plan must hold for the sessions the person sees,
   not only for the weekly targets behind them:
   - V  volume: the sum of a week's runs stays at its target, rises by at most the level's step
        over the last full week, a deload week is easier, the taper shrinks; the long run keeps
        its share of the actual week and goes above it only to draw level with the longest easy
        run, which is never longer (since 4.4); neither is the quality session;
   - P  placement: no quality session or long run on, or directly next to, a demanding fixed
        commitment (the long run only the day before, and only when no calm day is left); two
        demanding sessions the plan builds never fall on consecutive days;
   - R  race week: the day before is a short shakeout, two days before is free;
   - M  a standard marathon plan reaches the volume the race prediction asks for;
   - C  fixed commitments do not stall the plan (since 4.2.1): a run whose day a commitment takes moves
        to a free day – the person keeps their number of runs while a day is free –, and what finds none
        leaves its kilometres to the runs that remain: the plan gets as far as one built for that many
        run days. Where sessions moved, the shortest easy run sits where the day has to be gentlest
        (before a match, next to the long run, after a match, next to a demanding commitment);
   - S  strength (run plans): the chosen number in every week up to the taper – first on calm days, then, the person's choice
        coming first, on the day that disturbs least; never on a commitment or a demanding run, never
        the day before a match or race, never in the race week;
   - T  taper: the phase holds only weeks in which the volume falls, whatever the plan's length (since 4.4);
        strength and full quality sessions go on until then;
   - L  the long run takes place in every week that leaves a day for it, at the price of the quality
        session if need be (since 4.4);
   - F  the note on what does not fit names a week exactly when its commitments leave no room (since 4.4);
   - D  single appointments (since 4.4): each stands in the plan once, on its date, until the race – and a
         weekly commitment written out as single appointments gives the same plan;
   - W  one week built alone equals that week of the whole plan;
   - B  side races (B/C, since 4.2): one race session each, a B race with shakeout and a free day
        before, nothing demanding the day before or in the recovery days after, a C race instead of
        the week's quality session, no strength in the short taper; weeks around them keep W, and
        the other weeks keep V;
   - N  new commitments mid-week: nothing on top of what is done.
   Every violation is counted; the message lists the first ones. */
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import {
  planWindow, racePlanPhases, weekTemplateFor, generatePlanUnits, buildWeekUnits, volumeConfig, weekVolumes, PLAN_GEN,
  sideRacesOf, SIDE_RACE_MAX_KM, currentPhases, planShortfall,
} from '../js/plangen.js';
import { mkCommit } from '../js/commitments.js';
import { planPaces } from '../js/vdot.js';
import { volumeCaveat } from '../js/suggestions.js';
import { isHard, mergeFromDate } from '../js/planflow.js';
import { addDays, diffDays, isoDow } from '../js/ui.js';
import { setUnits, METRIC } from '../js/units.js';

after(() => setUnits(METRIC));

const TODAY = '2027-01-04';   // a Monday: new plans start on 2027-01-11
const RUN = new Set(['easy', 'long', 'tempo', 'interval', 'recovery', 'run']);
const DIST = { '5k': [5, 8], '10k': [10, 10], hm: [21.0975, 12], marathon: [42.195, 16] };   // km, weeks
const TARGET = {   // target times (s) per distance and level, for realistic paces
  '5k': { einsteiger: 1950, fortgeschritten: 1500, leistung: 1170 },
  '10k': { einsteiger: 4080, fortgeschritten: 3150, leistung: 2460 },
  hm: { einsteiger: 9000, fortgeschritten: 6900, leistung: 5460 },
  marathon: { einsteiger: 18000, fortgeschritten: 14400, leistung: 11400 },
};
const LEVELS = ['einsteiger', 'fortgeschritten', 'leistung'];
const DAYS = [3, 4, 5, 6];
const HISTORY = [{}, { weekKm: 10, longKm: 6 }, { weekKm: 25, longKm: 12 }, { weekKm: 60, longKm: 22 }];
const fb = (dow, intensity = 'normal') => mkCommit('cross_football', dow, { id: `c-fb-${dow}-${intensity}`, intensity });
const match = (dow) => mkCommit('match', dow, { id: `c-m-${dow}` });
/** A single appointment (since 4.4). */
const single = (type, date, extra = {}) => mkCommit(type, isoDow(date), { id: `c-1-${type}-${date}`, date, ...extra });
/** Single appointments for a plan: `pick(week)` names their weekdays, from the first day up to race day itself. */
const singles = (type, pick) => (start, raceDate) => {
  const out = [];
  for (let w = 1, ws = start; ws <= raceDate; w++, ws = addDays(ws, 7)) for (let i = 0; i < 7; i++) {
    const d = addDays(ws, i);
    if (d <= raceDate && pick(w).includes(isoDow(d))) out.push(single(type, d));
  }
  return out;
};
const MASKS = {
  none: [],
  'football Tue+Thu': [fb(2), fb(4)],
  'football Fri': [fb(5)],
  'match Fri': [match(5)],
  'football Mon+Wed': [fb(1), fb(3)],
  'football Wed+Fri': [fb(3), fb(5)],   // the long run moves to Sunday, right before the next week
  'match Sun': [match(7)],
  'football Sat': [fb(6)],
  'football Tue': [fb(2)],
  'light football Tue+Thu': [fb(2, 'leicht'), fb(4, 'leicht')],
  'football Mon+Wed, match Sun': [fb(1), fb(3), match(7)],
  // A season as a club plays it: Saturday or Sunday, some weekends off …
  'single matches Sat or Sun': singles('match', (w) => (w % 3 === 0 ? [] : [w % 2 ? 6 : 7])),
  // … beside club training, with a cup match in the middle of the week now and then …
  'football Tue+Thu, single matches Sun and Wed': (start, raceDate) => [fb(2), fb(4), ...singles('match', (w) => [...(w % 2 ? [7] : []), ...(w % 4 === 0 ? [3] : [])])(start, raceDate)],
  // … and on two days in a row across the end of a week.
  'single matches Sun and Mon': singles('match', (w) => (w % 2 ? [7] : [1])),
};
/** The commitments of a pattern for one plan. */
const commitmentsOf = (mask, start, raceDate) => (typeof mask === 'function' ? mask(start, raceDate) : mask);

/** A plan as createPlanForEvent builds it – without the store. */
function makePlan({ key, level, days, hist = {}, commitments = [], weeks = DIST[key][1], raceDow = 7 }) {
  const [km] = DIST[key];
  const start0 = planWindow(addDays(TODAY, 7 * weeks), TODAY).start;
  const raceDate = addDays(start0, (weeks - 1) * 7 + (raceDow - 1));
  const event = { id: 'e-1', name: 'Race', date: raceDate, distanceKm: km, sport: 'run' };
  const { start, weeks: w } = planWindow(raceDate, TODAY);
  const pp = planPaces({ distanceKm: km, targetSec: TARGET[key][level] });
  const plan = {
    id: 'p-1', eventId: 'e-1', startDate: start, endDate: raceDate, weeks: w, level, daysPerWeek: days,
    baseWeekKm: hist.weekKm ?? null, baseLongKm: hist.longKm ?? null, paces: pp ? pp.zones : null,
    phases: racePlanPhases(w, start, raceDate, true), weekTemplate: weekTemplateFor('run', days),
    raceDayJoinsTaper: true, commitments: commitmentsOf(commitments, start, raceDate), sport: 'run', gen: PLAN_GEN,
  };
  return { plan, event, units: generatePlanUnits(plan, event, {}) };
}

/** Run-walk sessions follow their own steps (RUN_WALK_STEPS); their distance includes the walking. */
const runWalk = (u) => !!(u.intervals && (u.intervals.segments || []).some((s) => s.walk));
const runKm = (list) => list.filter((u) => RUN.has(u.type) && !u.fixed && !runWalk(u)).reduce((a, u) => a + (Number(u.targetDistanceKm) || 0), 0);
const byWeek = (units, weeks) => Array.from({ length: weeks + 1 }, (_, w) => units.filter((u) => u.week === w));
const isKey = (u) => !u.fixed && u.type !== 'race' && u.type !== 'strength' && (u.type === 'long' || isHard(u));
const hardCommitDates = (units) => new Set(units.filter((u) => u.fixed && isHard(u)).map((u) => u.date));

function report(name, violations) {
  // PLAN_INVARIANTS_ALL=1 lists every violation (for working on the generator).
  if (process.env.PLAN_INVARIANTS_ALL) violations.forEach((v) => console.log(`[${name}] ${v}`));
  assert.equal(violations.length, 0, `${name}: ${violations.length} violation(s), e.g.\n  ${violations.slice(0, 12).join('\n  ')}`);
}

/* ---------------- V: volume ---------------- */
/** The volume rules of one plan, as violations. `under`: the plan has fixed commitments – a week may
    then stay under its target (a run found no day, the others are at their limits), never above it. */
function volumeViolations({ plan, event, units }, tag, under = false) {
  const bad = [];
    const cfg = volumeConfig(plan, event, plan.paces || {});
    const targets = weekVolumes(plan, cfg);
    const weeks = byWeek(units, plan.weeks);
    let lastFull = null; let maxBuild = 0;
    for (let w = 1; w <= plan.weeks; w++) {
      const list = weeks[w];
      const sum = runKm(list);
      const info = targets[w] || {};
      const raceWeek = list.some((u) => u.type === 'race');
      const walking = w <= cfg.runWalkWeeks + 1;
      // The floor: runs are not shorter than 3–4 km. A tiny week whose runs all sit there may end above its target.
      const atFloor = list.filter((u) => RUN.has(u.type) && !u.fixed).every((u) => (u.targetDistanceKm || 0) <= (u.type === 'long' ? 4.5 : 4));
      if (!raceWeek && !walking && info.km && sum > info.km * 1.05 + 1 && !(under && atFloor)) bad.push(`${tag} W${w}: ${sum} km of sessions, target ${info.km}`);
      // …and not far below it either (a plan that silently shrinks is as wrong as one that jumps).
      if (!under && !raceWeek && !walking && info.km >= 15 && sum < info.km * 0.8) bad.push(`${tag} W${w}: only ${sum} km of sessions, target ${info.km}`);
      if (!info.taper && !info.deload && !walking && lastFull && sum > lastFull * (1 + cfg.step) + 1.5) {
        bad.push(`${tag} W${w}: ${lastFull} → ${sum} km (+${Math.round((sum / lastFull - 1) * 100)} %, step ${Math.round(cfg.step * 100)} %)`);
      }
      if (info.deload && lastFull != null && sum > lastFull + 0.5) bad.push(`${tag} W${w}: deload ${sum} km after ${lastFull}`);
      if (info.taper && !raceWeek && maxBuild && sum > maxBuild + 0.5) bad.push(`${tag} W${w}: taper ${sum} km above the build peak ${maxBuild}`);
      if (!info.taper && !info.deload && !walking) { lastFull = sum; maxBuild = Math.max(maxBuild, sum); }
      const long = list.find((u) => u.type === 'long');
      // Above its share the long run goes only as far as it draws level with the longest easy run (since 4.4)…
      const easy = Math.max(0, ...list.filter((u) => (u.type === 'easy' || u.type === 'recovery') && !u.fixed && !runWalk(u)).map((u) => u.targetDistanceKm || 0));
      if (long && sum >= 15 && !raceWeek && long.targetDistanceKm > Math.max(cfg.longShare * sum + 1, easy + 0.5)) {
        bad.push(`${tag} W${w}: long run ${long.targetDistanceKm} of ${sum} km (share ${Math.round(cfg.longShare * 100)} %, longest easy run ${easy} km)`);
      }
      // …and no easy run is longer than the long run.
      if (long && sum >= 15 && !raceWeek && easy > long.targetDistanceKm + 0.5) {
        bad.push(`${tag} W${w}: easy run ${easy} km longer than the long run ${long.targetDistanceKm} km`);
      }
      const q = list.find((u) => (u.type === 'tempo' || u.type === 'interval') && !u.fixed);
      // Below 15 km every run of the week is 3–4 km long; the order of the runs means nothing there.
      if (q && long && sum >= 15 && !info.taper && !raceWeek && q.targetDistanceKm > long.targetDistanceKm + 0.5) {
        bad.push(`${tag} W${w}: quality ${q.targetDistanceKm} km longer than the long run ${long.targetDistanceKm} km`);
      }
    }
  return bad;
}

test('PLAN-V: the sessions of a week keep the volume rules', () => {
  const bad = [];
  for (const key of Object.keys(DIST)) for (const level of LEVELS) for (const days of DAYS) for (const hist of HISTORY) {
    bad.push(...volumeViolations(makePlan({ key, level, days, hist }), `${key}/${level}/${days}d/hist ${hist.weekKm || 0}`));
  }
  report('volume', bad);
});

test('PLAN-V: also with fixed commitments – no week above its target, no jump, deload and taper as promised', () => {
  const bad = [];
  for (const key of Object.keys(DIST)) for (const level of LEVELS) for (const days of DAYS) for (const hist of [{}, { weekKm: 10, longKm: 6 }, { weekKm: 60, longKm: 22 }]) for (const mask of Object.keys(MASKS)) {
    if (mask === 'none') continue;
    bad.push(...volumeViolations(makePlan({ key, level, days, hist, commitments: MASKS[mask] }), `${key}/${level}/${days}d/hist ${hist.weekKm || 0}/${mask}`, true));
  }
  report('volume with commitments', bad);
});

test('PLAN-V: plans of two and three weeks – levelling the runs keeps the week at its target', () => {
  const bad = [];
  for (const key of Object.keys(DIST)) for (const level of LEVELS) for (const days of DAYS) for (const weeks of [2, 3]) for (const raceDow of [1, 5, 6, 7]) for (const mask of ['none', 'football Tue+Thu']) {
    const made = makePlan({ key, level, days, hist: { weekKm: 25, longKm: 12 }, commitments: MASKS[mask], weeks, raceDow });
    const tag = `${key}/${level}/${days}d/${weeks} weeks/race on day ${raceDow}/${mask}`;
    const targets = weekVolumes(made.plan, volumeConfig(made.plan, made.event, made.plan.paces || {}));
    // Only weeks whose runs all lie before the last six days (those have their own lengths).
    for (let w = 1; w <= made.plan.weeks; w++) {
      const list = made.units.filter((u) => u.week === w && !u.fixed && RUN.has(u.type));
      if (!list.length || list.some(runWalk) || diffDays(addDays(made.plan.startDate, w * 7 - 1), made.event.date) <= 6) continue;
      const sum = runKm(list);
      if (Math.abs(sum - targets[w].km) > 0.75) bad.push(`${tag} W${w}: ${sum} km of sessions, target ${targets[w].km}`);
    }
  }
  report('short plans', bad);
});

test('PLAN-V: runs in the last six days hand nothing over to the long run before them', () => {
  // Race on Saturday: the extra runs of the week before already lie in those days and stay short. If the
  // long run took kilometres from them, the week would hold 16 km instead of its 14.
  const { units } = makePlan({ key: '5k', level: 'leistung', days: 6, hist: { weekKm: 25, longKm: 12 }, commitments: MASKS['football Tue+Thu'], weeks: 3, raceDow: 6 });
  assert.equal(runKm(units.filter((u) => u.week === 2)), 14);
});

test('PLAN-V: two extra runs of the same length hand over the kilometres of both', () => {
  // Football took the day of the continuous run, so the extra runs are the longest easy ones; both get shorter.
  const { plan, event, units } = makePlan({ key: '5k', level: 'einsteiger', days: 6, hist: { weekKm: 25, longKm: 12 }, commitments: MASKS['football Tue+Thu'], weeks: 2 });
  assert.equal(weekVolumes(plan, volumeConfig(plan, event, plan.paces))[1].km, 20);
  assert.equal(runKm(units.filter((u) => u.week === 1)), 20.5);
});

test('PLAN-V: no run takes longer than the time cap of the long run, also for slow runners', () => {
  const { plan, event } = makePlan({ key: 'hm', level: 'leistung', days: 3, hist: { weekKm: 60, longKm: 22 } });
  const slow = { ...plan, paces: planPaces({ distanceKm: 10, targetSec: 5100 }).zones };
  const cap = volumeConfig(slow, event, slow.paces).longTimeCapKm;
  const runs = generatePlanUnits(slow, event, {}).filter((u) => u.type === 'long' || u.type === 'easy').map((u) => u.targetDistanceKm || 0);
  assert.ok(cap < 20, `the cap matters here (${cap} km)`);
  assert.equal(Math.max(...runs), cap, 'both runs may get there, none beyond');
});

/* ---------------- P: placement next to fixed commitments ---------------- */
function placementViolations(units, plan, event, tag) {
  const bad = [];
  const hard = hardCommitDates(units);
  const raceDate = event.date;
  const keys = units.filter(isKey).sort((a, b) => a.date.localeCompare(b.date));
  for (const u of keys) {
    const dtr = diffDays(u.date, raceDate);
    if (dtr <= 6) continue;   // race week: own rules (R)
    if (hard.has(u.date)) { bad.push(`${tag}: ${u.type} on the day of a fixed commitment (${u.date})`); continue; }
    const before = hard.has(addDays(u.date, 1)); const afterHard = hard.has(addDays(u.date, -1));
    // The one exception (since 4.5): a short tempo run beside a single club training – see plangen-club.test.js.
    if (u.besideClub && u.type === 'tempo' && before !== afterHard) {
      if (units.some((x) => x.fixed && x.type === 'match' && Math.abs(diffDays(x.date, u.date)) === 1)) bad.push(`${tag}: tempo next to a match (${u.date})`);
    } else if (u.type !== 'long' && (before || afterHard)) bad.push(`${tag}: ${u.type} next to a fixed commitment (${u.date})`);
    if (u.type === 'long' && afterHard) bad.push(`${tag}: long run the day after a fixed commitment (${u.date})`);
    if (u.type === 'long' && before) {
      // Allowed only when the week holds no calm day for it.
      const ws = addDays(plan.startDate, (u.week - 1) * 7);
      const calm = Array.from({ length: 7 }, (_, i) => addDays(ws, i)).some((d) => d >= plan.startDate && !hard.has(d)
        && !hard.has(addDays(d, -1)) && !hard.has(addDays(d, 1)) && diffDays(d, raceDate) > 2
        // Right next to a demanding session of the week before or after is not calm either.
        && !keys.some((k) => k.week !== u.week && Math.abs(diffDays(k.date, d)) === 1));
      if (calm) bad.push(`${tag}: long run the day before a fixed commitment although a calm day was free (${u.date})`);
    }
  }
  // Two demanding sessions of the plan on consecutive days (also across a week boundary).
  const demanding = units.filter((u) => !u.fixed && u.type !== 'race' && u.type !== 'strength' && isHard(u));
  const hardAll = units.filter((u) => isHard(u) && u.type !== 'race' && u.type !== 'strength');
  for (const u of demanding) {
    if (diffDays(u.date, raceDate) <= 6) continue;
    // (A long run the day before a commitment: judged above – allowed when the week holds no calm day.)
    const n = hardAll.find((x) => x !== u && x.date === addDays(u.date, 1) && !(x.fixed && (u.type === 'long' || u.besideClub)));
    if (n && !(n.fixed && n.downgradedFrom)) bad.push(`${tag}: ${u.type} (${u.date}) and ${n.fixed ? 'fixed ' : ''}${n.type} the next day`);
  }
  return bad;
}

test('PLAN-P: quality sessions and long runs keep their distance to fixed commitments and to each other', () => {
  const bad = [];
  for (const key of Object.keys(DIST)) for (const level of LEVELS) for (const days of DAYS) for (const [mask, commitments] of Object.entries(MASKS)) {
    const { plan, event, units } = makePlan({ key, level, days, commitments });
    bad.push(...placementViolations(units, plan, event, `${key}/${level}/${days}d/${mask}`));
  }
  report('placement', bad);
});

test('PLAN-P: also when the person\'s week starts on Sunday, and for a race on Saturday', () => {
  setUnits({ ...METRIC, weekStart: 0 });
  const bad = [];
  try {
    for (const key of ['10k', 'hm']) for (const days of DAYS) for (const [mask, commitments] of Object.entries(MASKS)) {
      for (const raceDow of [6, 7]) {
        const { plan, event, units } = makePlan({ key, level: 'fortgeschritten', days, commitments, raceDow });
        bad.push(...placementViolations(units, plan, event, `${key}/${days}d/${mask}/race dow ${raceDow}/week from Sunday`));
      }
    }
  } finally { setUnits(METRIC); }
  report('placement (Sunday weeks)', bad);
});

test('PLAN-P: another plan\'s fixed commitments count as the person\'s own', () => {
  // Plan A (10 km) carries football Tue+Thu; plan B (half marathon) knows it only through coveredFixed.
  const a = makePlan({ key: '10k', level: 'fortgeschritten', days: 4, commitments: MASKS['football Tue+Thu'] });
  const covered = new Set(a.units.filter((u) => u.fixed).map((u) => `${u.type}|${u.date}`));
  const b = makePlan({ key: 'hm', level: 'fortgeschritten', days: 4 });
  const units = generatePlanUnits(b.plan, b.event, {}, { coveredFixed: covered });
  const both = [...units, ...a.units.filter((u) => u.fixed && u.date <= b.event.date)];
  report('placement across plans', placementViolations(both, b.plan, b.event, 'hm with the 10 km plan\'s football'));
});

/* ---------------- R: race week ---------------- */
test('PLAN-R: the day before every race is a short shakeout, two days before is free', () => {
  const bad = [];
  for (const key of Object.keys(DIST)) for (const level of LEVELS) for (const days of DAYS) for (const raceDow of [1, 2, 3, 4, 5, 6, 7]) {
    const { event, units } = makePlan({ key, level, days, raceDow });
    const tag = `${key}/${level}/${days}d/race dow ${raceDow}`;
    const d1 = units.filter((u) => u.date === addDays(event.date, -1));
    const d2 = units.filter((u) => u.date === addDays(event.date, -2) && !u.fixed);
    if (!d1.some((u) => u.type === 'recovery' && (u.targetDistanceKm || 0) <= 4)) bad.push(`${tag}: no shakeout the day before (${d1.map((u) => u.type).join(', ') || 'nothing'})`);
    if (d1.some((u) => u.type !== 'recovery')) bad.push(`${tag}: more than a shakeout the day before (${d1.map((u) => u.type).join(', ')})`);
    if (d2.length) bad.push(`${tag}: ${d2.map((u) => u.type).join(', ')} two days before`);
  }
  report('race week', bad);
});

/* ---------------- M: marathon volume ---------------- */
test('PLAN-M: a standard marathon plan reaches the volume behind the race prediction', () => {
  // The thresholds come from the prediction itself (suggestions.js volumeCaveat), not typed here.
  let longNeeded = 0; while (volumeCaveat(42.195, { weekKm: 999, longestKm: longNeeded })) longNeeded += 0.5;
  let weekNeeded = 0; while (volumeCaveat(42.195, { weekKm: weekNeeded, longestKm: 999 })) weekNeeded += 0.5;
  const bad = [];
  for (const level of ['fortgeschritten', 'leistung']) for (const days of [4, 5, 6]) {
    const { plan, units } = makePlan({ key: 'marathon', level, days });
    const weeks = byWeek(units, plan.weeks).map(runKm);
    const longest = Math.max(...units.filter((u) => u.type === 'long').map((u) => u.targetDistanceKm || 0));
    let best4 = 0;
    for (let w = 4; w <= plan.weeks; w++) best4 = Math.max(best4, (weeks[w] + weeks[w - 1] + weeks[w - 2] + weeks[w - 3]) / 4);
    if (longest < longNeeded) bad.push(`marathon/${level}/${days}d: longest run ${longest} km, the prediction asks for ${longNeeded}`);
    if (best4 < weekNeeded) bad.push(`marathon/${level}/${days}d: best four weeks ${best4.toFixed(1)} km/week, the prediction asks for ${weekNeeded}`);
  }
  report('marathon', bad);
});

/* ---------------- C: fixed commitments do not stall the plan ---------------- */
test('PLAN-C: when a commitment takes the day of a run, the runs that remain carry the week', () => {
  // Long plans from a small start: the weeks have room to grow, so a plan that stops growing shows.
  const LONG = { hm: 24, marathon: 30 };
  const hist = { weekKm: 10, longKm: 6 };
  const full = (plan, event) => { const t = weekVolumes(plan, volumeConfig(plan, event, plan.paces || {})); return (w) => t[w] && !t[w].deload && !t[w].taper; };
  const bad = [];
  for (const key of Object.keys(LONG)) for (const level of LEVELS) for (const days of DAYS) for (const mask of Object.keys(MASKS)) {
    if (mask === 'none') continue;
    const { plan, event, units } = makePlan({ key, level, days, hist, commitments: MASKS[mask], weeks: LONG[key] });
    const isFull = full(plan, event);
    const weeks = byWeek(units, plan.weeks);
    const hard = hardCommitDates(units);
    const matches = new Set(units.filter((u) => u.fixed && u.type === 'match').map((u) => u.date));
    const fixedDays = new Set(units.filter((u) => u.fixed).map((u) => u.date));
    const runsOf = (list) => list.filter((u) => RUN.has(u.type) && !u.fixed && !runWalk(u)).length;
    let peak = 0; let fewest = 9;
    for (let w = 2; w <= plan.weeks; w++) {
      if (!isFull(w) || weeks[w].some((u) => u.type === 'race')) continue;
      peak = Math.max(peak, runKm(weeks[w]));
      fewest = Math.min(fewest, runsOf(weeks[w]));
      // Where sessions moved, the shortest easy run sits where the day has to be gentlest.
      if (weeks[w].some((u) => u.relocatedFrom)) {
        const long = weeks[w].find((u) => u.type === 'long' && !u.fixed);
        const gentle = (d) => (matches.has(addDays(d, 1)) ? 4 : 0) + (long && Math.abs(diffDays(d, long.date)) === 1 ? 2 : 0)
          + (matches.has(addDays(d, -1)) ? 0.5 : 0) + (hard.has(addDays(d, 1)) || hard.has(addDays(d, -1)) ? 1 : 0);
        const easy = weeks[w].filter((u) => !u.fixed && (u.type === 'easy' || u.type === 'recovery') && !isHard(u) && u.targetDistanceKm > 0 && diffDays(u.date, event.date) > 6);
        for (const x of easy) for (const y of easy) {
          if (gentle(x.date) > gentle(y.date) && x.targetDistanceKm > y.targetDistanceKm) bad.push(`${key}/${level}/${days}d/${mask} W${w}: ${x.targetDistanceKm} km on ${x.date}, the gentler day, ${y.targetDistanceKm} km on ${y.date}`);
        }
      }
      // The person keeps their number of runs while the week has a day for each (a walk counts: small weeks walk).
      const free = Array.from({ length: 7 }, (_, i) => addDays(addDays(plan.startDate, (w - 1) * 7), i)).filter((d) => !fixedDays.has(d)).length;
      const moving = weeks[w].filter((u) => !u.fixed && (RUN.has(u.type) || u.type === 'walk')).length;
      if (moving < Math.min(days, free)) bad.push(`${key}/${level}/${days}d/${mask} W${w}: ${moving} runs, ${days} chosen and ${free} days free`);
    }
    // The same plan for a person who runs on that many days and has no commitments.
    const ref = makePlan({ key, level, days: Math.max(3, Math.min(days, fewest)), hist, weeks: LONG[key] });
    const refFull = full(ref.plan, ref.event);
    const refPeak = Math.max(...byWeek(ref.units, ref.plan.weeks).map((list, w) => (w >= 2 && refFull(w) ? runKm(list) : 0)));
    if (peak < refPeak * 0.8) bad.push(`${key}/${level}/${days}d/${mask}: peaks at ${peak} km a week in ${fewest} runs – a plan for that many run days reaches ${refPeak}`);
  }
  report('commitments', bad);
});

/* ---------------- L: the long run, F: what does not fit ---------------- */
/** One full build week for every combination of weekdays with fixed commitments (football, light football, and
    a match on the last of them) and every number of run days. */
function everyWeekday(check) {
  const base = makePlan({ key: 'hm', level: 'fortgeschritten', days: 4, hist: { weekKm: 30, longKm: 14 }, weeks: 16 });
  const week = 10;
  const targets = weekVolumes(base.plan, volumeConfig(base.plan, base.event, base.plan.paces || {}));
  assert.ok(!targets[week].deload && !targets[week].taper, 'a full week');
  const ws = addDays(base.plan.startDate, (week - 1) * 7);
  for (let bits = 0; bits < 128; bits++) for (const kind of ['football', 'light football', 'football and a match']) {
    const dows = [1, 2, 3, 4, 5, 6, 7].filter((d) => bits & (1 << (d - 1)));
    if (!dows.length && kind !== 'football') continue;
    const commitments = dows.map((d, i) => (kind === 'football and a match' && i === dows.length - 1 ? match(d) : fb(d, kind === 'light football' ? 'leicht' : 'normal')));
    for (const days of DAYS) {
      const plan = { ...base.plan, daysPerWeek: days, weekTemplate: weekTemplateFor('run', days), commitments, strengthDays: 2 };
      const list = buildWeekUnits(plan, base.event, {}, week);
      check({ plan, event: base.event, ws, list, before: () => buildWeekUnits(plan, base.event, {}, week - 1), days, dows, tag: `${days}d/${kind} on ${dows.join('+') || 'no day'}` });
    }
  }
}

test('PLAN-L: the week has a long run whenever a free day does not directly follow a demanding commitment', () => {
  const bad = [];
  everyWeekday(({ plan, event, ws, list, days, tag }) => {
    const fixed = new Set(list.filter((u) => u.fixed).map((u) => u.date));
    const hard = hardCommitDates(list);
    // The same commitments the week before and after: their neighbouring days count as well.
    if (hard.has(addDays(ws, 6))) hard.add(addDays(ws, -1));
    if (hard.has(ws)) hard.add(addDays(ws, 7));
    const open = Array.from({ length: 7 }, (_, i) => addDays(ws, i)).filter((d) => !fixed.has(d) && !hard.has(addDays(d, -1)));
    const long = list.filter((u) => u.type === 'long');
    if (open.length && long.length !== 1) bad.push(`${tag}: ${long.length} long runs, ${open.join(', ')} free for one`);
    // Every chosen run takes place while a day is free for it – the long run alone may find none.
    const runs = list.filter((u) => (RUN.has(u.type) || u.type === 'walk') && !u.fixed).length;
    const due = Math.min(days, 7 - fixed.size) - (long.length ? 0 : 1);
    if (runs < due) bad.push(`${tag}: ${runs} runs, ${days} chosen and ${7 - fixed.size} days free`);
    const twice = list.filter((u) => RUN.has(u.type) && !u.fixed).map((u) => u.date).filter((d, i, all) => all.indexOf(d) !== i);
    if (twice.length) bad.push(`${tag}: two runs on ${twice.join(', ')}`);
    // Making room for the long run costs none of the other rules.
    for (const u of list.filter((x) => isKey(x))) {
      if (fixed.has(u.date) || (hard.has(addDays(u.date, -1)) && !u.besideClub)) bad.push(`${tag}: ${u.type} on or right after a commitment (${u.date})`);
      if (u.type !== 'long' && !u.besideClub && hard.has(addDays(u.date, 1))) bad.push(`${tag}: ${u.type} the day before a demanding commitment (${u.date})`);
    }
    bad.push(...strengthViolations(list, event, tag, plan));
  });
  report('long run', bad);
});

test('PLAN-F: what the plan cannot fit is named with its reason – all of it, and nothing else', () => {
  const bad = [];
  everyWeekday(({ plan, event, ws, list, before, days, dows, tag }) => {
    const s = planShortfall({ ...plan, units: [...before(), ...list] }, event, { today: ws }) || {};
    const runs = list.filter((u) => (RUN.has(u.type) || u.type === 'walk') && !u.fixed).length;
    const strength = list.filter((u) => u.type === 'strength').length;
    const long = list.some((u) => u.type === 'long');
    const free = 7 - dows.length;
    const want = (name, on, got) => { if (!!s[name] !== on) bad.push(`${tag}: ${name} ${on ? 'missing in' : 'claimed by'} the note (${got}, ${free} days free)`); };
    want('runs', runs < Math.min(days, 7) && !(runs === days - 1 && !long && free >= days), `${runs} of ${days} runs`);
    want('long', !long && free > 0, long ? 'a long run is planned' : 'no long run');
    want('tempo', !list.some((u) => u.type === 'tempo' || u.type === 'interval'), 'the quality session of a build week');
    want('strength', strength < 2, `${strength} of 2`);
    if (s.runs && (s.runs.min !== runs || s.runs.max !== runs || s.runs.chosen !== days)) bad.push(`${tag}: runs ${JSON.stringify(s.runs)}, planned ${runs}`);
    if (s.strength && (s.strength.min !== strength || s.strength.chosen !== 2)) bad.push(`${tag}: strength ${JSON.stringify(s.strength)}, planned ${strength}`);
  });
  // Plans without commitments never claim anything – deload, taper and race week are lighter by design.
  for (const key of Object.keys(DIST)) for (const level of LEVELS) for (const days of DAYS) for (const hist of HISTORY) {
    const { plan, event } = makePlan({ key, level, days, hist });
    const p = { ...plan, strengthDays: 2 };
    const units = generatePlanUnits(p, event, {});
    const s = planShortfall({ ...p, units }, event, { today: plan.startDate });
    if (s) bad.push(`${key}/${level}/${days}d/hist ${hist.weekKm || 0} without commitments: ${JSON.stringify(s)}`);
    // A week too small for a quality session says so (until 4.3 it blamed a fixed commitment nobody had entered).
    const blamed = units.find((u) => u.downgradedFrom && !/^Der Umfang dieser Woche ist zu klein/.test(u.description));
    if (blamed) bad.push(`${key}/${level}/${days}d/hist ${hist.weekKm || 0} without commitments, ${blamed.date}: ${blamed.description.slice(0, 60)}`);
  }
  report('what does not fit', bad);
});

/* ---------------- N: new commitments in the middle of a week ---------------- */
test('PLAN-N: changing the commitments mid-week never adds a second long run, quality or strength session to what is done', () => {
  const bad = [];
  const CLUB = [[], [fb(2), fb(4)], [fb(1), fb(3)], [fb(1), fb(3), fb(5)], [fb(3), fb(5)], [fb(2), fb(4), match(7)], [fb(1), fb(3), match(6)]];
  const w = 10;
  for (const days of [3, 4, 5]) {
    const plans = CLUB.map((commitments) => {
      const { plan, event } = makePlan({ key: 'hm', level: 'fortgeschritten', days, hist: { weekKm: 30, longKm: 14 }, weeks: 16, commitments });
      return { start: plan.startDate, units: generatePlanUnits({ ...plan, strengthDays: 2 }, event, {}).filter((u) => u.week === w) };
    });
    plans.forEach((from, a) => plans.forEach((to, b) => {
      for (let i = 1; i < 7; i++) {
        const today = addDays(from.start, (w - 1) * 7 + i);
        const week = mergeFromDate(from.units.map((u) => (u.date < today ? { ...u, status: 'erledigt' } : u)), to.units, today).filter((u) => !u.fixed);
        const done = week.filter((u) => u.status === 'erledigt'), due = to.units.filter((u) => !u.fixed);
        const n = (list, types) => list.filter((u) => types.includes(u.type)).length;
        const tag = `${days}d, commitments ${a} → ${b} on day ${i + 1}`;
        for (const types of [['long'], ['tempo', 'interval'], ['strength']]) if (n(week, types) > Math.max(n(due, types), n(done, types))) bad.push(`${tag}: ${n(week, types)}× ${types[0]}`);
        if (n(week, [...RUN]) > Math.max(days, n(done, [...RUN]))) bad.push(`${tag}: ${n(week, [...RUN])} runs, ${days} chosen`);
      }
    }));
  }
  report('new commitments mid-week', bad);
});

/* ---------------- S: strength that follows the plan phase ---------------- */
/** Days of demanding club training without a match: strength shares them (since 4.5), unless the plan says otherwise. */
function clubDaysOf(units, plan) {
  if (plan.strengthOnClubDays === false) return new Set();
  const matches = new Set(units.filter((u) => u.fixed && u.type === 'match').map((u) => u.date));
  return new Set(units.filter((u) => u.fixed && u.type === 'cross_football' && isHard(u) && !matches.has(u.date)).map((u) => u.date));
}
/** Where strength may never sit, whatever the week looks like. */
function strengthViolations(units, event, tag, plan) {
  const bad = [];
  const club = clubDaysOf(units, plan);
  const fixedDays = new Set(units.filter((u) => u.fixed && !club.has(u.date)).map((u) => u.date));
  const hardRuns = new Set(units.filter((u) => !u.fixed && u.type !== 'strength' && u.type !== 'race' && isHard(u)).map((u) => u.date));
  const noEve = new Set(units.filter((u) => u.type === 'race' || (u.fixed && u.type === 'match')).map((u) => u.date));
  const str = units.filter((u) => u.type === 'strength' && !u.fixed);
  for (const u of str) {
    if (fixedDays.has(u.date)) bad.push(`${tag}: strength on the day of a fixed commitment (${u.date})`);
    if (hardRuns.has(u.date)) bad.push(`${tag}: strength on the day of a long run or quality session (${u.date})`);
    if (noEve.has(addDays(u.date, 1))) bad.push(`${tag}: strength the day before a match or race (${u.date})`);
    if (diffDays(u.date, event.date) <= 6) bad.push(`${tag}: strength in the race week (${u.date})`);
    if (str.some((x) => x !== u && Math.abs(diffDays(x.date, u.date)) === 1)) bad.push(`${tag}: strength on two days in a row (${u.date})`);
  }
  return bad;
}

test('PLAN-S: strength in run plans – the chosen number in every week up to the taper, on calm days first', () => {
  const bad = [];
  const S_MASKS = ['none', 'football Tue+Thu', 'football Fri', 'football Mon+Wed', 'match Sun', 'football Mon+Wed, match Sun'];
  for (const key of ['10k', 'hm', 'marathon']) for (const days of DAYS) for (const mask of S_MASKS) for (const strengthDays of [1, 2]) for (const strengthOnClubDays of mask.includes('football') ? [true, false] : [true]) {
    const { plan: base, event, units } = makePlan({ key, level: 'fortgeschritten', days, commitments: MASKS[mask] });
    const plan = { ...base, strengthDays, strengthOnClubDays };
    const withS = generatePlanUnits(plan, event, {});
    const tag = `${key}/${days}d/${mask}/strength ${strengthDays}${strengthOnClubDays ? '' : ' on other days'}`;
    bad.push(...placementViolations(withS, plan, event, tag));   // the runs keep their rules
    bad.push(...strengthViolations(withS, event, tag, plan));
    const club = clubDaysOf(withS, plan);
    const fixedDays = new Set(withS.filter((u) => u.fixed && !club.has(u.date)).map((u) => u.date));
    const matchEves = new Set(withS.filter((u) => u.fixed && u.type === 'match').map((u) => addDays(u.date, -1)));
    for (let w = 1; w <= plan.weeks; w++) {
      const list = withS.filter((u) => u.week === w || (u.fixed && u.week === w));
      const str = list.filter((u) => u.type === 'strength');
      const phase = plan.phases.find((p) => w >= p.startWeek && w <= p.endWeek).key;
      const target = weekVolumes(plan, volumeConfig(plan, event, plan.paces || {}))[w] || {};
      const max = target.taper || phase === 'taper' ? 0 : strengthDays;   // every week up to the taper
      if (str.length > max) bad.push(`${tag} W${w} (${phase}): ${str.length} strength sessions, at most ${max}`);
      // The chosen number is planned wherever the week has the days for it: not a commitment (club training
      // apart), not a demanding run, not the day before a match, and two strength days are never neighbours.
      const hardRuns = new Set(list.filter((u) => !u.fixed && u.type !== 'strength' && isHard(u)).map((u) => u.date));
      const ws = addDays(plan.startDate, (w - 1) * 7);
      const open = Array.from({ length: 7 }, (_, i) => addDays(ws, i)).filter((d) => d >= plan.startDate && diffDays(d, event.date) > 6
        && !fixedDays.has(d) && !hardRuns.has(d) && !matchEves.has(d));
      let room = 0; let last = null;
      for (const d of open) { if (!last || diffDays(last, d) > 1) { room++; last = d; } }
      if (str.length < Math.min(max, room)) bad.push(`${tag} W${w} (${phase}): ${str.length} strength sessions, ${max} chosen and room for ${room}`);
      // A base week without commitments and with four or more run days has calm days: strength stays
      // off the neighbours of the demanding runs, and the week stays at three demanding sessions.
      // (From the build phase on the week holds a quality session and the long run: the second strength
      // session is the person's choice, and the week check says that it is the fourth demanding one.)
      if (mask === 'none' && days >= 4 && phase === 'base' && !target.deload && !target.taper) {
        const hardAll = new Set(list.filter((u) => u.type !== 'strength' && isHard(u)).map((u) => u.date));
        for (const s2 of str) if (hardAll.has(addDays(s2.date, 1)) || hardAll.has(addDays(s2.date, -1))) bad.push(`${tag} W${w}: strength next to a demanding session although the week has calm days (${s2.date})`);
        const hardWithout = units.filter((u) => u.week === w && isHard(u)).length;
        if (str.length && list.filter(isHard).length > Math.max(3, hardWithout)) bad.push(`${tag} W${w}: strength makes ${list.filter(isHard).length} demanding sessions`);
      }
      // The run sessions do not change.
      const runs = (l) => l.filter((u) => u.type !== 'strength').map((u) => `${u.date}|${u.type}|${u.targetDistanceKm}`).sort().join();
      if (runs(list.filter((u) => u.week === w)) !== runs(units.filter((u) => u.week === w))) bad.push(`${tag} W${w}: the runs changed`);
    }
  }
  report('strength', bad);
});

/* ---------------- T: the taper phase ---------------- */
test('PLAN-T: the taper phase holds only weeks in which the volume falls; before it strength and full sessions go on', () => {
  const bad = [];
  for (const key of ['10k', 'hm', 'marathon']) for (const weeks of [4, 5, 6, 8, 12, 16, 20, 24, 29, 30, 31, 36, 40, 44, 48, 52, 60]) for (const raceDow of [1, 6, 7]) {
    const made = makePlan({ key, level: 'fortgeschritten', days: 4, hist: { weekKm: 25, longKm: 12 }, weeks, raceDow });
    const plan = { ...made.plan, strengthDays: 2 };
    const units = generatePlanUnits(plan, made.event, {});
    const targets = weekVolumes(plan, volumeConfig(plan, made.event, plan.paces || {}));
    const taper = plan.phases.at(-1);
    // Recalculating leaves the phases of a new plan alone (race day alone in the last week included).
    if (currentPhases(plan) !== plan.phases) bad.push(`${key}/${plan.weeks} weeks/race dow ${raceDow}: a new plan's phases would be shortened again`);
    for (let w = 1; w <= plan.weeks; w++) {
      const tag = `${key}/${plan.weeks} weeks/race dow ${raceDow} W${w}`;
      if (w >= taper.startWeek && !targets[w].taper) bad.push(`${tag}: taper phase at ${targets[w].km} km, the volume does not fall yet`);
      const str = units.filter((u) => u.week === w && u.type === 'strength').length;
      if (!targets[w].taper && str !== 2) bad.push(`${tag}: ${str} strength sessions before the taper, 2 chosen`);
      if (targets[w].taper && str) bad.push(`${tag}: strength in the taper`);
    }
  }
  report('taper phase', bad);
});

/* ---------------- D: single appointments ---------------- */
test('PLAN-D: a single appointment stands in the plan once, on its date with its time, and only before race day', () => {
  const bad = [];
  for (const key of ['10k', 'hm']) for (const days of DAYS) for (const raceDow of [3, 6, 7]) {
    const { plan, event } = makePlan({ key, level: 'fortgeschritten', days, raceDow });
    const list = [
      single('match', addDays(plan.startDate, 13), { time: '14:00', durationMin: 100 }),
      single('cross_football', addDays(plan.startDate, 16), { time: '18:30', intensity: 'leicht' }),
      single('match', addDays(event.date, -9)), single('match', event.date), single('match', addDays(event.date, 3)),
    ];
    const units = generatePlanUnits({ ...plan, commitments: list }, event, {});
    const got = units.filter((u) => u.fixed).map((u) => [u.commitmentId, u.type, u.date, u.time, u.targetDurationMin, u.intensity].join('|'));
    const want = list.slice(0, 3).map((c) => [c.id, c.type, c.date, c.time, c.durationMin, c.intensity].join('|'));
    if (got.join() !== want.join()) bad.push(`${key}/${days}d/race dow ${raceDow}: ${got.join(' ')} instead of ${want.join(' ')}`);
  }
  report('single appointments', bad);
});

test('PLAN-D: a weekly commitment written out as single appointments gives the same plan', () => {
  const bad = [];
  const shape = (u) => `${u.date}|${u.type}|${u.targetDistanceKm ?? ''}|${u.targetDurationMin ?? ''}|${u.relocatedFrom || ''}|${u.title}`;
  for (const [mask, weekly] of Object.entries(MASKS)) {
    if (typeof weekly === 'function' || !weekly.length) continue;
    for (const key of ['10k', 'marathon']) for (const days of DAYS) {
      const { plan, event } = makePlan({ key, level: 'fortgeschritten', days, commitments: weekly });
      // From the week before the plan: a match on the eve of its first day keeps that day easy as well.
      const out = weekly.flatMap((c) => singles(c.type, () => [c.dow])(addDays(plan.startDate, -7), event.date).map((x) => ({ ...x, intensity: c.intensity })));
      const [a, b] = [weekly, out].map((commitments) => generatePlanUnits({ ...plan, commitments, strengthDays: 1 }, event, {}).map(shape).join('\n'));
      if (a !== b) bad.push(`${key}/${days}d/${mask}`);
    }
  }
  report('weekly as single', bad);
});

/* ---------------- W: one week alone equals the whole plan ---------------- */
test('PLAN-W: a week built alone equals that week of the whole plan', () => {
  const bad = [];
  const shape = (u) => `${u.date}|${u.type}|${u.targetDistanceKm ?? ''}|${u.targetDurationMin ?? ''}|${u.relocatedFrom || ''}`;
  for (const [mask, commitments] of Object.entries(MASKS)) for (const days of DAYS) for (const strengthDays of [0, 2]) {
    const made = makePlan({ key: 'hm', level: 'fortgeschritten', days, commitments });
    const plan = { ...made.plan, strengthDays };
    const units = strengthDays ? generatePlanUnits(plan, made.event, {}) : made.units;
    for (let w = 1; w <= plan.weeks; w++) {
      const alone = buildWeekUnits(plan, made.event, {}, w).map(shape).sort().join('\n');
      const inPlan = units.filter((u) => u.week === w).map(shape).sort().join('\n');
      if (alone !== inPlan) bad.push(`hm/${days}d/${mask}/strength ${strengthDays} W${w}`);
    }
  }
  report('single week', bad);
});

/* ---------------- B: side races of the season ---------------- */
/** Weeks that a side race's window reaches (lighter by design, never a reference). */
function touchedWeeks(plan, sides) {
  const out = new Set();
  for (const r of sides) {
    for (let d = addDays(r.date, -Math.max(1, r.taper)); d <= addDays(r.date, r.recovery); d = addDays(d, 1)) {
      out.add(Math.floor(diffDays(plan.startDate, d) / 7) + 1);
    }
  }
  return out;
}

function sideViolations(plan, event, units, tag, baseUnits) {
  const bad = [];
  const targets = weekVolumes(plan, volumeConfig(plan, event, plan.paces || {}));
  const sides = sideRacesOf(plan, targets);
  for (const raw of plan.sideRaces) {
    const r = sides.find((s) => s.eventId === raw.eventId);
    const races = units.filter((u) => u.type === 'race' && u.eventId === raw.eventId);
    if (!r) { if (races.length) bad.push(`${tag}: ${raw.priority} ${raw.distanceKm} km on ${raw.date} built in although outside the rules`); continue; }
    if (races.length !== 1 || races[0].date !== r.date || races[0].sideRace !== r.priority) bad.push(`${tag}: ${races.length} race sessions for the side race`);
    for (const u of units) {
      if (u.fixed || u.type === 'race') continue;
      const n = diffDays(u.date, r.date);   // days before the race (negative: after)
      if (n <= 1 && n >= -r.recovery && isHard(u)) bad.push(`${tag}: ${u.type} on ${u.date}, ${n > 0 ? 'the day before' : `${-n} day(s) after`} the ${r.priority} race`);
      if (r.priority === 'B' && n === 1 && !(u.type === 'recovery' && (u.targetDistanceKm || 0) <= 4)) bad.push(`${tag}: ${u.type} the day before the B race`);
      if (r.priority === 'B' && n === 2) bad.push(`${tag}: ${u.type} two days before the B race`);
      if (u.type === 'strength' && n >= -r.recovery && n <= (r.priority === 'B' ? r.taper + 1 : 2)) bad.push(`${tag}: strength ${n} day(s) before the ${r.priority} race`);
      if (r.priority === 'C' && (u.type === 'tempo' || u.type === 'interval') && u.week === Math.floor(diffDays(plan.startDate, r.date) / 7) + 1) bad.push(`${tag}: quality session in the C race's week`);
    }
  }
  if (units.filter((u) => u.type === 'race' && u.date === event.date).length !== 1) bad.push(`${tag}: the main race is missing`);
  // The weeks around the side races, built alone, equal the whole plan.
  const shape = (u) => `${u.date}|${u.type}|${u.targetDistanceKm ?? ''}|${u.targetDurationMin ?? ''}|${u.relocatedFrom || ''}|${u.eventId}`;
  for (const w of touchedWeeks(plan, sides)) {
    if (w < 1 || w > plan.weeks) continue;
    const alone = buildWeekUnits(plan, event, {}, w).map(shape).sort().join('\n');
    const inPlan = units.filter((u) => u.week === w).map(shape).sort().join('\n');
    if (alone !== inPlan) bad.push(`${tag}: week ${w} built alone differs`);
  }
  // Outside the side races' weeks the plan is the plan without them: a side race leaves no lasting
  // dent in the build (its weeks are skipped as a reference, the build goes on meanwhile).
  const touched = touchedWeeks(plan, sides);
  const cfg = volumeConfig(plan, event, plan.paces || {});
  const weeks = byWeek(units, plan.weeks);
  const baseWeeks = byWeek(baseUnits, plan.weeks);
  let lastFull = null, gap = 0;
  for (let w = 1; w <= plan.weeks; w++) {
    const info = targets[w] || {};
    if (info.deload || info.taper) continue;
    if (touched.has(w)) { gap++; continue; }
    const sum = runKm(weeks[w]), base = runKm(baseWeeks[w]);
    if (sum < base - 1) bad.push(`${tag} W${w}: ${sum} km, without the side race ${base} km`);
    if (w > cfg.runWalkWeeks + 1 && lastFull && sum > lastFull * (1 + cfg.step) ** (1 + gap) + 1.5) {
      bad.push(`${tag} W${w}: ${lastFull} → ${sum} km over ${1 + gap} week(s), step ${Math.round(cfg.step * 100)} %`);
    }
    if (w > cfg.runWalkWeeks) { lastFull = sum; gap = 0; }
  }
  return bad;
}

test('PLAN-B: side races are built in with a short taper and recovery, the plan around them keeps its rules', () => {
  const bad = [];
  let built = 0;
  const cases = [
    ...['10k', 'hm', 'marathon'].map((key) => ({ key, level: 'fortgeschritten', hist: { weekKm: 25, longKm: 12 } })),
    { key: '5k', level: 'einsteiger', hist: {} },
  ];
  for (const { key, level, hist } of cases) for (const days of [3, 4, 5]) for (const mask of ['none', 'football Mon+Wed', 'match Sun']) {
    const base = makePlan({ key, level, days, hist, commitments: MASKS[mask] });
    const targets = weekVolumes(base.plan, volumeConfig(base.plan, base.event, base.plan.paces || {}));
    const lastBuild = Math.max(...targets.map((t, w) => (t && !t.taper ? w : 0)));
    const deload = targets.findIndex((t) => t && t.deload);
    for (const week of [...new Set([2, deload > 0 ? deload : 3, lastBuild, lastBuild + 1])]) for (const dow of [6, 7]) for (const priority of ['B', 'C']) for (const km of [5, 10, 21.1]) {
      const date = addDays(base.plan.startDate, (week - 1) * 7 + dow - 1);
      const plan = { ...base.plan, strengthDays: 1, sideRaces: [{ eventId: 'e-side', date, priority, name: 'Side race', distanceKm: km }] };
      const units = generatePlanUnits(plan, base.event, {});
      if (units.some((u) => u.sideRace)) built++;
      const tag = `${key}/${days}d/${mask}/${priority} ${km} km W${week} dow ${dow}`;
      bad.push(...sideViolations(plan, base.event, units, tag, generatePlanUnits({ ...base.plan, strengthDays: 1 }, base.event, {})));
      bad.push(...placementViolations(units, plan, base.event, tag));
    }
  }
  assert.ok(built > 500, `only ${built} plans built a side race in`);
  report('side races', bad);
});

test('PLAN-B: two side races within three days – only one is built in, the B race before the C race', () => {
  const base = makePlan({ key: 'hm', level: 'fortgeschritten', days: 4, hist: { weekKm: 25, longKm: 12 } });
  const sat = addDays(base.plan.startDate, 4 * 7 + 5);
  const plan = { ...base.plan, sideRaces: [
    { eventId: 'e-c', date: sat, priority: 'C', name: 'C', distanceKm: 5 },
    { eventId: 'e-b', date: addDays(sat, 1), priority: 'B', name: 'B', distanceKm: 10 },
  ] };
  const units = generatePlanUnits(plan, base.event, {});
  assert.deepEqual(units.filter((u) => u.sideRace).map((u) => u.eventId), ['e-b']);
  report('side races close together', sideViolations(plan, base.event, units, 'C Sat + B Sun', generatePlanUnits(base.plan, base.event, {})));
  const two = { ...base.plan, sideRaces: [{ ...plan.sideRaces[0] }, { ...plan.sideRaces[0], eventId: 'e-c2', date: addDays(sat, 3) }] };
  assert.deepEqual(generatePlanUnits(two, base.event, {}).filter((u) => u.sideRace).map((u) => u.eventId), ['e-c'], 'two C races: the earlier');
});

test('PLAN-B: longer than 25 km, in the taper, on or after the main race – not built in, the plan stays as it was', () => {
  const base = makePlan({ key: 'hm', level: 'fortgeschritten', days: 4, hist: { weekKm: 25, longKm: 12 } });
  const shape = (list) => list.map((u) => `${u.date}|${u.type}|${u.targetDistanceKm ?? ''}`).join();
  for (const side of [
    { date: addDays(base.plan.startDate, 5 * 7 + 6), distanceKm: SIDE_RACE_MAX_KM + 17 },   // a marathon
    { date: addDays(base.event.date, -6), distanceKm: 10 },                                 // taper
    { date: base.event.date, distanceKm: 10 },
    { date: addDays(base.plan.startDate, 5 * 7 + 6), distanceKm: 10, priority: 'A' },
  ]) {
    const plan = { ...base.plan, sideRaces: [{ eventId: 'e-side', name: 'x', priority: 'B', ...side }] };
    assert.equal(shape(generatePlanUnits(plan, base.event, {})), shape(base.units), JSON.stringify(side));
  }
});
