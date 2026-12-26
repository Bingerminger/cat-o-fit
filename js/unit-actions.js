/* =========================================================================
   unit-actions.js — actions on planned units, without a UI (DOM-free).

   Find, change and complete a unit (from a workout, file import or form),
   link an existing training, find the next free day and the reasons
   for "missed". Used by Today, calendar, plan, workout mode and import;
   session.js passes the names on for older imports.
   ========================================================================= */

import * as store from './storage.js';
import { uid, nowIso, addDays, isoDow } from './ui.js';
import { isSingle } from './commitments.js';
import { sessionWeather } from './heat.js';

import { t } from './i18n.js';

export function findUnit(id) {
  for (const plan of store.get('plans')) {
    const unit = (plan.units || []).find((u) => u.id === id);
    if (unit) return { plan, unit };
  }
  return null;
}
/** The single appointment (with a date, since 4.4) behind a planned session, or null. */
export function singleAppointment(plan, unit) {
  const c = unit && unit.fixed && ((plan && plan.commitments) || []).find((x) => x.id === unit.commitmentId);
  return isSingle(c) ? c : null;
}

/** Does the plan itself place an appointment on this day? Not outside its time span, on race day or on a season race. */
const placedOn = (plan, date) => date >= plan.startDate && date < plan.endDate && !(plan.sideRaces || []).some((r) => r.date === date);

/** The plan's commitments after the session of a single appointment changed: the appointment goes along – otherwise
    the next recalculation would put it back as it was. null: nothing to carry over. `patch` null: the session was
    deleted, the appointment is off. */
function commitmentsAfter(plan, unit, patch) {
  const c = singleAppointment(plan, unit);
  if (!c) return null;
  if (!patch) return plan.commitments.filter((x) => x !== c);
  const next = {
    ...c, date: patch.date || c.date, time: 'time' in patch ? patch.time : c.time, label: patch.title ?? c.label,
    durationMin: patch.targetDurationMin ?? c.durationMin, desc: patch.description ?? c.desc,
  };
  next.dow = isoDow(next.date);
  return ['date', 'time', 'label', 'durationMin', 'desc'].some((k) => next[k] !== c[k]) ? plan.commitments.map((x) => (x === c ? next : x)) : null;
}

/** Changes a planned session. When a single appointment moves with it, returns what the plan held before
    (`{ units, commitments }`, for appointments.offerAdjustment), otherwise null. */
export function saveUnitPatch(planId, unitId, patch) {
  const plan = store.find('plans', planId);
  if (!plan) return null;
  const unit = (plan.units || []).find((u) => u.id === unitId);
  const commitments = commitmentsAfter(plan, unit, patch);
  // The appointment itself is on the new day – its session is not a "moved" one. Except where the plan has no place
  // for it: there the session has to stay the person's own, or the next recalculation would drop it silently.
  const own = commitments && 'movedFrom' in patch && placedOn(plan, patch.date || unit.date) ? { ...patch, movedFrom: null } : patch;
  const units = (plan.units || []).map((u) => (u.id === unitId ? { ...u, ...own } : u));
  store.patch('plans', plan.id, commitments ? { units, commitments } : { units });
  return commitments && patch.date && patch.date !== unit.date ? { units: plan.units, commitments: plan.commitments } : null;
}

/** Deletes a planned session; the return value as for saveUnitPatch. */
export function removeUnit(planId, unitId) {
  const plan = store.find('plans', planId);
  if (!plan) return null;
  const commitments = commitmentsAfter(plan, (plan.units || []).find((u) => u.id === unitId), null);
  const units = (plan.units || []).filter((u) => u.id !== unitId);
  store.patch('plans', plan.id, commitments ? { units, commitments } : { units });
  return commitments ? { units: plan.units, commitments: plan.commitments } : null;
}

/** The goal a performed session belongs to: a side race (B/C, since 4.2) to its own race, every other
    session to the plan's goal. */
function goalOf(plan, unit) {
  return (unit && unit.sideRace && unit.eventId) || plan.eventId || null;
}

/** Creates a performed session from a planned unit. */
export function completeUnit(plan, unit, data) {
  const session = {
    id: uid('ses'),
    plannedId: unit.id,
    eventId: goalOf(plan, unit),
    date: unit.date,
    type: unit.type,
    title: unit.title,
    intensity: unit.intensity ?? null,  // Football intensity for load/hard day (#5)
    distanceKm: data.distanceKm ?? null,
    durationSec: data.durationSec ?? null,
    // Target duration of the unit: if the logged duration is missing, the load uses it
    // instead of the flat 30 min (90 min of football would otherwise count like 30).
    plannedDurationMin: Number(unit.targetDurationMin) > 0 ? Number(unit.targetDurationMin) : null,
    paceSecPerKm: data.paceSecPerKm ?? (data.distanceKm && data.durationSec ? Math.round(data.durationSec / data.distanceKm) : null),
    avgHr: data.avgHr ?? null,
    maxHr: data.maxHr ?? null,
    rpe: data.rpe ?? null,
    feeling: data.feeling ?? null,
    timeInZones: data.timeInZones ?? null,
    splits: data.splits ?? [],
    splitsMi: data.splitsMi ?? [],
    // From file or watch (otherwise they would get lost when assigning to the planned unit):
    // calories, elevation gain, route – and the sets from workout mode.
    kcal: data.kcal ?? null,
    ascentM: data.ascentM ?? null,
    route: data.route ?? null,
    // Indoors / air temperature during the session (since 4.2) – only when known.
    ...sessionWeather(data),
    strengthSets: Array.isArray(data.strengthSets) && data.strengthSets.length ? data.strengthSets : null,
    source: data.source || 'manual',
    notes: data.notes || '',
    createdAt: nowIso(), updatedAt: nowIso(),
  };
  store.upsert('sessions', session);
  saveUnitPatch(plan.id, unit.id, { status: 'erledigt', executedSessionId: session.id });
  // Count the exercises selected for the unit as used (usage counter).
  if (Array.isArray(unit.exerciseIds) && unit.exerciseIds.length) store.bumpExerciseUsage(unit.exerciseIds);
  return session;
}

/** Links an already logged (e.g. imported) training to a planned unit:
    unit done, the session carries the plan reference. No second session. */
export function linkSession(plan, unit, session) {
  store.patch('sessions', session.id, {
    plannedId: unit.id, eventId: goalOf(plan, unit), matchDismissed: null,
    plannedDurationMin: Number(unit.targetDurationMin) > 0 ? Number(unit.targetDurationMin) : (session.plannedDurationMin ?? null),
  });
  saveUnitPatch(plan.id, unit.id, { status: 'erledigt', executedSessionId: session.id });
}

/** First day from `from` (at most 14 days) on which the plan has no other open unit. */
export function nextFreeDay(units, unitId, from, maxDays = 14) {
  for (let i = 0; i < maxDays; i++) {
    const d = addDays(from, i);
    const busy = (units || []).some((u) => u.id !== unitId && u.date === d && u.type !== 'rest' && u.status !== 'verpasst');
    if (!busy) return d;
  }
  return null;
}

export const MISSED_REASONS = [
  { key: 'time', emoji: '⏰', get label() { return t('unitActions.missedReasons.time'); } },
  { key: 'sick', emoji: '🤒', get label() { return t('unitActions.missedReasons.sick'); } },
  { key: 'injured', emoji: '🩹', get label() { return t('unitActions.missedReasons.injured'); } },
  { key: 'other', emoji: '🤷', get label() { return t('unitActions.missedReasons.other'); } },
];
/** Base label for a missedReason key (for display). */
export const MISSED_REASON_LABEL = Object.defineProperties({}, Object.fromEntries(MISSED_REASONS.map((r) => [r.key, { enumerable: true, get: () => r.label }])));
