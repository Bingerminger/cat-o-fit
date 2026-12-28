/* =========================================================================
   plans.js — training plan per event: setting up, updating and view.

   The generator itself (periodisation, weekly volume, sessions) lives purely and
   testably in plangen.js. Here the store, training history and paces are added:
   target paces from the target time (or from the current form), level and run days from the
   setup, fixed appointments only on explicit request. Recalculation always happens
   only from today – the past stays as it is.
   ========================================================================= */

import * as store from './storage.js';
import {
  el, icon, iconSvg, uid, nowIso, navigate, typeMeta, typeIcon, fmtKm, fmtPace,
  fmtPaceRange, fmtDate, fmtDayMonth, addDays, diffDays, todayStr, parseHms, fmtNum, fmtInt,
  sectionHead, emptyState, toast, confirmDialog, openSheet, closeSheet,
  effectiveStatus, STATUS_META, input, field, fieldError, select, segmented, isoDow,
  goOrRefresh, actionSheet, localizeUnits, fmtKmAuto, weekDows, infoButton,
} from './ui.js';
import { kmToShown, distanceUnit } from './units.js';
import { setHeader } from './router.js';
import { openIcsSheet } from './ics-export.js';
import { onAccent } from './contrast.js';
import { openUnitCreator } from './session.js';
import { MISSED_REASON_LABEL } from './unit-actions.js';
import { mergeFromDate, clampWeek, weekOfDate, phaseName } from './planflow.js';
import { buildProgramUnits } from './program.js';
import { commitmentsSummary, mkCommit, commitMeta, commitmentActiveOn, isSingle, dowLabel, FOOTBALL_INTENSITY } from './commitments.js';
import { saveAppointments } from './appointments.js';
import { weekTriage } from './triage.js';
import { estimateVdot, planPaces, formOptions } from './vdot.js';
import {
  PLAN_GEN, PLAN_GEN_VOLUME, planTooNew, planOutdated, currentPhases, PLAN_LEVELS, RUN_DAYS, weekTemplateFor, planCommitments, generatePlanUnits, buildWeekUnits,
  trainingHistory, suggestLevel, levelOf, planWindow, planReadiness, racePlanPhases, coveredFixed, clampDays,
  phaseForWeek, sideRacesOf, weekVolumes, volumeConfig, planShortfall, SIDE_RACE_MAX_KM,
} from './plangen.js';

import { t, tp } from './i18n.js';

// Public generator interface remains reachable via plans.js.
export {
  PLAN_GEN, PLAN_LEVELS, DEFAULT_WEEK_TEMPLATE, RUN_TEMPLATES, TRIATHLON_TEMPLATE, HYROX_TEMPLATE,
  STRENGTH_FOCUS, makePhases, racePlanPhases, longRunPeak, supportRunKm, pyramidSegments, alternatingSegments,
  distanceEmphasis, buildWeekUnits, generatePlanUnits, planCommitments, planReadiness,
  weekVolumes, volumeConfig, trainingHistory, suggestLevel,
} from './plangen.js';

/* ===================== Creating & updating ===================== */

/* ----- Season: side races (B/C) inside a run plan (since 4.2) ----- */
const isSideRace = (e) => !!e && !e.deleted && e.kind !== 'program' && (e.priority === 'B' || e.priority === 'C')
  && (e.sport || 'run') === 'run' && Number(e.distanceKm) > 0;

/** The B/C races a run plan for `mainEvent` takes in: inside its window, before the main race, without a
    plan of their own (a race with its own plan stays in that one – never twice). A plan whose own race is
    B or C takes none. Snapshot for `plan.sideRaces`; the generator decides what it builds in (sideRacesOf). */
export function sideRaceCandidates(plan, mainEvent, events = store.get('events'), plans = store.get('plans')) {
  if (!plan || !mainEvent || plan.kind === 'program' || mainEvent.kind === 'program') return [];
  if ((mainEvent.sport || plan.sport || 'run') !== 'run' || mainEvent.priority === 'B' || mainEvent.priority === 'C') return [];
  const own = new Set((plans || []).filter((p) => p && !p.deleted && p.id !== plan.id).map((p) => p.eventId));
  return (events || [])
    .filter((e) => isSideRace(e) && e.id !== mainEvent.id && !own.has(e.id) && e.date > plan.startDate && e.date < mainEvent.date)
    .map((e) => ({ eventId: e.id, date: e.date, priority: e.priority, name: e.name || '', distanceKm: Number(e.distanceKm), targetTime: e.targetTime || null }))
    .sort((a, b) => a.date.localeCompare(b.date));
}

/** Each side race of a plan with what happens to it: 'built' (with its recovery days), 'long'
    (above SIDE_RACE_MAX_KM), 'taper' (in the plan's taper) or 'clash' (within three days of another side
    race that is built in, `other` = its name) – the last three are not built in. */
export function sideRaceView(plan, mainEvent, list = plan.sideRaces || []) {
  if (!list.length) return [];
  const p = { ...plan, sideRaces: list };
  const targets = weekVolumes(p, volumeConfig(p, mainEvent, p.paces || {}));
  const built = sideRacesOf(p, targets);
  const alone = (r) => sideRacesOf({ ...p, sideRaces: [r] }, targets).length > 0;
  return list.map((r) => {
    const b = built.find((x) => x.eventId === r.eventId);
    if (b) return { ...r, state: 'built', recovery: b.recovery };
    if (Number(r.distanceKm) > SIDE_RACE_MAX_KM) return { ...r, state: 'long', recovery: 0 };
    if (!alone(r)) return { ...r, state: 'taper', recovery: 0 };
    const near = built.find((x) => Math.abs(diffDays(x.date, r.date)) <= 3);
    return { ...r, state: 'clash', recovery: 0, other: near ? near.name : '' };
  });
}

/** One line per side race, for the plan card and the setup sheet. */
export function sideRaceLine(r) {
  const base = { prio: r.priority, name: r.name, date: fmtDate(r.date) };
  if (r.state === 'long') return t('plans.sideRaces.long', { ...base, km: fmtKm(SIDE_RACE_MAX_KM, 0) });
  if (r.state === 'taper') return t('plans.sideRaces.taper', base);
  if (r.state === 'clash') return t('plans.sideRaces.clash', { ...base, other: r.other });
  return r.priority === 'B' ? tp('plans.sideRaces.lineB', r.recovery, base) : tp('plans.sideRaces.lineC', r.recovery, base);
}

const sideKey = (list) => JSON.stringify((list || []).map((r) => [r.eventId, r.date, r.priority, r.distanceKm, r.name, r.targetTime || null]));
/** Do the plan's side races differ from the events as they are now (from today on)? */
export function sideRacesChanged(plan, mainEvent, today = todayStr()) {
  const now = sideRaceCandidates(plan, mainEvent).filter((r) => r.date >= today);
  const snap = (plan.sideRaces || []).filter((r) => r.date >= today);
  return sideKey(now) !== sideKey(snap);
}

/** A B/C event inside a run plan: { plan, event (the main race), view, state } with state 'built'
    (in the plan as it is now), 'pending' (the plan has not been recalculated since), 'long' or 'taper'
    (not built in) – null when no plan holds it. */
export function sideRaceStatus(event) {
  const host = hostPlanFor(event);
  if (!host) return null;
  const all = sideRaceCandidates(host.plan, host.event);
  const cand = all.find((r) => r.eventId === event.id);
  const view = sideRaceView(host.plan, host.event, all).find((r) => r.eventId === event.id);
  const snap = (host.plan.sideRaces || []).find((r) => r.eventId === event.id);
  const inPlan = !!snap && sideKey([snap]) === sideKey([cand]) && (host.plan.units || []).some((u) => u.sideRace && u.eventId === event.id);
  return { ...host, view, state: view.state !== 'built' ? view.state : inPlan ? 'built' : 'pending' };
}

/** The run plan whose window holds a B/C event without a plan of its own (for the event page). */
export function hostPlanFor(event, plans = store.get('plans'), events = store.get('events')) {
  if (!isSideRace(event) || (plans || []).some((p) => p && p.eventId === event.id)) return null;
  for (const p of plans || []) {
    if (!p || p.deleted || p.kind === 'program' || !(event.date > p.startDate && event.date < p.endDate)) continue;
    const main = (events || []).find((e) => e.id === p.eventId);
    if (main && sideRaceCandidates(p, main, events, plans).some((r) => r.eventId === event.id)) return { plan: p, event: main };
  }
  return null;
}

export function ensureGenerated() {
  const plans = store.get('plans');
  plans.forEach((plan) => {
    if (plan.generated || planTooNew(plan)) return;
    const event = store.find('events', plan.eventId);
    if (!event) return;
    const units = generatePlanUnits(plan, event, store.profile(), { coveredFixed: coveredFixed(plans, plan.id) });
    store.patch('plans', plan.id, { units, generated: true });
  });
}

/** Paces for a race plan: target time and form (hard runs only). For triathlon
    and Hyrox the target time is not a pure running performance – there only the form counts. */
export function planPacesFor(event, { sessions = store.get('sessions'), today = todayStr(), profile = store.profile() } = {}) {
  const est = estimateVdot(sessions, today, 42, formOptions(profile));
  const formVdot = est && !est.onlyEasy ? est.vdot : null;
  const isRun = (event.sport || 'run') === 'run';
  return planPaces({ distanceKm: event.distanceKm, targetSec: isRun ? (parseHms(event.targetTime) || null) : null, formVdot });
}

function paceInfoOf(pp) {
  return pp ? { goalVdot: pp.goalVdot, formVdot: pp.formVdot, trainingVdot: pp.trainingVdot, ambitious: pp.ambitious } : null;
}

/** Planned running km of the previous week (for the update when no runs are logged). */
function plannedLastWeekKm(units = [], today) {
  const ws = addDays(today, -7);
  let km = 0;
  units.forEach((u) => {
    if (!u || u.date < ws || u.date >= today || u.status === 'verpasst') return;
    if (typeMeta(u.type).cat === 'run' && u.type !== 'race') km += Number(u.targetDistanceKm) || 0;
  });
  return km ? Math.round(km * 2) / 2 : null;
}

/** Creates a plan for an event and generates the sessions. For a race today
    or in the past no (empty) plan is created – returns null.
    `options`: { level, daysPerWeek, commitments, strengthDays, strengthOnClubDays, today } */
export function createPlanForEvent(event, options = {}) {
  const today = options.today || todayStr();
  if (!event || !event.date || event.date <= today) return null;
  const sessions = store.get('sessions');
  const profile = store.profile();
  const hist = trainingHistory(sessions, today);
  const sport = event.sport || 'run';
  const level = PLAN_LEVELS[options.level] ? options.level : suggestLevel(hist);
  const daysPerWeek = sport === 'run' ? clampDays(options.daysPerWeek || 4) : null;
  const { start, weeks } = planWindow(event.date, today);
  const pp = planPacesFor(event, { sessions, today, profile });
  const plan = {
    id: uid('plan'), eventId: event.id, name: t('plans.planName', { name: event.name }),
    goalTime: event.targetTime, startDate: start, endDate: event.date, weeks,
    level, daysPerWeek, baseLongKm: hist.longKm, baseWeekKm: hist.weekKm,
    paces: pp ? pp.zones : null, paceInfo: paceInfoOf(pp),
    phases: racePlanPhases(weeks, start, event.date, true), weekTemplate: weekTemplateFor(sport, daysPerWeek),
    raceDayJoinsTaper: true,   // v4.1: see raceOnlyLastWeek – older plans keep their taper
    // No default appointments: fixed appointments only if they are chosen on creation.
    commitments: Array.isArray(options.commitments) ? options.commitments : [],
    // Strength that follows the plan phase (run plans, 0–2 days, since 4.2): off unless chosen.
    strengthDays: sport === 'run' ? Math.max(0, Math.min(2, options.strengthDays | 0)) : 0,
    strengthOnClubDays: options.strengthOnClubDays !== false,   // beside demanding club training (since 4.5)
    sport, gen: PLAN_GEN,
    units: [], generated: false, createdAt: nowIso(), updatedAt: nowIso(),
  };
  // B/C races of the season inside the window are built in (see sideRaceCandidates).
  plan.sideRaces = sideRaceCandidates(plan, event);
  store.upsert('plans', plan);
  const units = generatePlanUnits(plan, event, profile, { coveredFixed: coveredFixed(store.get('plans'), plan.id) });
  store.patch('plans', plan.id, { units, generated: true });
  return store.find('plans', plan.id);
}

/**
 * Recalculates an existing plan from today with the current plan logic
 * (race session, paces, volume by level and run days). Everything before today stays
 * unchanged. The volume starts from the current state (history of the last four
 * weeks, otherwise the most recently planned weekly volume).
 * `options`: { level, daysPerWeek, commitments, strengthDays, strengthOnClubDays, today }
 * A plan from a newer app stays as it is (planTooNew).
 */
export function updatePlanFromToday(plan, event, options = {}) {
  if (planTooNew(plan)) return plan;
  const today = options.today || todayStr();
  const sessions = store.get('sessions');
  const profile = store.profile();
  const hist = trainingHistory(sessions, today);
  const sport = event.sport || plan.sport || 'run';
  const incomplete = !Array.isArray(plan.phases) || !plan.phases.length || !plan.weeks || !plan.startDate;
  const startDate = plan.startDate || planWindow(event.date, today).start;
  let { weeks, phases } = plan;
  if (incomplete || plan.endDate !== event.date) {
    weeks = Math.max(1, Math.ceil((diffDays(startDate, event.date) + 1) / 7));
    phases = racePlanPhases(weeks, startDate, event.date, plan.raceDayJoinsTaper);
  }
  phases = currentPhases({ ...plan, startDate, endDate: event.date, weeks, phases });   // plans up to v4.3: a taper phase that was too long
  const level = PLAN_LEVELS[options.level] ? options.level : levelOf(plan);
  const daysPerWeek = sport === 'run' ? clampDays(options.daysPerWeek || plan.daysPerWeek || 4) : null;
  const pp = planPacesFor(event, { sessions, today, profile });
  const running = startDate <= today;
  const currentWeek = Math.max(1, Math.min(weeks, Math.floor(diffDays(startDate, today) / 7) + 1));
  const next = {
    ...plan, startDate, endDate: event.date, weeks, phases, level, daysPerWeek, sport,
    weekTemplate: weekTemplateFor(sport, daysPerWeek),
    commitments: Array.isArray(options.commitments) ? options.commitments : planCommitments(plan),
    strengthDays: sport === 'run' ? Math.max(0, Math.min(2, (options.strengthDays ?? plan.strengthDays) | 0)) : 0,
    strengthOnClubDays: (options.strengthOnClubDays ?? plan.strengthOnClubDays) !== false,
    baseWeekKm: hist.weekKm ?? (running ? plannedLastWeekKm(plan.units, today) : null) ?? plan.baseWeekKm ?? null,
    baseLongKm: hist.longKm ?? plan.baseLongKm ?? null,
    anchorWeek: running ? currentWeek : 1,
    paces: pp ? pp.zones : (plan.paces || null),
    paceInfo: pp ? paceInfoOf(pp) : (plan.paceInfo || null),
    goalTime: event.targetTime, gen: PLAN_GEN,
  };
  next.sideRaces = sideRaceCandidates(next, event);
  const fresh = generatePlanUnits(next, event, profile, { coveredFixed: coveredFixed(store.get('plans'), plan.id) });
  const units = mergeFromDate(plan.units || [], fresh, today);
  const { id, units: _old, ...fields } = next;
  store.patch('plans', plan.id, { ...fields, units, generated: true });
  return store.find('plans', plan.id);
}

/** Every way to recalculate ends here first: a plan from a newer app is not touched, the person hears why. */
function refuseNewer(plan) {
  if (!planTooNew(plan)) return false;
  toast(`${t('plans.newerApp')} ${t('plans.newerAppText')}`, 'bad', 8000);
  return true;
}

/* ===================== Setup (sheet) ===================== */

function noteBox(text, tone = 'info') {
  const color = tone === 'warn' ? 'var(--warn)' : tone === 'bad' ? 'var(--bad)' : 'var(--accent)';
  return el('div', { class: 'card card--flat row gap-2 mt-2', style: { alignItems: 'flex-start', borderLeft: `3px solid ${color}` } }, [
    el('span', { html: iconSvg('info'), style: { color, width: '18px', flex: '0 0 auto' } }),
    el('div', { class: 'muted', style: { fontSize: '.84rem' }, text }),
  ]);
}

/** Describes the paces of a plan in one sentence. */
export function paceText(info, zones, targetTime) {
  if (!zones || !zones.easy) return t('plans.paceNone');
  const race = zones.race && zones.race.min ? t('plans.paceRace', { pace: fmtPaceRange(zones.race.min, zones.race.max) }) : '';
  const base = t('plans.paceBase', { easy: fmtPaceRange(zones.easy.min, zones.easy.max), threshold: fmtPaceRange(zones.threshold.min, zones.threshold.max), race });
  if (info && info.ambitious) {
    return t('plans.paceAmbitious', { time: targetTime, goal: fmtNum(info.goalVdot), form: fmtNum(info.formVdot), base });
  }
  if (info && info.goalVdot && info.formVdot) return t('plans.paceFromGoalAndForm', { vdot: fmtNum(info.trainingVdot), base });
  if (info && info.goalVdot) return t('plans.paceFromGoal', { time: targetTime, vdot: fmtNum(info.goalVdot), base });
  if (info && info.formVdot) return t('plans.paceFromForm', { vdot: fmtNum(info.formVdot), base });
  return t('plans.paceFromZones', { base });
}

/** "Strength beside football training": on its days or on others (since 4.5). Asked only where the plan has both –
    `node.hidden` is the caller's. `value()` is true for the training days. */
function strengthWhere(plan) {
  let onClubDays = !(plan && plan.strengthOnClubDays === false);
  const hintText = () => (onClubDays ? t('plans.strengthOnTrainingHint') : t('plans.strengthOwnDaysHint'));
  const hint = el('div', { class: 'dim', style: { fontSize: '.76rem', marginTop: '-4px' }, text: hintText() });
  const node = el('div', { class: 'mt-3' }, [
    field(t('plans.strengthWhere'), segmented([{ value: 'club', label: t('plans.strengthOnTraining') }, { value: 'own', label: t('plans.strengthOwnDays') }], onClubDays ? 'club' : 'own',
      (v) => { onClubDays = v === 'club'; hint.textContent = hintText(); })),
    hint,
  ]);
  return { node, value: () => onClubDays };
}

/**
 * Setup of a race plan (new) or "Recalculate plan from today" (with
 * `plan`): level, run days, fixed appointments, paces and an honest look at the
 * preparation time. Nothing is changed silently – only the button creates the plan.
 */
export function openPlanSetup(event, { plan = null } = {}) {
  if (refuseNewer(plan)) return;
  const today = todayStr();
  const update = !!plan;
  const sessions = store.get('sessions');
  const hist = trainingHistory(sessions, today);
  const sport = event.sport || 'run';
  const readiness0 = planReadiness(event, { today, hist });
  if (readiness0.status === 'past' || readiness0.status === 'today') {
    openSheet({
      title: update ? t('plans.updatePlan') : t('plans.trainingPlan'),
      body: noteBox(readiness0.text, 'warn'),
      footer: [el('button', { class: 'btn btn--primary btn--block', text: t('plans.gotIt'), onclick: () => closeSheet() })],
    });
    return;
  }

  let level = update ? levelOf(plan) : suggestLevel(hist);
  let days = sport === 'run' ? clampDays((plan && plan.daysPerWeek) || 4) : null;
  let strengthDays = sport === 'run' ? Math.max(0, Math.min(2, (plan && plan.strengthDays) | 0)) : 0;
  const strengthHint = el('div', { class: 'dim', style: { fontSize: '.76rem', marginTop: '-4px' }, text: t('plans.strengthHint', { n: Math.max(1, strengthDays) }) });
  const where = strengthWhere(plan);
  // What a new plan can take over from another one: single appointments only while they lie ahead and before its race.
  const copyable = (p) => planCommitments(p).filter((c) => !isSingle(c) || (c.date >= today && c.date < event.date));
  const others = store.get('plans').filter((p) => p.id !== (plan && plan.id) && p.kind !== 'program'
    && (p.endDate || '') >= today && copyable(p).length);
  let commitChoice = 'none';
  const trains = (list) => list.some((c) => c.type === 'cross_football' && c.intensity !== 'leicht');
  const refreshClubBox = () => {
    where.node.hidden = !strengthDays || !(update ? trains(planCommitments(plan)) : commitChoice === 'edit' || (commitChoice === 'copy' && trains(copyable(others[0]))));
  };
  refreshClubBox();

  const readinessBox = el('div', {});
  const refreshReadiness = () => {
    readinessBox.innerHTML = '';
    const r = planReadiness(event, { today, level, hist });
    if (r.status === 'short') readinessBox.appendChild(noteBox(r.text, 'warn'));
  };
  refreshReadiness();

  const levelHint = el('div', { class: 'dim', style: { fontSize: '.76rem', marginTop: '-4px' }, text: PLAN_LEVELS[level].hint });
  const histText = hist.weekKm || hist.longKm
    ? t('plans.history', {
      week: hist.weekKm ? t('plans.historyWeekKm', { km: fmtKm(hist.weekKm) }) : t('plans.historyFewRuns'),
      longest: hist.longKm ? t('plans.historyLongest', { km: fmtKm(hist.longKm) }) : '',
    })
    : t('plans.historyNone');

  const pp = planPacesFor(event, { sessions, today });
  const body = el('div', {}, [
    el('p', { class: 'muted mb-2', style: { fontSize: '.86rem' }, text: update
      ? t('plans.updateIntro')
      : t('plans.setupIntro') }),
    readinessBox,
    field(t('plans.level'), segmented(Object.entries(PLAN_LEVELS).map(([k, v]) => ({ value: k, label: v.label })), level,
      (v) => { level = v; levelHint.textContent = PLAN_LEVELS[v].hint; refreshReadiness(); })),
    levelHint,
    el('div', { class: 'dim mt-2 mb-4', style: { fontSize: '.76rem' }, text: histText }),
    sport === 'run'
      ? field(t('plans.runDaysPerWeek'), segmented(RUN_DAYS.map((n) => ({ value: String(n), label: `${n}×` })), String(days), (v) => { days = parseInt(v, 10); }))
      : noteBox(sport === 'triathlon'
        ? t('plans.triathlonNote')
        : t('plans.hyroxNote')),
    sport === 'run'
      ? field(t('plans.strengthInPlan'), segmented([{ value: '0', label: t('plans.strengthOff') }, { value: '1', label: '1×' }, { value: '2', label: '2×' }], String(strengthDays),
        (v) => { strengthDays = parseInt(v, 10); strengthHint.textContent = t('plans.strengthHint', { n: Math.max(1, strengthDays) }); refreshClubBox(); }))
      : null,
    sport === 'run' ? strengthHint : null,
    sport === 'run' ? where.node : null,
    ...setupSideRaces(event, plan, today),
    sectionHead(t('plans.targetPaces')),
    el('div', { class: 'muted', style: { fontSize: '.84rem' }, text: paceText(paceInfoOf(pp), pp && pp.zones, event.targetTime) }),
  ]);

  if (!update) {
    const opts = [{ value: 'none', label: t('plans.none') }];
    if (others.length) opts.push({ value: 'copy', label: t('plans.commitCopy') });
    opts.push({ value: 'edit', label: t('plans.commitEnter') });
    const commitHint = el('div', { class: 'dim', style: { fontSize: '.76rem', marginTop: '-4px' } });
    const setHint = () => {
      const summary = others.length ? commitmentsSummary(copyable(others[0])) : '';
      commitHint.textContent = commitChoice === 'copy'
        ? t('plans.commitCopyHint', { name: others[0].name, summary: summary.endsWith('.') ? summary : `${summary}.` })
        : commitChoice === 'edit' ? t('plans.commitEditHint') : t('plans.commitNoneHint');
    };
    setHint();
    body.appendChild(sectionHead(t('plans.fixedCommitments')));
    body.appendChild(el('div', { class: 'muted', style: { fontSize: '.84rem', marginBottom: '6px' }, text: t('plans.commitQuestion') }));
    body.appendChild(segmented(opts, commitChoice, (v) => { commitChoice = v; setHint(); refreshClubBox(); }));
    body.appendChild(commitHint);
  } else {
    body.appendChild(sectionHead(t('plans.fixedCommitments')));
    body.appendChild(el('div', { class: 'muted', style: { fontSize: '.84rem' }, text: t('plans.commitChangeHint', { summary: commitmentsSummary(planCommitments(plan)) }) }));
  }

  const footer = el('button', {
    class: 'btn btn--primary btn--block',
    onclick: () => {
      if (update) {
        updatePlanFromToday(plan, event, { level, daysPerWeek: days, strengthDays, strengthOnClubDays: where.value() });
        closeSheet();
        toast(t('plans.updatedFromToday'), 'good');
        goOrRefresh(`#/plan/${event.id}`);
        return;
      }
      const commitments = commitChoice === 'copy' && others.length
        ? copyable(others[0]).map(({ id, ...c }) => mkCommit(c.type, c.dow, c))
        : [];
      const created = createPlanForEvent(event, { level, daysPerWeek: days, commitments, strengthDays, strengthOnClubDays: where.value() });
      closeSheet();
      if (!created) { toast(t('plans.cannotCreate'), 'bad'); return; }
      toast(t('plans.created'), 'good');
      navigate(`#/plan/${event.id}`);
      if (commitChoice === 'edit') setTimeout(() => openCommitmentsEditor(store.find('plans', created.id), event), 350);
    },
  }, [icon(update ? 'refresh' : 'sparkles'), update ? t('plans.recalcFromToday') : t('plans.createPlan')]);

  openSheet({ title: update ? t('plans.recalcPlanFromToday') : t('plans.setupTitle'), body, footer });
}

/** The season's B/C races the plan will build in – shown before creating or recalculating. */
function setupSideRaces(event, plan, today) {
  if ((event.sport || 'run') !== 'run') return [];
  let draft = plan;
  if (!draft) {
    const { start, weeks } = planWindow(event.date, today);
    draft = { startDate: start, endDate: event.date, weeks, phases: racePlanPhases(weeks, start, event.date, true), raceDayJoinsTaper: true, sport: 'run' };
  }
  const list = sideRaceCandidates(draft, event).filter((r) => r.date >= today);
  if (!list.length) return [];
  return [
    sectionHead(t('plans.sideRaces.title'), null, { help: 'saisonrennen' }),
    el('div', { class: 'muted', style: { fontSize: '.84rem' } }, sideRaceView(draft, event, list).map((r) => el('div', { text: sideRaceLine(r) }))),
  ];
}

/** Plan card: the side races built in – and an offer to recalculate when they changed since. */
function sideRacesCard(plan, event) {
  const today = todayStr();
  const list = sideRaceView(plan, event).filter((r) => r.date >= today);
  const changed = sideRacesChanged(plan, event, today);
  if (!list.length && !changed) return null;
  return el('div', { class: 'card mt-2', style: changed ? { borderLeft: '4px solid var(--accent)' } : {} }, [
    el('div', { class: 'row row--between', style: { alignItems: 'center' } }, [
      el('div', { class: 'card__title', style: { fontSize: '.92rem' }, text: t('plans.sideRaces.title') }),
      infoButton('saisonrennen', t('plans.sideRaces.title')),
    ]),
    ...list.map((r) => el('div', { class: 'muted', style: { fontSize: '.82rem', marginTop: '4px' }, text: sideRaceLine(r) })),
    changed ? el('div', { class: 'muted', style: { fontSize: '.82rem', marginTop: '6px' }, text: t('plans.sideRaces.changed') }) : null,
    changed ? el('button', { class: 'btn btn--soft btn--block mt-2', onclick: () => openPlanSetup(event, { plan }) }, [icon('refresh'), t('plans.recalcPlanFromToday')]) : null,
  ]);
}

/** What the coming weeks hold less of than chosen, one line each with its reason (see planShortfall). */
function shortfallLines(plan, event, today) {
  const s = planShortfall(plan, event, { today, coveredFixed: coveredFixed(store.get('plans'), plan.id) });
  if (!s) return [];
  const weeks = (x) => (x.weeks < s.weeks ? t('plans.shortWeeks', { n: x.weeks, total: s.weeks }) : '');
  const got = (x) => (x.min === x.max ? `${x.min}` : `${x.min}–${x.max}`);
  return [
    s.runs && t('plans.shortRuns', { got: got(s.runs), chosen: s.runs.chosen, weeks: weeks(s.runs) }),
    s.long && t('plans.shortLong', { weeks: weeks(s.long) }),
    s.tempo && t('plans.shortTempo', { weeks: weeks(s.tempo) }),
    s.strength && t('plans.shortStrength', { got: got(s.strength), chosen: s.strength.chosen, weeks: weeks(s.strength) }),
  ].filter(Boolean);
}

/* ===================== Plan view ===================== */

export function render(view, eventId) {
  const event = store.find('events', eventId);
  const plan = store.get('plans').find((p) => p.eventId === eventId);
  const isProgram = (plan && plan.kind === 'program') || (event && event.kind === 'program');

  setHeader({
    title: isProgram ? t('plans.weekPlan') : t('plans.trainingPlan'),
    subtitle: event ? event.name : '',
    back: `#/event/${eventId}`,
    // Only "+" as an icon; rare actions with text in the "…" menu. Previously four icons:
    // the calendar icon led to "Fixed commitments", the circular arrow overwrote the plan,
    // and on the iPhone SE only "Trainin…" was left of the title (UI-34).
    actions: plan ? [
      { icon: 'plus', label: t('plans.addSession'), onClick: () => openUnitCreator(plan, todayStr()) },
      { icon: 'more', label: t('plans.moreActions'), onClick: () => actionSheet(t('plans.plan'), [
        (!isProgram && event) ? { icon: 'calendar', label: t('plans.fixedCommitments'), hint: t('plans.commitActionHint'), onClick: () => openCommitmentsEditor(plan, event) } : null,
        { icon: 'download', label: t('plans.toCalendar'), hint: t('plans.toCalendarHint'), onClick: () => openIcsSheet({ scope: 'event', id: eventId, event }) },
        { icon: 'upload', label: t('plans.sharePlan'), hint: t('plans.sharePlanHint'), onClick: () => import('./plan-share.js').then((m) => m.openPlanShare(plan, plan.name || (event && event.name) || t('plans.trainingPlan'))) },
        { icon: 'refresh', label: t('plans.recalcPlanFromToday'), hint: t('plans.recalcHint'), onClick: () => regenerate(plan, event) },
      ]) },
    ] : [],
  });

  if (!plan) {
    view.appendChild(emptyState('calendar', t('plans.noPlan'), t('plans.noPlanText')));
    return;
  }

  // Robustness: incomplete plans (e.g. from an old backup or import)
  // have no phase structure. Offer regenerating instead of crashing.
  if (!Array.isArray(plan.phases) || !plan.phases.length || !plan.weeks) {
    view.appendChild(emptyState('calendar', t('plans.incomplete'),
      t('plans.incompleteText')));
    if (event) view.appendChild(el('button', {
      class: 'btn btn--primary btn--block mt-3', onclick: () => regenerate(plan, event),
    }, [icon('refresh'), t('plans.recalcPlan')]));
    return;
  }

  const units = (plan.units || []).slice().sort((a, b) => a.date.localeCompare(b.date));
  const today = todayStr();
  const daysToRace = (event && !isProgram) ? diffDays(today, event.date) : null;
  const currentWeek = clampWeek(plan, today);

  // Phase timeline
  const timeline = el('div', { class: 'card' }, [
    el('div', { class: 'row row--between mb-2' }, [
      el('div', { class: 'card__title', text: t('plans.weekOf', { week: currentWeek, weeks: plan.weeks }) }),
      daysToRace != null ? el('span', { class: 'chip chip--accent', text: daysToRace > 0 ? tp('plans.daysToGo', daysToRace) : t('plans.raceDay') }) : null,
    ]),
    phaseTimeline(plan, currentWeek),
  ]);
  view.appendChild(timeline);

  // Plan from a newer app: say why it cannot be recalculated here, and offer the way out.
  const tooNew = !isProgram && planTooNew(plan);
  if (tooNew) {
    view.appendChild(el('div', { class: 'card mt-2', style: { borderLeft: '4px solid var(--warn)' } }, [
      el('div', { style: { fontWeight: '700', fontSize: '.9rem' }, text: t('plans.newerApp') }),
      el('div', { class: 'muted', style: { fontSize: '.82rem', marginTop: '2px' }, text: t('plans.newerAppText') }),
      el('button', { class: 'btn btn--soft btn--block mt-2', onclick: () => location.reload() }, [icon('refresh'), t('plans.reloadApp')]),
    ]));
  }
  // Legacy plan: new plan logic as an offer – never silently.
  const outdated = isProgram ? null : planOutdated(plan, today, event, { coveredFixed: coveredFixed(store.get('plans'), plan.id) });
  if (outdated && event && (plan.endDate || '') >= today) {
    const why = [];
    if (outdated.includes('logic')) why.push(t('plans.newLogicText'));
    if (outdated.includes('taper')) why.push(t('plans.newLogicTaper'));
    if (outdated.includes('long')) why.push(t('plans.newLogicLong'));
    if (outdated.includes('club')) why.push(t('plans.newLogicClub'));
    if (!outdated.includes('logic')) why.push(t('plans.newLogicKeeps'));
    view.appendChild(el('div', { class: 'card mt-2', style: { borderLeft: '4px solid var(--accent)' } }, [
      el('div', { style: { fontWeight: '700', fontSize: '.9rem' }, text: t('plans.newLogic') }),
      el('div', { class: 'muted', style: { fontSize: '.82rem', marginTop: '2px' }, text: why.join(' ') }),
      el('button', { class: 'btn btn--soft btn--block mt-2', onclick: () => openPlanSetup(event, { plan }) }, [icon('refresh'), t('plans.recalcPlanFromToday')]),
    ]));
  }

  // Fixed appointments (football/games) – configurable, the plan fits around them.
  if (!isProgram && event) view.appendChild(commitmentsCard(plan, event));
  // Season races (B/C) built into the plan, and an offer when they changed since (never silently).
  if (!isProgram && event) { const sc = sideRacesCard(plan, event); if (sc) view.appendChild(sc); }

  // Week check: collisions of the current week transparently prioritised (R3 triage)
  if (!isProgram) { const tc = triageCard(plan); if (tc) view.appendChild(tc); }

  // Key figures
  const done = units.filter((u) => u.status === 'erledigt').length;
  const planRun = units.filter((u) => typeMeta(u.type).cat === 'run');
  const totalKm = planRun.reduce((a, u) => a + (u.targetDistanceKm || 0), 0);
  view.appendChild(el('div', { class: 'stat-grid mt-4' }, [
    stat(fmtInt(Math.round(kmToShown(totalKm))), t('plans.statRunKm', { unit: distanceUnit() })),   // the label names the unit
    stat(`${units.length}`, t('plans.statSessions')),
    stat(`${done}`, t('plans.statDone')),
  ]));

  // Key facts of the plan: level, run days, paces
  if (!isProgram && event) {
    const lines = [], notFitting = [];
    if (plan.gen >= 4) {   // an older plan shows only what its generator certainly stored
      const lv = PLAN_LEVELS[levelOf(plan)].label;
      lines.push(t('plans.levelLine', {
        level: lv,
        days: plan.daysPerWeek ? t('plans.levelLineDays', { days: plan.daysPerWeek }) : '',
        base: plan.baseWeekKm ? t('plans.levelLineBase', { km: fmtKm(plan.baseWeekKm) }) : '',
      }));
      if (plan.strengthDays) lines.push(t('plans.levelLineStrength', { n: plan.strengthDays }));
      notFitting.push(...shortfallLines(plan, event, today));
      lines.push(...notFitting);
      lines.push(paceText(plan.paceInfo, plan.paces, event.targetTime));
    } else if (plan.baseLongKm) {
      lines.push(t('plans.adaptedToForm', { km: fmtKmAuto(plan.baseLongKm) }));
    }
    if (lines.length) {
      view.appendChild(el('div', { class: 'card card--flat mt-2 row gap-2', style: { alignItems: 'flex-start' } }, [
        el('span', { html: iconSvg('activity'), style: { color: notFitting.length || (plan.paceInfo && plan.paceInfo.ambitious) ? 'var(--warn)' : 'var(--accent)', width: '18px', flex: '0 0 auto' } }),
        el('div', { class: 'muted', style: { fontSize: '.82rem' } }, lines.map((line) => el('div', { text: line, style: notFitting.includes(line) ? { color: 'var(--text)', margin: '4px 0' } : {} }))),
      ]));
    }
  }

  // Week accordion
  view.appendChild(sectionHead(t('plans.weekOverview')));
  const byWeek = new Map();
  units.forEach((u) => {
    // Derive the week from the (authoritative) date instead of from u.week: for generated
    // sessions clampWeek returns the same value, but manually created or
    // imported sessions often have no `week` field. Without this derivation
    // a "Wundefined" section (week prefix + "undefined") with a "NaN" date would otherwise appear (e.g. for a
    // manual session before the plan start). Side effect: rescheduled sessions
    // are correctly assigned to the week of their new date.
    const wk = weekOfDate(plan, u.date) ?? u.week ?? 1;
    if (!byWeek.has(wk)) byWeek.set(wk, []);
    byWeek.get(wk).push(u);
  });

  [...byWeek.keys()].sort((a, b) => a - b).forEach((w) => {
    const wUnits = byWeek.get(w);
    const phase = phaseForWeek(plan, w);
    const wkm = wUnits.filter((u) => typeMeta(u.type).cat === 'run').reduce((a, u) => a + (u.targetDistanceKm || 0), 0);
    const open = w === currentWeek;
    const weekEnd = addDays(plan.startDate, w * 7 - 1);

    const body = el('div', { class: 'cal-day__units', hidden: !open });
    wUnits.forEach((u) => body.appendChild(planUnitRow(u)));
    // Past weeks stay as they are – recalculating only for current/upcoming ones.
    if (event && !isProgram && !tooNew && weekEnd >= today) body.appendChild(el('button', {
      class: 'btn btn--ghost btn--block mt-2', style: { fontSize: '.8rem' },
      onclick: () => regenerateWeek(plan, event, w),
    }, [icon('refresh'), t('plans.recalcWeek')]));

    const head = el('button', {
      class: 'cal-day__head', type: 'button', style: { width: '100%' }, 'aria-expanded': String(open),
      onclick: () => { body.hidden = !body.hidden; head.setAttribute('aria-expanded', String(!body.hidden)); },
    }, [
      el('span', { class: 'phase-pill', style: { background: phase.color, color: onAccent(phase.color) }, text: t('plans.weekShort', { week: w }) }),
      el('div', { class: 'grow' }, [
        el('div', { class: 'cal-day__dow', text: phaseName(plan, phase) }),
        el('div', { class: 'cal-day__date', text: `${fmtDayMonth(addDays(plan.startDate, (w - 1) * 7))} · ${fmtKm(wkm, 0)}` }),
      ]),
      el('span', { class: 'list-item__chev', html: iconSvg('chevronDown') }),
    ]);
    view.appendChild(el('div', { class: 'cal-day', style: { marginBottom: '8px' } }, [head, body]));
  });

  // Create your own session – prominently at the end (in addition to the "+" in the header row).
  view.appendChild(el('button', { class: 'btn btn--soft btn--block mt-4', onclick: () => openUnitCreator(plan, today) }, [icon('plus'), t('plans.addOwnSession')]));
}

/** The part of the editor for single appointments (with a date, since 4.4): one card each, a new one a week after
    the last. `read(weekly)` returns the list to store – or null after marking the field that is wrong.
    Appointments that are over are not shown, but kept: they still shape the current week. */
function singlesEditor(plan, event, singles, newTraining) {
  const today = todayStr(), firstDay = plan.startDate > today ? plan.startDate : today, lastDay = addDays(event.date, -1);
  const over = singles.filter((c) => c.date < today);
  const races = new Set((plan.sideRaces || []).map((r) => r.date));
  const list = el('div', { class: 'col gap-2' });
  const rows = [];
  const add = (c, focus = false) => {
    const last = rows[rows.length - 1];
    const next = last && last.date.value ? addDays(last.date.value, 7) : '';
    const type = c ? c.type : last ? last.type : 'match';
    const row = {
      c, type,
      date: input({ type: 'date', min: firstDay, max: lastDay, value: c ? c.date : next <= lastDay ? next : '' }),
      time: input({ type: 'time', value: (c ? c.time : last && last.time.value) || '' }),
    };
    const card = el('div', { class: 'card card--flat' }, [
      el('div', { class: 'row gap-2', style: { alignItems: 'flex-end' } }, [
        el('div', { class: 'grow' }, field(t('plans.singleType'), select(
          ['match', 'cross_football'].map((k) => ({ value: k, label: commitMeta(k).label })), type, { onchange: (e) => { row.type = e.target.value; } },
        ))),
        el('button', {
          class: 'icon-btn', type: 'button', style: { marginBottom: 'var(--sp-3)' }, 'aria-label': t('plans.singleRemove'), title: t('plans.singleRemove'),
          onclick: () => { rows.splice(rows.indexOf(row), 1); card.remove(); addButton.focus(); },
        }, icon('trash')),
      ]),
      el('div', { class: 'field__row', style: { flexWrap: 'wrap' } }, [field(t('plans.singleDate'), row.date), field(t('plans.singleTime'), row.time)]),
    ]);
    rows.push(row);
    list.appendChild(card);
    if (focus) row.date.focus();
  };
  const addButton = el('button', { class: 'btn btn--soft btn--block mt-2', type: 'button', onclick: () => add(null, true) }, [icon('plus'), t('plans.singleAdd')]);
  singles.filter((c) => c.date >= today).sort((a, b) => a.date.localeCompare(b.date)).forEach((c) => add(c));
  const node = el('div', {}, [
    sectionHead(t('plans.singles')),
    el('div', { class: 'dim mb-3', style: { fontSize: '.76rem' }, text: t('plans.singlesHint') }),
    list, addButton,
  ]);
  const read = (weekly) => {
    const out = [];
    for (const { c, type, date, time } of rows) {
      const taken = [...weekly, ...out].some((x) => x.type === type && commitmentActiveOn(x, date.value));
      const wrong = !date.value ? t('plans.singleNoDate')
        : taken ? t('plans.singleTwice')
          : c && c.date === date.value ? null   // as it was: moved there in the calendar, on purpose
            : date.value < firstDay || date.value > lastDay ? t('plans.singleOutside', { from: fmtDate(firstDay), to: fmtDate(lastDay) })
              : races.has(date.value) ? t('plans.singleRace') : null;
      if (wrong) { fieldError(date, wrong); return null; }
      const same = c && c.type === type;
      out.push(mkCommit(type, isoDow(date.value), {
        ...(same ? c : { id: c && c.id, ...(type === 'cross_football' ? newTraining() : {}) }), date: date.value, time: time.value,
      }));
    }
    return [...over, ...out.sort((a, b) => a.date.localeCompare(b.date))];
  };
  return { node, read };
}

/** Editor for fixed appointments: football training days, games every Sunday, and single appointments with a
    date. When the weekly ones change, saving recalculates the plan from today (it fits around the fixed
    appointments); when only single ones change, only the weeks they affect are planned again. */
export function openCommitmentsEditor(plan, event) {
  if (refuseNewer(plan)) return;   // saving recalculates the plan
  const stored = planCommitments(plan);
  const current = stored.filter((c) => !isSingle(c));
  const footballDays = new Set(current.filter((c) => c.type === 'cross_football').map((c) => c.dow));
  let footballDur = (current.find((c) => c.type === 'cross_football') || {}).durationMin || 90;
  let footballIntensity = (current.find((c) => c.type === 'cross_football') || {}).intensity || 'normal';
  const matchC = current.find((c) => c.type === 'match');
  let matchOn = !!matchC;
  const matchDow = matchC ? matchC.dow : 7;
  let matchFrom = matchC ? (matchC.fromDate || '') : '';
  let matchDur = matchC ? matchC.durationMin : 120;

  const where = strengthWhere(plan);
  const refreshWhere = () => { where.node.hidden = !plan.strengthDays || !footballDays.size || footballIntensity === 'leicht'; };
  refreshWhere();

  const dayRow = el('div', { class: 'row mb-3', style: { gap: '6px', flexWrap: 'wrap' } });
  for (const d of weekDows()) {   // in the order of the person's week; the values stay ISO (Mon = 1)
    const chip = el('button', {
      class: `chip ${footballDays.has(d) ? 'chip--accent' : ''}`, type: 'button',
      style: { cursor: 'pointer', minWidth: '40px' }, text: dowLabel(d),
      onclick: () => {
        if (footballDays.has(d)) { footballDays.delete(d); chip.classList.remove('chip--accent'); }
        else { footballDays.add(d); chip.classList.add('chip--accent'); }
        refreshWhere();
      },
    });
    dayRow.appendChild(chip);
  }
  const durI = input({ type: 'number', min: '15', step: '5', value: String(footballDur) });
  durI.addEventListener('input', () => { footballDur = parseInt(durI.value, 10) || 90; });
  const intensitySeg = segmented(
    FOOTBALL_INTENSITY.map((i) => ({ value: i.key, label: i.label })),
    footballIntensity,
    (v) => { footballIntensity = v; refreshWhere(); },
  );

  const matchFromI = input({ type: 'date', value: matchFrom });
  matchFromI.addEventListener('input', () => { matchFrom = matchFromI.value; });
  const matchDurI = input({ type: 'number', min: '30', step: '10', value: String(matchDur) });
  matchDurI.addEventListener('input', () => { matchDur = parseInt(matchDurI.value, 10) || 120; });
  const matchBox = el('div', { hidden: !matchOn }, [
    field(t('plans.matchesFrom'), matchFromI),
    field(t('plans.matchDuration'), matchDurI),
  ]);
  const matchToggle = segmented(
    [{ value: 'off', label: t('plans.none') }, { value: 'on', label: t('plans.sundays') }],
    matchOn ? 'on' : 'off',
    (v) => { matchOn = v === 'on'; matchBox.hidden = !matchOn; },
  );
  const singles = singlesEditor(plan, event, stored.filter(isSingle), () => ({ durationMin: footballDur, intensity: footballIntensity }));

  const body = el('div', {}, [
    el('div', { class: 'muted mb-3', style: { fontSize: '.84rem' }, text: t('plans.commitEditorIntro') }),
    sectionHead(t('commitments.footballTraining')),
    el('label', { class: 'field__label', text: t('plans.weekdays') }), dayRow,
    field(t('plans.durationMin'), durI),
    field(t('plans.intensity'), intensitySeg),
    el('div', { class: 'dim', style: { fontSize: '.76rem', marginTop: '-4px' }, text: t('plans.footballIntensityHint') }),
    where.node,
    sectionHead(t('plans.footballMatches')),
    field(t('plans.planMatches'), matchToggle),
    matchBox,
    singles.node,
  ]);

  const footer = el('button', { class: 'btn btn--primary btn--block', onclick: async () => {
    // A weekly commitment that stays keeps its id: a session of it moved by hand is recognised again.
    const idOf = (type, dow) => (current.find((c) => c.type === type && c.dow === dow) || {}).id;
    const weekly = [];
    [...footballDays].sort((a, b) => a - b).forEach((d) => weekly.push(mkCommit('cross_football', d, { id: idOf('cross_football', d), durationMin: footballDur, intensity: footballIntensity })));
    if (matchOn) weekly.push(mkCommit('match', matchDow, { id: idOf('match', matchDow), fromDate: matchFrom || null, durationMin: matchDur }));
    const key = (list) => JSON.stringify(list.map((c) => [c.type, c.dow, c.durationMin, c.intensity || null, c.fromDate || null]).sort());
    const sameWeekly = key(weekly) === key(current);
    const list = singles.read(sameWeekly ? current : weekly);
    if (!list) return;   // the field that is wrong is marked
    const changed = JSON.stringify(list) !== JSON.stringify(stored.filter(isSingle));
    const sameWhere = where.node.hidden || where.value() === (plan.strengthOnClubDays !== false);
    closeSheet();
    saveCommitments(plan, event, [...(sameWeekly ? current : weekly), ...list], {
      onlySingles: sameWeekly && sameWhere && changed, strengthOnClubDays: where.node.hidden ? undefined : where.value(),
    });
  } }, [icon('check'), t('plans.applyAndCalc')]);

  openSheet({ title: t('plans.fixedCommitments'), body, footer });
}

/** Week check (R3): collisions of the current week + transparent prioritisation. */
function triageCard(plan) {
  const tri = weekTriage(plan.units || [], todayStr(), plan.startDate);   // the plan week, see triage.weekUnits
  if (!tri.collisions.length) return null;
  const items = tri.collisions.slice(0, 4).map((c) => el('div', { style: { padding: '6px 0 4px', borderTop: '1px solid var(--border)' } }, [
    el('div', { style: { fontWeight: '650', fontSize: '.82rem' }, text: c.text }),
    el('div', { class: 'muted', style: { fontSize: '.78rem', marginTop: '2px' } }, [
      el('span', { html: iconSvg('arrowRight'), style: { display: 'inline-block', width: '13px', color: 'var(--accent-text)', verticalAlign: '-2px' } }),
      ' ' + c.suggest,
    ]),
  ]));
  return el('div', { class: 'card mt-2', style: { borderLeft: '4px solid #e8a13a' } }, [
    el('div', { class: 'row gap-2', style: { alignItems: 'center', marginBottom: '2px' } }, [
      el('span', { html: iconSvg('activity'), style: { color: '#e8a13a', width: '18px', flex: '0 0 auto' } }),
      el('div', { class: 'card__title', style: { fontSize: '.92rem' }, text: tp('plans.weekCheck', tri.collisions.length) }),
    ]),
    el('div', { class: 'muted', style: { fontSize: '.76rem', marginBottom: '2px' }, text: t('plans.triagePriority') }),
    ...items,
  ]);
}

/** Overview card of the fixed appointments with "Adjust". */
function commitmentsCard(plan, event) {
  const commitments = planCommitments(plan);
  return el('div', { class: 'card card--flat mt-2 row row--between', style: { alignItems: 'center', gap: '10px' } }, [
    el('div', { class: 'row gap-2', style: { alignItems: 'flex-start' } }, [
      el('span', { html: iconSvg('calendar'), style: { color: 'var(--accent-text)', width: '18px', flex: '0 0 auto', marginTop: '2px' } }),
      el('div', {}, [
        el('div', { style: { fontWeight: '700', fontSize: '.86rem' }, text: t('plans.fixedCommitments') }),
        el('div', { class: 'muted', style: { fontSize: '.8rem' }, text: commitmentsSummary(commitments) }),
      ]),
    ]),
    el('button', { class: 'btn btn--ghost', style: { fontSize: '.8rem', flex: '0 0 auto' }, onclick: () => openCommitmentsEditor(plan, event) }, [icon('edit'), commitments.length ? t('plans.adjust') : t('plans.commitEnter')]),
  ]);
}

/** Save fixed appointments and recalculate the plan from today. Past and completed sessions are retained.
    `onlySingles`: only single appointments changed – a plan with today's volume is adjusted in the weeks they
    affect (appointments.js), an older one is recalculated as a whole. */
function saveCommitments(plan, event, commitments, { onlySingles = false, strengthOnClubDays } = {}) {
  const now = store.find('plans', plan.id) || plan;
  if (onlySingles && now.gen >= PLAN_GEN_VOLUME) {
    toast(tp('plans.weeksAdjusted', saveAppointments(now.id, event, commitments)), 'good', 4000);
  } else {
    updatePlanFromToday(now, event, { commitments, strengthOnClubDays });
    toast(t('plans.commitsSaved'), 'good');
  }
  goOrRefresh(`#/plan/${event.id}`);
}

function planUnitRow(u) {
  const meta = u.time ? [u.time] : [];
  const dur = u.targetDurationMin ?? u.dur ?? null;   // Programmes from older versions: `dur`
  if (u.targetDistanceKm) meta.push(fmtKmAuto(u.targetDistanceKm));
  if (dur && !u.targetDistanceKm) meta.push(`${dur} min`);
  if (u.targetPaceSecPerKm) meta.push(fmtPace(u.targetPaceSecPerKm));
  const eff = effectiveStatus(u);
  const missedTxt = (eff === 'verpasst' && u.missedReason && MISSED_REASON_LABEL[u.missedReason]) ? ` · ${MISSED_REASON_LABEL[u.missedReason]}` : '';
  const tag = ['ueberfaellig', 'verpasst', 'verschoben'].includes(eff)
    ? el('span', { class: `chip chip--${eff === 'verpasst' ? 'bad' : 'warn'}`, style: { fontSize: '0.62rem', marginLeft: '6px' }, text: STATUS_META[eff].label + missedTxt })
    : null;
  return el('a', {
    class: `cal-unit ${eff === 'erledigt' ? 'cal-unit--done' : ''} ${eff === 'verpasst' ? 'cal-unit--missed' : ''} ${eff === 'ueberfaellig' ? 'cal-unit--overdue' : ''}`,
    href: `#/session/${u.id}`,
  }, [
    typeIcon(u.type, 'type-icon--sm'),
    el('div', { class: 'cal-unit__body' }, [
      el('div', { class: 'cal-unit__title' }, [localizeUnits(u.title), tag]),
      el('div', { class: 'cal-unit__meta', text: `${fmtDate(u.date)}${meta.length ? ' · ' + meta.join(' · ') : ''}` }),
    ]),
    el('span', { class: 'list-item__chev', html: iconSvg('chevronRight') }),
  ]);
}

function phaseTimeline(plan, currentWeek) {
  const wrap = el('div', { class: 'row', style: { gap: '3px', marginTop: '4px' } });
  if (!Array.isArray(plan.phases)) return wrap;
  plan.phases.forEach((p) => {
    const span = p.endWeek - p.startWeek + 1;
    const active = currentWeek >= p.startWeek && currentWeek <= p.endWeek;
    wrap.appendChild(el('div', {
      style: { flex: String(span), textAlign: 'center' },
    }, [
      el('div', { style: { height: '8px', borderRadius: '4px', background: p.color, opacity: active ? '1' : '0.4' } }),
      el('div', { class: 'dim', style: { fontSize: '0.64rem', marginTop: '4px', fontWeight: active ? '700' : '500', color: active ? p.color : 'var(--text-3)' }, text: phaseName(plan, p) }),
    ]));
  });
  return wrap;
}


function stat(val, label) {
  return el('div', { class: 'stat' }, [
    el('div', { class: 'stat__val num', text: val }),
    el('div', { class: 'stat__label', text: label }),
  ]);
}

/** "Recalculate plan from today": race plans via the setup (with level and
    run days), programmes directly. In both cases everything before today stays unchanged. */
async function regenerate(plan, event) {
  if (plan.kind === 'program' || (event && event.kind === 'program')) {
    const ok = await confirmDialog({
      title: t('plans.regenProgramTitle'),
      message: t('plans.regenProgramText'),
      confirmLabel: t('plans.recalc'),
    });
    if (!ok) return;
    const fresh = buildProgramUnits(
      { programType: plan.programType || event.programType, weeks: plan.weeks, daysPerWeek: plan.daysPerWeek },
      plan.id, plan.startDate,
    );
    store.patch('plans', plan.id, { units: mergeFromDate(plan.units || [], fresh, todayStr()), generated: true });
    toast(t('plans.regenProgramDone'), 'good');
    goOrRefresh(`#/plan/${event.id}`);
    return;
  }
  if (!event) return;
  openPlanSetup(event, { plan });
}

/** Recalculate only a single week (#10) – e.g. after the season start in the middle of the plan.
    In the current week everything before today stays unchanged. */
async function regenerateWeek(plan, event, week) {
  if (refuseNewer(store.find('plans', plan.id) || plan)) return;
  const ws = addDays(plan.startDate, (week - 1) * 7);
  const we = addDays(ws, 6);
  const today = todayStr();
  const from = today > ws ? today : ws;
  const all = (store.find('plans', plan.id).units) || [];
  const inWeek = all.filter((u) => u.date >= ws && u.date <= we);
  const doneCount = inWeek.filter((u) => u.status === 'erledigt').length;
  const ok = await confirmDialog({
    title: t('plans.regenWeekTitle', { week }),
    message: [
      from > ws ? t('plans.regenWeekFreshFromToday') : t('plans.regenWeekFresh'),
      doneCount ? tp('plans.regenWeekKept', doneCount) : '',
      t('plans.regenWeekLost'),
    ].filter(Boolean).join(' '),
    confirmLabel: t('plans.recalc'), danger: true,
  });
  if (!ok) return;
  const fresh = buildWeekUnits(plan, event, store.profile(), week, { coveredFixed: coveredFixed(store.get('plans'), plan.id) });
  const others = all.filter((u) => u.date < ws || u.date > we);
  // This week only: the dialog said that moves and manual changes of the week are replaced.
  const units = [...others, ...mergeFromDate(inWeek, fresh, from, { keepOwn: false })].sort((a, b) => a.date.localeCompare(b.date));
  store.patch('plans', plan.id, { units });
  toast(t('plans.regenWeekDone', { week }), 'good');
  goOrRefresh(`#/plan/${event.id}`);
}
