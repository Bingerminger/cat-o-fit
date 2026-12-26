/* =========================================================================
   appointments.js — what a changed single appointment does to a run plan (since 4.4).

   Matches get moved and cancelled. The plan then changes only in the weeks the
   appointment affects: the generator builds the plan with the appointments as they
   were and as they are now, and only the weeks that differ are taken over. The other
   weeks keep every session – recalculating from today would start the volume anew.
   ========================================================================= */

import * as store from './storage.js';
import { addDays, todayStr, confirmDialog, toast } from './ui.js';
import { generatePlanUnits, coveredFixed, planCommitments, planTooNew } from './plangen.js';
import { mergeFromDate } from './planflow.js';

import { t, tp } from './i18n.js';

const shape = (u) => JSON.stringify([u.date, u.type, u.title, u.targetDistanceKm, u.targetDurationMin, u.time, u.intervals]);

/**
 * The sessions of `plan` after its commitments changed from `before` to what it holds now. Past days, done and
 * missed sessions and the person's own changes stay (planflow.mergeFromDate). Pure.
 * @returns {{units:object[], weeks:number[], runs:number[]}} `weeks`: plan weeks that change; `runs`: those among
 *   them in which more than the appointment itself changes
 */
export function unitsAfterChange(plan, event, before, { today, profile = {}, covered = new Set() } = {}) {
  const build = (commitments) => generatePlanUnits({ ...plan, commitments }, event, profile, { coveredFixed: covered });
  const old = build(before), fresh = build(planCommitments(plan));
  const weeks = [], runs = [], spans = [];
  for (let w = 1; w <= plan.weeks; w++) {
    const from = addDays(plan.startDate, (w - 1) * 7), to = addDays(from, 6);
    const text = (list, all) => list.filter((u) => u.date >= from && u.date <= to && u.date >= today && (all || !u.fixed)).map(shape).join();
    if (text(old, true) === text(fresh, true)) continue;
    weeks.push(w);
    spans.push([from, to]);
    if (text(old) !== text(fresh)) runs.push(w);
  }
  const changes = (u) => spans.some(([from, to]) => u.date >= from && u.date <= to);
  const units = [
    ...(plan.units || []).filter((u) => !changes(u)),
    ...mergeFromDate(plan.units || [], fresh, today).filter(changes),
  ].sort((a, b) => a.date.localeCompare(b.date));
  return { units, weeks, runs };
}

/** unitsAfterChange for a stored plan. */
function afterChange(plan, event, before) {
  return unitsAfterChange(plan, event, before, {
    today: todayStr(), profile: store.profile(), covered: coveredFixed(store.get('plans'), plan.id),
  });
}

/** Stores new single appointments of a plan and adjusts the weeks they affect. Returns how many. */
export function saveAppointments(planId, event, commitments) {
  const plan = store.find('plans', planId);
  const { units, weeks } = afterChange({ ...plan, commitments }, event, planCommitments(plan));
  store.patch('plans', planId, { commitments, units });
  return weeks.length;
}

/**
 * After a session of a single appointment was moved or deleted (unit-actions.js, which keeps the appointment itself
 * in step): offers to arrange the plan around it – never silently. `before`: the plan's `{ units, commitments }`
 * until then. Resolves to true when the plan was adjusted (the message with "Undo" is shown here).
 */
export async function offerAdjustment(planId, before, redraw = () => {}) {
  const plan = store.find('plans', planId);
  const event = plan && store.find('events', plan.eventId);
  if (!before || !event || planTooNew(plan)) return false;
  const { runs } = afterChange(plan, event, before.commitments);
  if (!runs.length) return false;
  if (!(await confirmDialog({
    title: t('plans.adjustTitle'), message: tp('plans.adjustText', runs.length), confirmLabel: t('plans.adjustNow'), cancelLabel: t('plans.adjustKeep'),
  }))) return false;
  // From the plan as it is now: another device may have changed it while the question was open.
  const now = store.find('plans', planId);
  if (!now) return false;
  store.patch('plans', planId, { units: afterChange(now, event, before.commitments).units });
  toast(tp('plans.weeksAdjusted', runs.length), 'good', 6000, {
    label: t('common.undo'), onClick: () => { store.patch('plans', planId, before); redraw(); },
  });
  return true;
}
