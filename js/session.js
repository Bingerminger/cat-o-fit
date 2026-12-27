/* =========================================================================
   session.js — training session view with three states:
     planned (target + "Start workout") · evaluation (target vs. actual) · rest day.
   Also exports the session mutations used by the workout mode.
   ========================================================================= */

import * as store from './storage.js';
import {
  el, icon, iconSvg, uid, nowIso, navigate, typeMeta, typeIcon, fmtKm, fmtPace,
  fmtPaceRange, fmtDuration, fmtDate, fmtDateLong, todayStr, parseHms,
  sectionHead, toast, confirmDialog, openSheet, closeSheet, field, input, textarea,
  select, FEELINGS, segmented, TYPE_OPTIONS, effectiveStatus, STATUS_META, isoDow, fmtInt,
  rpeScale, feelingPicker, durationFields, addDays, fmtWeekday,
  refreshView, goOrRefresh,
  fmtDec, fmtNum, fmtMinSec, fmtTemp, fmtElevation, localizeUnits, fmtKmAuto, saveFile, savedFileMessage,
} from './ui.js';
import {
  units, kmToShown, kgToShown, celsiusToShown, shownToCelsius, temperatureUnit, distanceUnit, paceUnit, weightUnit, toInput, fromInput, paceFromInput,
} from './units.js';
import { sessionLoad, sessionRpeInfo, loadMinutes } from './load.js';
import { findUnit, saveUnitPatch, removeUnit, singleAppointment, completeUnit, linkSession, nextFreeDay, MISSED_REASONS } from './unit-actions.js';
import { offerAdjustment } from './appointments.js';
import { setHeader } from './router.js';
import { openIcsSheet } from './ics-export.js';
import { openHealthEntry } from './health.js';
import { weatherForDate, weatherHint, wmo } from './weather.js';
import { powerForZone } from './perftest.js';
import { sessionWeather, sessionHeatPct } from './heat.js';
import { isProtectedDay, PHASE_META } from './cycle.js';
import { suggestOffsetUnit, weekLoad, rescheduleCheck, findPlannedMatch } from './planflow.js';
import { compareToPlan, splitBarPct } from './sollist.js';
import { simulateAdd, simulateMove, impactText } from './whatif.js';
import { exercisesForUnit, openExercise, difficultyLabel, findExercise, categoryMeta } from './exercises.js';
import { fmtSet, volume, exerciseRecords, exerciseKey, newRecords } from './strength.js';
import { newRecordText } from './strength-ui.js';
import { exerciseArt } from './exercise-art.js';
import { programForPlanned, buildShow } from './show-program.js';
import { findWorkout } from './my-library.js';
import { routeMap } from './charts.js';
import { decodePolyline } from './gpx.js';
import { gpxKind, lineKm, sessionGpx } from './gpx-export.js';

import { t, tp } from './i18n.js';

/** Origin of the effort in the load row (without a recorded RPE it is estimated). */
const RPE_SOURCE_TEXT = {
  erfasst: '',
  get herzfrequenz() { return ` (${t('session.rpeFromHr')})`; },
  get typ() { return ` (${t('session.rpeFromType')})`; },
};

// Passed on for existing imports (tests, older modules).
export { findUnit, saveUnitPatch, completeUnit, linkSession, nextFreeDay, MISSED_REASON_LABEL } from './unit-actions.js';

/* ===================== View ===================== */
export function render(view, id) {
  // 1) Planned session?
  const found = findUnit(id);
  // 2) Or a freely logged, completed session?
  const freeSession = !found ? store.find('sessions', id) : null;

  if (!found && !freeSession) {
    setHeader({ title: t('session.unit'), back: true });
    view.appendChild(el('div', { class: 'empty' }, [el('div', { class: 'empty__title', text: t('session.notFound') })]));
    return;
  }

  if (freeSession) return renderEvaluation(view, null, null, freeSession);

  const { plan, unit } = found;
  const executed = unit.executedSessionId ? store.find('sessions', unit.executedSessionId) : null;

  if (unit.type === 'rest') return renderRest(view, unit);
  if (executed || unit.status === 'erledigt') return renderEvaluation(view, plan, unit, executed);
  return renderPlanned(view, plan, unit);
}

/* --------------------------- Planned (target) ----------------------------- */
function renderPlanned(view, plan, unit) {
  const m = typeMeta(unit.type);
  setHeader({
    title: m.label, subtitle: fmtDate(unit.date), back: true,
    actions: [
      { icon: 'edit', label: t('session.edit'), onClick: () => openUnitEditor(plan, unit) },
      { icon: 'download', label: t('session.addToCalendar'), onClick: () => openIcsSheet({ unit, event: store.find('events', plan.eventId) }) },
    ],
  });

  view.appendChild(el('div', { class: 'session-hero' }, [
    typeIcon(unit.type, 'type-icon--lg'),
    el('div', { class: 'session-hero__body' }, [
      el('div', { class: 'session-hero__type', text: m.label }),
      el('div', { class: 'session-hero__title', text: localizeUnits(unit.title) }),
      el('div', { class: 'session-hero__date', text: [fmtDateLong(unit.date), unit.time].filter(Boolean).join(' · ') }),
    ]),
  ]));

  const protectedDay = isProtectedDay(unit.date);
  const eff0 = effectiveStatus(unit);
  const eff = (eff0 === 'ueberfaellig' && protectedDay) ? 'geplant' : eff0;
  const sm = STATUS_META[eff] || STATUS_META.geplant;
  view.appendChild(el('span', { class: `session-status session-status--${sm.cls}`, text: sm.label }));
  if (protectedDay) {
    view.appendChild(el('div', { class: 'card card--flat mt-2 row gap-2', style: { alignItems: 'flex-start', borderLeft: `3px solid ${PHASE_META.menstruation.color}` } }, [
      el('span', { style: { fontSize: '1.1rem' }, text: '🩸' }),
      el('div', { class: 'muted', style: { fontSize: '.86rem' }, text: t('session.protectedDay') }),
    ]));
  } else if (eff === 'ueberfaellig') {
    view.appendChild(el('div', { class: 'card card--flat mt-2 row gap-2', style: { alignItems: 'flex-start' } }, [
      el('span', { html: iconSvg('info'), style: { color: '#f5a623', width: '18px', flex: '0 0 auto' } }),
      el('div', { class: 'muted', style: { fontSize: '.86rem' }, text: t('session.overdue') }),
    ]));
  }

  // Target values
  const targets = [];
  if (unit.targetDistanceKm) targets.push([t('session.distance'), fmtKmAuto(unit.targetDistanceKm)]);
  if (unit.targetDurationMin) targets.push([t('session.duration'), `${unit.targetDurationMin} min`]);
  if (unit.targetPaceSecPerKm) targets.push([t('session.targetPace'), fmtPaceRange(unit.targetPaceSecPerKm, unit.targetPaceMaxSecPerKm)]);
  if (unit.targetHrZone) targets.push([t('session.hrZone'), t('session.zone', { zone: unit.targetHrZone })]);
  // From a performance test (since 4.2), derived when shown: watts for the bike session's zone, the CSS
  // as the reference pace of a swim session.
  const prof = store.profile();
  const watts = typeMeta(unit.type).icon === 'bike' && unit.targetHrZone ? powerForZone(prof.ftpW, unit.targetHrZone) : null;
  if (watts) targets.push([t('session.power'), watts.min ? `${watts.min}–${watts.max} W` : t('session.powerUpTo', { max: watts.max })]);
  if (unit.type === 'swim' && Number(prof.cssSecPer100m) > 0) targets.push([t('session.css'), t('session.cssValue', { pace: fmtMinSec(prof.cssSecPer100m) })]);
  if (targets.length) {
    view.appendChild(el('div', { class: 'target-grid mt-4' },
      targets.map(([l, v]) => el('div', { class: 'target' }, [el('div', { class: 'target__label', text: l }), el('div', { class: 'target__val', text: v })]))));
  }

  if (unit.description) {
    view.appendChild(sectionHead(t('session.description')));
    view.appendChild(el('div', { class: 'card card--flat', text: localizeUnits(unit.description) }));
  }

  // Weather hint for the training day
  const w = weatherForDate(unit.date);
  const wh = w && weatherHint(unit, w);
  if (wh) {
    const color = wh.tone === 'warn' ? '#f5a623' : wh.tone === 'good' ? 'var(--good)' : 'var(--accent)';
    view.appendChild(el('div', { class: 'card card--flat mt-4 row gap-3', style: { alignItems: 'flex-start', borderLeft: `3px solid ${color}` } }, [
      el('span', { style: { fontSize: '1.5rem', lineHeight: '1' }, text: wmo(w.code).emoji }),
      el('div', { class: 'grow' }, [
        el('div', { style: { fontWeight: '650', fontSize: '.9rem' }, text: `${Math.round(celsiusToShown(w.tMin))}–${fmtTemp(w.tMax)} · ${wmo(w.code).label}` }),
        el('div', { class: 'muted', style: { fontSize: '.84rem', marginTop: '2px' }, text: wh.text }),
      ]),
    ]));
  }

  // Matching exercises from the library (only available for strength/mobility/recovery).
  renderUnitExercises(view, plan, unit);

  // Secondary actions in the flow …
  view.appendChild(el('div', { class: 'start-cta row gap-2' }, [
    el('button', { class: 'btn btn--ghost grow', onclick: () => openReschedule(plan, unit) }, [icon('calendar'), t('session.reschedule')]),
    el('button', { class: 'btn btn--ghost grow', onclick: () => markMissed(plan, unit) }, [icon('x'), t('session.markMissed')]),
  ]));
  view.appendChild(el('a', { class: 'btn btn--block mt-4', href: `#/plan/${plan.eventId}`, style: { background: 'transparent', color: 'var(--text-2)' } }, [icon('calendar'), t('session.toPlan')]));

  // … the primary actions in a sticky bar above the tab bar: "Start workout"
  // used to sit 1.8 screens deep behind the description and exercise suggestions (UI-09).
  const isRunnable = typeMeta(unit.type).cat !== 'rest';
  view.appendChild(el('div', { class: 'action-bar' }, [
    isRunnable ? el('button', { class: 'btn btn--primary grow', onclick: () => navigate(`#/workout/${unit.id}`) }, [icon('play'), t('session.start')]) : null,
    el('button', { class: `btn ${isRunnable ? 'btn--soft' : 'btn--primary'} grow`, onclick: () => openLogSheet(plan, unit) }, [icon('check'), t('session.logDone')]),
  ]));
}

/* ---- Exercise suggestions for strength/mobility sessions (sorted by usage) ---- */
function renderUnitExercises(view, plan, unit) {
  const usage = store.exerciseUsage();
  // First what the session description names ("in the plan"), then the suggestions by usage.
  const { named, all: pool } = exercisesForUnit(unit, usage);
  if (!pool.length) return;
  const namedIds = new Set(named.map((e) => e.id));
  const linkedIds = Array.isArray(unit.exerciseIds) ? [...unit.exerciseIds] : [];
  const list = el('div', { class: 'col gap-2' });
  const intro = el('div', { class: 'muted', style: { fontSize: '.82rem', marginBottom: '6px' }, text: named.length ? t('session.exercisesIntroPlan') : t('session.exercisesIntroUsage') });
  // All exercises of the session in one go, with music and announcements (workout-show.js).
  const cta = el('div', { class: 'show-cta-slot' });
  const paintCta = () => {
    cta.innerHTML = '';
    // A workout assigned to the session (catalogue or own, since 4.2) replaces what the text prescribes.
    const assigned = unit.workoutId ? findWorkout(unit.workoutId) : null;
    const current = () => programForPlanned({ ...unit, exerciseIds: [...linkedIds] });
    const prog = current();
    if (prog) {
      const min = Math.max(1, Math.round(buildShow(prog).total / 60));
      cta.appendChild(el('button', { class: 'btn btn--primary btn--block show-cta', type: 'button', onclick: async () => {
        const { openShow } = await import('./workout-show.js');
        openShow(current(), { onFinish: ({ durationSec }) => openLogSheet(plan, unit, null, { durationSec }) });
      } }, [icon('play'), assigned ? t('myLibrary.followWorkout', { title: assigned.title, min }) : t('session.followAlong', { min })]));
    }
    const assign = (id) => { unit.workoutId = id; saveUnitPatch(plan.id, unit.id, { workoutId: id }); paintCta(); };
    cta.appendChild(el('div', { class: 'row gap-2 mt-2', style: { alignItems: 'center', flexWrap: 'wrap' } }, [
      el('span', { class: 'dim grow', style: { fontSize: '.8rem' }, text: assigned ? t('myLibrary.assigned', { title: assigned.title }) : t('myLibrary.assignHint') }),
      el('button', { class: 'btn btn--ghost', type: 'button', style: { fontSize: '.8rem', padding: '4px 10px' },
        onclick: () => import('./my-library-ui.js').then((m) => m.openWorkoutPicker({ current: assigned ? assigned.id : null, onPick: assign })) },
      assigned ? t('myLibrary.change') : t('myLibrary.assign')),
      assigned ? el('button', { class: 'btn btn--ghost', type: 'button', style: { fontSize: '.8rem', padding: '4px 10px' }, onclick: () => assign(null) }, t('myLibrary.unassign')) : null,
    ]));
  };
  // For runs the stretching/strength suggestions are accessories: collapsed, so that the path to
  // the start stays short (UI-09). For strength/mobility they are the content – open.
  if (typeMeta(unit.type).cat === 'run') {
    view.appendChild(el('details', { class: 'unit-exercises mt-4' }, [
      el('summary', { class: 'section-head__title', text: t('session.unitExercisesCount', { n: pool.length }) }),
      intro, cta, list,
    ]));
  } else {
    view.appendChild(sectionHead(t('session.unitExercises')));
    view.appendChild(intro);
    view.appendChild(cta);
    view.appendChild(list);
  }

  const paint = () => {
    list.innerHTML = '';
    paintCta();
    pool.forEach((e) => {
      const on = linkedIds.includes(e.id);
      list.appendChild(el('div', { class: 'card card--flat row gap-2', style: { alignItems: 'center', padding: '8px 10px' } }, [
        el('span', { class: 'ex-thumb', html: exerciseArt(e.art, { color: categoryMeta(e.category).color }) }),
        el('button', { class: 'grow', style: { textAlign: 'left', background: 'none', border: '0', padding: '0', font: 'inherit', color: 'inherit', cursor: 'pointer' }, onclick: () => openExercise(e.id) }, [
          el('div', { style: { fontWeight: '600', fontSize: '.9rem' }, text: e.name }),
          el('div', { class: 'dim', style: { fontSize: '.74rem' }, text: (namedIds.has(e.id) ? `${t('session.inPlan')} · ` : '') + (usage[e.id] ? t('session.usedTimes', { n: usage[e.id] }) : t('session.new')) + ' · ' + difficultyLabel(e.difficulty) }),
        ]),
        el('button', {
          class: 'btn ' + (on ? 'btn--primary' : 'btn--ghost'), style: { padding: '4px 12px', flex: '0 0 auto', minWidth: '46px' },
          title: on ? t('session.selectedTapToRemove') : t('session.addToUnit'),
          onclick: () => {
            const i = linkedIds.indexOf(e.id);
            if (i >= 0) linkedIds.splice(i, 1); else linkedIds.push(e.id);
            saveUnitPatch(plan.id, unit.id, { exerciseIds: [...linkedIds] });
            paint();
          },
        }, [on ? '✓' : '+']),
      ]));
    });
  };
  paint();
}

/* ------------------------------ Rest day --------------------------------- */
function renderRest(view, unit) {
  setHeader({ title: t('sessionTypes.rest.label'), subtitle: fmtDate(unit.date), back: true });
  view.appendChild(el('div', { class: 'empty', style: { paddingTop: '60px' } }, [
    el('div', { class: 'empty__icon', html: iconSvg('moon') }),
    el('div', { class: 'empty__title', text: t('sessionTypes.rest.label') }),
    el('div', { class: 'muted', text: t('session.restText') }),
  ]));
}

/* --------------------------- Evaluation (actual) --------------------------- */
function renderEvaluation(view, plan, unit, ex) {
  const type = ex?.type || unit?.type || 'easy';
  const m = typeMeta(type);
  const date = ex?.date || unit?.date;
  setHeader({
    title: t('session.review'), subtitle: fmtDate(date), back: true,
    // Free sessions (without a plan) can be edited completely – including sport and date – and deleted.
    actions: ex ? [{ icon: 'edit', label: t('session.edit'), onClick: () => (unit ? openLogSheet(plan, unit, ex) : openActivitySheet({ existing: ex })) }] : [],
  });

  view.appendChild(el('div', { class: 'session-hero' }, [
    typeIcon(type, 'type-icon--lg'),
    el('div', { class: 'session-hero__body' }, [
      el('div', { class: 'session-hero__type', text: m.label }),
      el('div', { class: 'session-hero__title', text: localizeUnits(ex?.title || unit?.title || m.label) }),
      el('div', { class: 'session-hero__date', text: fmtDateLong(date) }),
    ]),
  ]));
  view.appendChild(el('span', { class: 'session-status session-status--erledigt', text: t('session.doneBadge') }));

  if (!ex) {
    view.appendChild(el('div', { class: 'card mt-4' }, [
      el('p', { class: 'muted mb-4', text: t('session.noData') }),
      el('button', { class: 'btn btn--primary btn--block', onclick: () => openLogSheet(plan, unit) }, [icon('edit'), t('session.addData')]),
    ]));
    return;
  }

  // Key figures
  const figures = [
    ex.distanceKm != null ? [fmtNum(kmToShown(ex.distanceKm), 1), distanceUnit()] : null,
    ex.durationSec != null ? [fmtDuration(ex.durationSec), t('session.time')] : null,
    ex.paceSecPerKm != null ? [fmtPace(ex.paceSecPerKm), paceUnit()] : null,
    ex.avgHr != null ? [String(ex.avgHr), t('session.avgHrShort')] : null,
  ].filter(Boolean);
  // Four side by side are too narrow for a time like 1:51:38 on a phone: two by two there; three in smaller type.
  view.appendChild(el('div', { class: `stat-grid mt-4${figures.length > 3 ? ' stat-grid--pairs' : ''}` }, figures.map(([val, label]) => bigStat(val, label, figures.length === 3))));

  // Target vs. actual comparison (two-sided for easy sessions, no pace verdict for intervals)
  if (unit) {
    const cmpRes = compareToPlan(unit, ex, { hrZones: store.profile().hrZones || [] });
    const fmtPlan = (r) => (r.key === 'distance' ? fmtKm(r.plan, 1) : r.key === 'duration' ? fmtDuration(r.plan)
      : r.key === 'pace' ? `${fmtPace(r.plan[0])}–${fmtPace(r.plan[1])}` : `Z${r.plan}`);
    const fmtReal = (r) => (r.key === 'distance' ? fmtKm(r.real, 1) : r.key === 'duration' ? fmtDuration(r.real)
      : r.key === 'pace' ? fmtPace(r.real) : `${r.real}`);
    if (cmpRes.rows.length) {
      const hit = cmpRes.hit;
      const title = hit ? t('session.targetHit') : cmpRes.tooFast ? t('session.tooFastEasy') : t('session.offTarget');
      view.appendChild(el('div', { class: `result-banner ${hit ? 'result-banner--hit' : 'result-banner--miss'} mt-4` }, [
        el('span', { html: iconSvg(hit ? 'check' : 'info'), style: { color: hit ? 'var(--good)' : 'var(--warn)', width: '28px' } }),
        el('div', {}, [
          el('div', { style: { fontWeight: '750' }, text: title }),
          el('div', { class: 'muted', style: { fontSize: '0.82rem' }, text: t('session.compareSub') }),
        ]),
      ]));
      view.appendChild(el('div', { class: 'card' }, cmpRes.rows.map((r) => el('div', { class: 'compare' }, [
        el('div', { class: 'compare__label', text: r.label }),
        el('div', { class: 'compare__plan' }, [el('div', { class: 'dim', style: { fontSize: '0.66rem' }, text: t('session.planned') }), el('span', { class: 'compare__val', text: fmtPlan(r) })]),
        el('span', { class: 'compare__arrow', html: iconSvg('arrowRight') }),
        el('div', { class: 'compare__real', style: { color: r.ok ? 'var(--good)' : 'var(--text)' } }, [
          el('div', { class: 'dim', style: { fontSize: '0.66rem' }, text: r.verdict ? `${t('session.actual')} · ${r.verdict}` : t('session.actual') }),
          el('span', { class: 'compare__val', text: fmtReal(r) }),
        ]),
      ]))));
    }
    if (cmpRes.note) {
      view.appendChild(el('div', { class: 'card card--flat mt-2 row gap-2', style: { alignItems: 'flex-start' } }, [
        el('span', { html: iconSvg('info'), style: { color: cmpRes.tooFast ? 'var(--warn)' : 'var(--accent)', width: '18px', flex: '0 0 auto' } }),
        el('div', { class: 'muted', style: { fontSize: '.84rem' }, text: cmpRes.note }),
      ]));
    }
  }

  // Indoors / air temperature and what the form estimate makes of it (heat.js, since 4.2).
  if (ex.indoor === true || ex.tempC != null) {
    const pct = sessionHeatPct(ex);
    const text = ex.indoor === true ? t('session.indoorNote')
      : pct ? t('session.heatNote', { temp: fmtTemp(ex.tempC), pct }) : t('session.tempNote', { temp: fmtTemp(ex.tempC) });
    view.appendChild(el('div', { class: 'card card--flat mt-2 row gap-2', style: { alignItems: 'flex-start' } }, [
      el('span', { html: iconSvg(ex.indoor === true ? 'home' : 'sun'), style: { color: 'var(--accent)', width: '18px', flex: '0 0 auto' } }),
      el('div', { class: 'muted', style: { fontSize: '.84rem' }, text }),
    ]));
  }

  // Time in zones
  if (ex.timeInZones) view.appendChild(zonesCard(ex.timeInZones));

  // Splits
  // Strength: logged sets per exercise (from the workout mode) with volume.
  if (Array.isArray(ex.strengthSets) && ex.strengthSets.length) {
    view.appendChild(sectionHead(t('session.sets')));
    const list = el('div', { class: 'list-card' });
    const all = store.get('sessions');
    ex.strengthSets.forEach((x) => {
      const e = findExercise(x.exerciseId);
      const vol = volume(x.sets);
      // A personal record against the sessions before this one (a first time is none).
      const pr = newRecordText(newRecords(exerciseRecords(all, exerciseKey(x), { beforeDate: ex.date, excludeId: ex.id }), x.sets));
      list.appendChild(el('button', { class: 'list-item', type: 'button', style: { width: '100%', textAlign: 'left' }, onclick: () => e && openExercise(e.id) }, [
        el('div', { class: 'list-item__body' }, [
          // An exercise imported from another app that the library does not know keeps its own name.
          el('div', { class: 'list-item__title', text: e ? e.name : (x.name || x.exerciseId) }),
          el('div', { class: 'list-item__sub', style: { whiteSpace: 'normal' }, text: `${x.sets.map(fmtSet).join(' · ')}${vol ? ` · ${t('session.volumeMoved', { weight: `${fmtInt(kgToShown(vol))} ${weightUnit()}` })}` : ''}` }),
          pr ? el('div', { class: 'list-item__sub', style: { whiteSpace: 'normal', color: 'var(--good-text)', fontWeight: '600' }, text: t('strength.recordInSession', { what: pr }) }) : null,
        ]),
      ]));
    });
    view.appendChild(list);
  }
  // Route from the file – as a line without a map service, plus the elevation profile.
  if (ex.route && ex.route.poly) {
    view.appendChild(sectionHead(t('session.route')));
    view.appendChild(el('div', { class: 'card' }, [
      routeMap(ex.route, { distanceKm: ex.distanceKm, ascentM: ex.ascentM, decode: decodePolyline }),
      el('div', { class: 'dim mt-2', style: { fontSize: '.76rem' }, text: `${ex.ascentM ? `${t('session.ascent', { elevation: fmtElevation(ex.ascentM) })} · ` : ''}${t('session.routeNoMap')}` }),
      gpxSave(ex, localizeUnits(ex.title || unit?.title || m.label)),
    ]));
  }
  if ((ex.splits && ex.splits.length) || (ex.splitsMi && ex.splitsMi.length)) view.appendChild(splitsCard(ex));

  // Load, RPE & feeling – the load points always with their derivation, so that
  // it is visible when the duration was estimated (planned, from the route, flat rate).
  view.appendChild(sectionHead(t('session.loadFeeling')));
  const f = FEELINGS.find((x) => x.key === ex.feeling);
  const lm = loadMinutes(ex);
  const rpeInfo = sessionRpeInfo(ex);
  const loadSrc = { erfasst: '', strecke: ` · ${t('session.loadSrcRoute')}`, geplant: ` · ${t('session.loadSrcPlanned')}`, pauschal: ` · ${t('session.loadSrcFlat')}` }[lm.source];
  view.appendChild(el('div', { class: 'card' }, [
    el('div', { class: 'row row--between' }, [
      el('div', {}, [el('div', { class: 'dim', style: { fontSize: '0.72rem' }, text: t('session.loadPoints') }), el('div', { class: 'num', style: { fontSize: '1.4rem', fontWeight: '800' }, text: fmtInt(sessionLoad(ex)) })]),
      ex.rpe ? el('div', {}, [el('div', { class: 'dim', style: { fontSize: '0.72rem' }, text: 'RPE (1–10)' }), el('div', { class: 'num', style: { fontSize: '1.4rem', fontWeight: '800' }, text: String(ex.rpe) })]) : null,
      f ? el('div', { style: { textAlign: 'right' } }, [el('div', { style: { fontSize: '1.8rem' }, text: f.emoji }), el('div', { class: 'dim', style: { fontSize: '0.72rem' }, text: f.label })]) : null,
    ]),
    el('div', { class: 'dim mt-2', style: { fontSize: '.76rem' }, text: `${t('session.loadFormula', { min: Math.round(lm.min), rpe: fmtDec(Math.round(rpeInfo.rpe * 10) / 10) })}${RPE_SOURCE_TEXT[rpeInfo.source]}${loadSrc}` }),
  ]));

  if (ex.notes) { view.appendChild(sectionHead(t('session.notes'))); view.appendChild(el('div', { class: 'card card--flat', text: ex.notes })); }

  // Quick entry of body values
  view.appendChild(el('button', { class: 'btn btn--soft btn--block mt-6', onclick: () => openHealthEntry({ date }) }, [icon('heart'), t('session.logBody')]));
  if (unit) view.appendChild(el('a', { class: 'btn btn--block mt-2', href: `#/plan/${plan.eventId}`, style: { background: 'transparent', color: 'var(--text-2)' }, text: t('session.toPlan') }));
}

/* ------------------------------ Logging -------------------------------- */
/** Distance field in the person's unit (km or mi), filled from stored kilometres; read back with
    fromInput(…, 'distance', km). */
function distanceInput(km, attrs = {}) {
  const mi = distanceUnit() === 'mi';
  return input({ type: 'number', step: mi ? '0.01' : '0.1', inputmode: 'decimal', value: toInput(km, 'distance'), placeholder: distanceUnit(), ...attrs });
}

function openLogSheet(plan, unit, existing = null, prefill = null) {
  const ex = existing || {};
  // After a continuous session (workout-show.js) the actual duration is already known.
  const pre = !existing && prefill && Number(prefill.durationSec) > 0 ? Number(prefill.durationSec) : 0;
  const storedKm = ex.distanceKm ?? unit?.targetDistanceKm ?? null;
  const distI = distanceInput(storedKm, { min: '0' });
  // New entry: duration prefilled with the planned duration – without a duration every
  // session counted with 30 minutes towards the load (90 min of football thus only a third).
  const plannedMin = !existing && Number(unit?.targetDurationMin) > 0 ? Number(unit.targetDurationMin) : '';
  const dur = durationFields({ min: ex.durationSec ? Math.floor(ex.durationSec / 60) : pre ? Math.floor(pre / 60) : plannedMin, sec: ex.durationSec ? ex.durationSec % 60 : pre ? pre % 60 : '' });
  const { minI, secI } = dur;
  const avgI = input({ type: 'number', min: '30', max: '230', inputmode: 'numeric', value: ex.avgHr ?? '', placeholder: t('session.avgHrShort') });
  const maxI = input({ type: 'number', min: '30', max: '230', inputmode: 'numeric', value: ex.maxHr ?? '', placeholder: t('session.maxHrPlaceholder') });
  const notesI = textarea({ value: ex.notes ?? '', placeholder: t('session.howDidItGo') });

  let rpe = ex.rpe || 0;
  const rpeEl = rpeScale(rpe, (v) => { rpe = v; });
  let feeling = ex.feeling || '';
  const feelRow = feelingPicker(feeling, (v) => { feeling = v; });

  // Logging adapts to the session type: distance only for runs, HR only for
  // run/cross. Duration, effort, feeling and notes apply to all.
  const cat = typeMeta(unit?.type || ex.type || 'other').cat;
  const isRun = cat === 'run';
  const showHr = isRun || cat === 'cross';
  const rows = [];
  if (isRun) rows.push(field(t('session.distanceKm', { unit: distanceUnit() }), distI));
  rows.push(field(t('session.duration'), dur.node));
  if (showHr) rows.push(el('div', { class: 'field__row' }, [field(t('session.avgHr'), avgI), field(t('session.maxHr'), maxI)]));
  rows.push(field(t('session.effortRpe'), rpeEl));
  rows.push(field(t('session.feeling'), feelRow));
  rows.push(field(t('session.notes'), notesI));
  const body = el('div', {}, rows);

  openSheet({
    title: t('session.logUnit'),
    body,
    footer: [
      el('button', { class: 'btn btn--ghost grow', text: t('common.cancel'), onclick: () => closeSheet() }),
      el('button', {
        class: 'btn btn--primary grow', text: t('session.save'),
        onclick: () => {
          // Keep it plausible: no negative values, seconds 0–59, HR 30–230.
          const dist = isRun ? (Math.max(0, fromInput(distI.value, 'distance', storedKm)) || null) : null;
          const durationSec = (Math.max(0, parseInt(minI.value || 0, 10) || 0) * 60 + Math.max(0, Math.min(59, parseInt(secI.value || 0, 10) || 0))) || null;
          const hr = (v) => { const n = parseInt(v, 10); return n >= 30 && n <= 230 ? n : null; };
          const data = {
            distanceKm: dist, durationSec,
            avgHr: hr(avgI.value), maxHr: hr(maxI.value),
            rpe: rpe || null, feeling: feeling || null, notes: notesI.value.trim(),
            timeInZones: ex.timeInZones || null, splits: ex.splits || [], splitsMi: ex.splitsMi || [],
            source: ex.source || 'manual',
          };
          if (existing) {
            store.patch('sessions', existing.id, { ...data, paceSecPerKm: dist && durationSec ? Math.round(durationSec / dist) : null });
          } else {
            completeUnit(plan, unit, data);
          }
          closeSheet();
          toast(t('session.saved'), 'good');
          refreshView();
        },
      }),
    ],
  });
}

/** Sports for free sessions (without rest day and competition special cases). */
/** Stored text (plan titles, descriptions) as a form field shows it – in the person's units – and
    back: an unchanged field keeps the stored text, so opening and saving converts nothing. */
const shownText = (stored) => localizeUnits(stored || '');
const textFromField = (value, stored) => (value.trim() === shownText(stored).trim() ? String(stored || '').trim() : value.trim());

const ACTIVITY_TYPES = TYPE_OPTIONS.filter((o) => !['rest', 'camp'].includes(o.value));
/** Categories with a route. */
const DISTANCE_CATS = new Set(['run', 'bike', 'walk', 'swim']);
const distanceCat = (type) => {
  if (typeMeta(type).cat === 'run') return 'run';
  if (['cross_bike', 'spinning'].includes(type)) return 'bike';
  if (['walk', 'hike'].includes(type)) return 'walk';
  if (type === 'swim') return 'swim';
  return null;
};

/**
 * "Log training" – also without a plan (spontaneous bike ride, run on a rest day, training
 * without a goal). If an open planned session of the same day fits, the workout can
 * be assigned to it (default); otherwise a free session is created, which appears in the
 * calendar and under "Sessions without a plan". Edit/delete with `existing`.
 */
export function openActivitySheet({ date = todayStr(), existing = null } = {}) {
  const ex = existing || {};
  let type = ex.type || 'easy';
  const typeSel = select(ACTIVITY_TYPES, type);
  const dateI = input({ type: 'date', value: ex.date || date });
  const titleI = input({ value: shownText(ex.title), placeholder: t('session.titlePlaceholder') });
  const distI = distanceInput(ex.distanceKm, { min: '0' });
  const dur = durationFields({ min: ex.durationSec ? Math.floor(ex.durationSec / 60) : '', sec: ex.durationSec ? ex.durationSec % 60 : '' });
  const { minI, secI } = dur;
  const avgI = input({ type: 'number', min: '30', max: '230', inputmode: 'numeric', value: ex.avgHr ?? '', placeholder: t('session.avgHrShort') });
  const notesI = textarea({ value: ex.notes ?? '', placeholder: t('session.howDidItGo') });
  // Runs: indoors (treadmill) and the air temperature during the run – the form estimate takes the heat
  // out of the time (heat.js); indoors never (since 4.2).
  const indoorCb = el('input', { type: 'checkbox', checked: ex.indoor === true, 'aria-label': t('session.indoor') });
  const tempI = input({ type: 'number', inputmode: 'decimal', step: '1', value: ex.tempC != null ? Math.round(celsiusToShown(ex.tempC)) : '', placeholder: temperatureUnit(), 'aria-label': t('session.airTemp', { unit: temperatureUnit() }) });
  const weatherRow = el('div', { class: 'field__row' }, [
    field(t('session.airTemp', { unit: temperatureUnit() }), tempI),
    el('label', { class: 'row gap-2', style: { alignItems: 'center', cursor: 'pointer', marginTop: '22px' } }, [indoorCb, el('span', { text: t('session.indoor') })]),
  ]);
  const tempShown = tempI.value;   // left as shown, the stored value stays (no drift through rounding)
  const syncIndoor = () => { tempI.disabled = indoorCb.checked; };
  indoorCb.addEventListener('change', syncIndoor);
  syncIndoor();

  let rpe = ex.rpe || 0;
  const rpeEl = rpeScale(rpe, (v) => { rpe = v; });

  const distField = field(t('session.distanceKm', { unit: distanceUnit() }), distI);
  const matchBox = el('div', {});
  let linkTo = null;
  let linkOn = true;
  const refresh = () => {
    type = typeSel.value;
    distField.hidden = !DISTANCE_CATS.has(distanceCat(type));
    weatherRow.hidden = distanceCat(type) !== 'run';
    matchBox.innerHTML = '';
    linkTo = existing ? null : findPlannedMatch(store.get('plans'), { date: dateI.value, type });
    if (linkTo) {
      const cb = el('input', { type: 'checkbox', checked: linkOn, onchange: (e) => { linkOn = e.target.checked; } });
      matchBox.appendChild(el('label', { class: 'card card--flat row gap-2 mt-2', style: { alignItems: 'center', cursor: 'pointer' } }, [
        cb,
        el('div', { class: 'muted', style: { fontSize: '.84rem' }, text: t('session.linkToPlanned', { title: localizeUnits(linkTo.unit.title) }) }),
      ]));
    }
  };
  typeSel.addEventListener('change', refresh);
  dateI.addEventListener('change', refresh);
  refresh();

  const save = () => {
    if (!dateI.value) { toast(t('session.pickDate'), 'bad'); return; }
    const km = distField.hidden ? null : (Math.max(0, fromInput(distI.value, 'distance', ex.distanceKm)) || null);
    const durationSec = (Math.max(0, parseInt(minI.value || 0, 10) || 0) * 60 + Math.max(0, Math.min(59, parseInt(secI.value || 0, 10) || 0))) || null;
    if (!durationSec && !km) { toast(t('session.needDurationOrDistance'), 'bad'); return; }
    const hr = parseInt(avgI.value, 10);
    const data = {
      distanceKm: km, durationSec,
      paceSecPerKm: km && durationSec && distanceCat(type) === 'run' ? Math.round(durationSec / km) : null,
      avgHr: hr >= 30 && hr <= 230 ? hr : null, rpe: rpe || null, notes: notesI.value.trim(),
    };
    // Weather of a run: kept only when given; on editing an emptied field clears it.
    const weather = weatherRow.hidden ? {} : sessionWeather({
      indoor: indoorCb.checked,
      tempC: String(tempI.value ?? '').trim() === '' ? null
        : (String(tempI.value) === String(tempShown) && ex.tempC != null ? ex.tempC
          : Math.round(shownToCelsius(Number(String(tempI.value).replace(',', '.'))) * 10) / 10),
    });
    Object.assign(data, weather);
    if (existing && !weatherRow.hidden) {
      if (!('indoor' in weather) && existing.indoor != null) data.indoor = null;
      if (!('tempC' in weather) && existing.tempC != null) data.tempC = null;
    }
    if (existing) {
      // On another day the start time from the file is no longer true – the GPX export then goes without times.
      if (existing.route?.start && dateI.value !== existing.date) data.route = { ...existing.route, start: null };
      store.patch('sessions', existing.id, { ...data, type, date: dateI.value, title: textFromField(titleI.value, ex.title) || typeMeta(type).label });
    } else if (linkTo && linkOn) {
      completeUnit(linkTo.plan, linkTo.unit, { ...data, source: 'manual' });
    } else {
      store.upsert('sessions', {
        id: uid('ses'), plannedId: null, eventId: null, date: dateI.value, type,
        title: titleI.value.trim() || typeMeta(type).label, source: 'manual',
        maxHr: null, feeling: null, timeInZones: null, splits: [], ...data,
        createdAt: nowIso(), updatedAt: nowIso(),
      });
    }
    closeSheet();
    toast(existing ? t('session.saved') : t('session.trainingLogged'), 'good');
    refreshView();
  };

  openSheet({
    title: existing ? t('session.editTraining') : t('session.logTraining'),
    body: el('div', {}, [
      el('div', { class: 'field__row' }, [field(t('session.sport'), typeSel), field(t('session.date'), dateI)]),
      field(t('session.titleLabel'), titleI),
      el('div', { class: 'field__row field__row--wide' }, [
        field(t('session.duration'), dur.node),
        distField,
      ]),
      field(t('session.avgHr'), avgI),
      weatherRow,
      field(t('session.effortRpe'), rpeEl),
      field(t('session.notes'), notesI),
      matchBox,
    ]),
    footer: [
      existing ? el('button', { class: 'btn btn--danger', 'aria-label': t('session.delete'), onclick: async () => {
        if (await confirmDialog({ title: t('session.deleteTraining'), message: localizeUnits(existing.title) || typeMeta(existing.type).label, confirmLabel: t('session.delete'), danger: true })) {
          store.remove('sessions', existing.id);
          closeSheet(); toast(t('session.deleted')); goOrRefresh('#/calendar');
        }
      } }, icon('trash')) : null,
      el('button', { class: 'btn btn--ghost grow', text: t('common.cancel'), onclick: () => closeSheet() }),
      el('button', { class: 'btn btn--primary grow', text: t('session.save'), onclick: save }),
    ],
  });
}

export function openReschedule(plan, unit) {
  const dateI = input({ type: 'date', value: unit.date });
  // A moved match often starts at another time as well.
  const timeI = singleAppointment(store.find('plans', plan.id), unit) ? input({ type: 'time', value: unit.time || '' }) : null;
  const warnBox = el('div', {});
  // Non-blocking hint: double load / hard session without a recovery day (#3)
  const refresh = () => {
    warnBox.innerHTML = '';
    if (!dateI.value || dateI.value === unit.date) return;
    const units = (store.find('plans', plan.id) || {}).units || [];
    const { sameDay, hardNeighbor } = rescheduleCheck(units, unit.id, dateI.value);
    const hints = [];
    if (sameDay) hints.push(t('session.sameDayHint', { title: localizeUnits(sameDay.title) }));
    if (hardNeighbor) hints.push(hardNeighbor.dir === 'prev' ? t('session.hardBefore', { title: localizeUnits(hardNeighbor.unit.title) }) : t('session.hardAfter', { title: localizeUnits(hardNeighbor.unit.title) }));
    hints.forEach((hint) => warnBox.appendChild(el('div', { class: 'card card--flat row gap-2 mt-2', style: { alignItems: 'flex-start' } }, [
      el('span', { html: iconSvg('info'), style: { color: 'var(--warn-text)', width: '18px', flex: '0 0 auto' } }),
      el('div', { class: 'muted', style: { fontSize: '.82rem' }, text: hint }),
    ])));
    // What-if (R3): effect on the target week before moving.
    // Also show it at equal weekly load when a new hard follow-up day arises.
    const mv = simulateMove(units, unit.id, dateI.value);
    if (mv && mv.target && (mv.target.deltaLoad !== 0 || mv.target.level !== 'ok')) warnBox.appendChild(el('div', { class: 'card card--flat row gap-2 mt-2', style: { alignItems: 'flex-start' } }, [
      el('span', { html: iconSvg('activity'), style: { color: mv.target.level === 'hoch' ? 'var(--warn)' : 'var(--accent)', width: '18px', flex: '0 0 auto' } }),
      el('div', { class: 'muted', style: { fontSize: '.82rem' }, text: t('session.impact', { text: impactText(mv.target) }) }),
    ]));
  };
  dateI.addEventListener('change', refresh);
  // Quick pick for the most common case – previously only the date dialog (UI-29).
  const today = todayStr();
  const planUnits = (store.find('plans', plan.id) || {}).units || [];
  const free = nextFreeDay(planUnits, unit.id, addDays(today, 1));
  const quick = [
    { label: t('session.tomorrow'), date: addDays(today, 1) },
    { label: t('session.dayAfterTomorrow'), date: addDays(today, 2) },
    free ? { label: t('session.nextFreeDay', { day: fmtWeekday(free) }), date: free } : null,
  ].filter((q) => q && q.date !== unit.date);
  const chips = el('div', { class: 'row wrap gap-2 mb-3', role: 'group', 'aria-label': t('session.quickPick') }, quick.map((q) => el('button', {
    class: 'chip chip--accent chip--btn', type: 'button', text: q.label,
    onclick: () => { dateI.value = q.date; refresh(); },
  })));
  openSheet({
    title: t('session.rescheduleTitle'),
    body: el('div', {}, [chips, field(t('session.newDate'), dateI), timeI ? field(t('plans.singleTime'), timeI) : null, warnBox]),
    footer: [
      el('button', { class: 'btn btn--ghost grow', text: t('common.cancel'), onclick: () => closeSheet() }),
      // IMPORTANT: The status stays "geplant" – the session still takes place, just on
      // a different day. The move is remembered by `movedFrom` (display chip).
      // A status "verschoben" would make the session drop out of weekly load, goal triage,
      // what-if and recovery suggestions.
      el('button', { class: 'btn btn--primary grow', text: t('session.reschedule'), onclick: async () => {
        const before = saveUnitPatch(plan.id, unit.id, {
          date: dateI.value, dow: isoDow(dateI.value), status: unit.status === 'erledigt' ? 'erledigt' : 'geplant',
          movedFrom: unit.movedFrom || unit.date, ...(timeI ? { time: timeI.value || null } : {}),
        });
        closeSheet();
        refreshView();
        // The plan may arrange itself around a moved appointment – asked, never silently.
        if (await offerAdjustment(plan.id, before, refreshView)) refreshView();
        else toast(t('session.rescheduled'), 'good');
      } }),
    ],
  });
}

function markMissed(plan, unit) {
  const list = el('div', { class: 'col gap-2' });
  MISSED_REASONS.forEach((r) => list.appendChild(el('button', {
    class: 'btn btn--ghost btn--block', style: { justifyContent: 'flex-start', gap: '10px' },
    onclick: () => {
      saveUnitPatch(plan.id, unit.id, { status: 'verpasst', missedReason: r.key });
      closeSheet();
      toast(t('session.markedMissed'));
      navigate(`#/plan/${plan.eventId}`);
    },
  }, [el('span', { style: { fontSize: '1.2rem' }, text: r.emoji }), r.label])));
  openSheet({
    title: t('session.whyMissed'),
    body: el('div', {}, [
      el('p', { class: 'muted mb-3', style: { fontSize: '.84rem' }, text: t('session.missedHint', { title: localizeUnits(unit.title) }) }),
      list,
    ]),
  });
}

const PACE_KEY_BY_TYPE = { easy: 'easy', long: 'long', tempo: 'threshold', interval: 'vo2', recovery: 'recovery', race: 'race_hm' };
function defaultTargets(type) {
  const z = (store.profile().paceZones || {})[PACE_KEY_BY_TYPE[type]];
  return { pace: z ? z.min : null, hrZone: z ? z.hrZone : null };
}
function parsePaceInput(v) {
  if (v == null || v === '') return null;
  v = String(v).trim();
  if (v.includes(':')) { const [m, s] = v.split(':').map(Number); return (m * 60 + (s || 0)) || null; }
  return parseInt(v) || null;
}

function openUnitEditor(plan, unit) { unitFormSheet(plan, unit, false); }

/** Creates a new planned session for a date (plan/calendar). */
export function openUnitCreator(plan, dateStr) {
  const tpl = {
    id: uid('u'), planId: plan.id, eventId: plan.eventId, date: dateStr || todayStr(),
    type: 'easy', title: typeMeta('easy').label, status: 'geplant', executedSessionId: null, manual: true,
    targetDistanceKm: null, targetDurationMin: null, targetPaceSecPerKm: null,
    targetPaceMaxSecPerKm: null, targetHrZone: null, description: '', intervals: null,
  };
  unitFormSheet(plan, tpl, true);
}

/** Shared form for creating/editing a planned session. */
function unitFormSheet(plan, unit, isNew) {
  let type = unit.type || 'easy';
  const titleI = input({ value: shownText(unit.title) });
  const dateI = input({ type: 'date', value: unit.date });
  const distI = distanceInput(unit.targetDistanceKm);
  const durI = input({ type: 'number', inputmode: 'numeric', value: unit.targetDurationMin ?? '', placeholder: 'min' });
  // Pace typed per km or per mile (fmtPace shows it in the person's unit), stored per km.
  const paceI = input({ value: unit.targetPaceSecPerKm ? fmtPace(unit.targetPaceSecPerKm) : '', placeholder: t('session.pacePlaceholder', { example: fmtPace(330) }) });
  const hrSel = select([{ value: '', label: t('session.noneOption') }, ...[1, 2, 3, 4, 5].map((z) => ({ value: String(z), label: t('session.zone', { zone: z }) }))], unit.targetHrZone ? String(unit.targetHrZone) : '');
  const descI = textarea({ value: shownText(unit.description) });

  const iv = unit.intervals || {};
  const roundsI = input({ type: 'number', inputmode: 'numeric', value: iv.rounds ?? '', placeholder: t('session.roundsPlaceholder') });
  const workI = input({ type: 'number', inputmode: 'numeric', value: iv.workSec ? Math.round(iv.workSec) : '', placeholder: t('session.secShort') });
  const restI = input({ type: 'number', inputmode: 'numeric', value: iv.restSec ? Math.round(iv.restSec) : '', placeholder: t('session.secShort') });
  const intervalBox = el('div', { class: 'card card--flat', hidden: !['interval', 'tempo'].includes(type) }, [
    el('div', { class: 'field__label', text: t('session.intervalStructure') }),
    el('div', { class: 'field__row' }, [field(t('session.rounds'), roundsI), field(t('session.workSec'), workI), field(t('session.restSec'), restI)]),
  ]);
  const drinkI = input({ type: 'number', inputmode: 'numeric', value: unit.drinkIntervalMin ?? '', placeholder: t('session.drinkPlaceholder') });

  // What-if (R3): live preview of the weekly effect when creating.
  const whatIfBox = el('div', {});
  const refreshWhatIf = () => {
    if (!isNew) return;
    whatIfBox.innerHTML = '';
    const draft = { ...unit, type, date: dateI.value, targetDistanceKm: fromInput(distI.value, 'distance', unit.targetDistanceKm) || null, targetDurationMin: parseInt(durI.value) || null };
    const sim = simulateAdd((store.find('plans', plan.id) || {}).units || [], draft);
    if (!sim) return;
    whatIfBox.appendChild(el('div', { class: 'card card--flat row gap-2', style: { alignItems: 'flex-start' } }, [
      el('span', { html: iconSvg('activity'), style: { color: sim.level === 'hoch' ? 'var(--warn)' : 'var(--accent)', width: '18px', flex: '0 0 auto' } }),
      el('div', { class: 'muted', style: { fontSize: '.82rem' }, text: t('session.impact', { text: impactText(sim) }) }),
    ]));
  };
  dateI.addEventListener('change', refreshWhatIf);
  distI.addEventListener('input', refreshWhatIf);
  durI.addEventListener('input', refreshWhatIf);

  const typeSel = select(TYPE_OPTIONS, type, {
    onchange: (e) => {
      const prevLabel = typeMeta(type).label;
      type = e.target.value;
      intervalBox.hidden = !['interval', 'tempo'].includes(type);
      const d = defaultTargets(type);
      if (!paceI.value && d.pace) paceI.value = fmtPace(d.pace);
      if (!hrSel.value && d.hrZone) hrSel.value = String(d.hrZone);
      if (!titleI.value.trim() || titleI.value.trim() === prevLabel) titleI.value = typeMeta(type).label;
      refreshWhatIf();
    },
  });

  const save = async () => {
    // Typed per km or per mile, stored per km; an unchanged pace keeps its stored range.
    const paceSec = paceFromInput(parsePaceInput(paceI.value), unit.targetPaceSecPerKm);
    const samePace = paceSec && paceSec === unit.targetPaceSecPerKm && unit.targetPaceMaxSecPerKm;
    const fields = {
      type, title: textFromField(titleI.value, unit.title) || typeMeta(type).label, date: dateI.value, dow: isoDow(dateI.value),
      targetDistanceKm: fromInput(distI.value, 'distance', unit.targetDistanceKm) || null,
      targetDurationMin: parseInt(durI.value) || null,
      targetPaceSecPerKm: paceSec,
      targetPaceMaxSecPerKm: paceSec ? (samePace ? unit.targetPaceMaxSecPerKm : paceSec + 10) : null,
      targetHrZone: hrSel.value ? parseInt(hrSel.value) : null,
      description: textFromField(descI.value, unit.description),
      intervals: ['interval', 'tempo'].includes(type) && roundsI.value
        ? { rounds: parseInt(roundsI.value), workSec: parseInt(workI.value) || 180, restSec: parseInt(restI.value) || 90 }
        : null,
      drinkIntervalMin: drinkI.value === '' ? null : Math.max(0, parseInt(drinkI.value) || 0),
    };
    if (isNew) {
      const cur = store.find('plans', plan.id);
      const newUnit = { ...unit, ...fields, createdAt: nowIso(), updatedAt: nowIso() };
      const units = [...(cur.units || []), newUnit];
      store.patch('plans', plan.id, { units });
      closeSheet();
      // Keep the weekly load constant: offer a similar session as compensation (#2)
      const offset = suggestOffsetUnit(units, newUnit);
      if (offset) { offerOffset(plan, newUnit, offset); return; }
      toast(t('session.unitAdded'), 'good'); refreshView();
    } else {
      // A new date is a move: recalculating from today keeps it (planflow.mergeFromDate).
      if (fields.date !== unit.date && !unit.manual) fields.movedFrom = unit.movedFrom || unit.date;
      const before = saveUnitPatch(plan.id, unit.id, fields);
      closeSheet(); refreshView();
      if (await offerAdjustment(plan.id, before, refreshView)) refreshView();
      else toast(t('session.saved'), 'good');
    }
  };

  if (isNew) refreshWhatIf();
  openSheet({
    title: isNew ? t('session.addUnit') : t('session.editUnit'),
    body: el('div', {}, [
      el('div', { class: 'field__row' }, [field(t('session.type'), typeSel), field(t('session.date'), dateI)]),
      field(t('session.titleLabel'), titleI),
      el('div', { class: 'field__row' }, [field(t('session.distanceKm', { unit: distanceUnit() }), distI), field(t('session.durationMin'), durI)]),
      el('div', { class: 'field__row' }, [field(t('session.targetPaceMinKm', { unit: paceUnit() }), paceI), field(t('session.hrZone'), hrSel)]),
      intervalBox,
      field(t('session.drinkEvery'), drinkI),
      field(t('session.description'), descI),
      isNew ? whatIfBox : null,
    ]),
    footer: [
      !isNew ? el('button', { class: 'btn btn--danger', 'aria-label': t('session.delete'), onclick: async () => {
        if (await confirmDialog({ title: t('session.deleteUnit'), message: localizeUnits(unit.title), confirmLabel: t('session.delete'), danger: true })) {
          const before = removeUnit(plan.id, unit.id);
          closeSheet(); goOrRefresh(`#/plan/${plan.eventId}`);
          if (await offerAdjustment(plan.id, before, refreshView)) refreshView();
          else toast(t('session.deleted'));
        }
      } }, icon('trash')) : null,
      el('button', { class: 'btn btn--ghost grow', text: t('common.cancel'), onclick: () => closeSheet() }),
      el('button', { class: 'btn btn--primary grow', text: t('session.save'), onclick: save }),
    ],
  });
}

/** After adding, offers to remove a similar session of the same week (#2). */
function offerOffset(plan, newUnit, offset) {
  const load = weekLoad((store.find('plans', plan.id).units) || [], newUnit.date);
  const reload = () => { closeSheet(); refreshView(); };
  openSheet({
    title: t('session.balanceTitle'),
    body: el('div', {}, [
      el('p', { class: 'muted', style: { fontSize: '.88rem' }, text: `${t('session.offsetPlanned', { title: localizeUnits(newUnit.title), date: fmtDate(newUnit.date) })} ${load.km ? tp('session.offsetWeekKm', load.count, { km: fmtKm(load.km, 0) }) : tp('session.offsetWeek', load.count)}` }),
      el('p', { class: 'mt-2', style: { fontSize: '.88rem' }, text: t('session.balanceText') }),
      el('div', { class: 'card card--flat mt-2' }, [
        el('div', { class: 'card__title', text: localizeUnits(offset.title) }),
        el('div', { class: 'muted', style: { fontSize: '.82rem' }, text: `${fmtDate(offset.date)}${offset.targetDistanceKm ? ' · ' + fmtKm(offset.targetDistanceKm) : ''}` }),
      ]),
      el('div', { class: 'dim mt-2', style: { fontSize: '.76rem' }, text: t('session.balanceNote') }),
    ]),
    footer: [
      el('button', { class: 'btn btn--ghost grow', text: t('session.keepBoth'), onclick: reload }),
      el('button', {
        class: 'btn btn--primary grow', text: t('session.removeFromPlan'),
        onclick: () => {
          const cur = store.find('plans', plan.id);
          store.patch('plans', plan.id, { units: (cur.units || []).filter((u) => u.id !== offset.id) });
          toast(t('session.balanced'), 'good'); reload();
        },
      }),
    ],
  });
}

/* ------------------------------- Building blocks ------------------------------ */
function bigStat(val, label, small = false) {
  return el('div', { class: 'stat' }, [el('div', { class: `stat__val num${small ? ' stat__val--sm' : ''}`, text: val }), el('div', { class: 'stat__label', text: label })]);
}

function zonesCard(tiz) {
  const zones = store.profile().hrZones || [];
  const total = Object.values(tiz).reduce((a, b) => a + (b || 0), 0) || 1;
  const bar = el('div', { class: 'zones-bar' });
  const legend = el('div', { class: 'zones-legend' });
  [1, 2, 3, 4, 5].forEach((z) => {
    const sec = tiz[z] || tiz[String(z)] || 0;
    if (sec <= 0) return;
    const zc = zones.find((x) => x.zone === z);
    const color = zc?.color || 'var(--accent)';
    bar.appendChild(el('span', { style: { width: `${(sec / total) * 100}%`, background: color } }));
    legend.appendChild(el('span', { class: 'zones-legend__item' }, [el('span', { class: 'zones-legend__sw', style: { background: color } }), `Z${z} · ${fmtDuration(sec)}`]));
  });
  const wrap = el('div', {}, [sectionHead(t('session.timeInZones')), el('div', { class: 'card' }, [bar, legend])]);
  return wrap;
}

/** The stored route as a GPX file for other programs (since 4.4). It is an estimate (gpx-export.js), and both the
    text here and the file say so; the text also names what the file gives away. */
function gpxSave(ex, title) {
  const kind = gpxKind(ex);
  if (!kind) return null;
  const line = lineKm(ex);
  const hint = [
    kind === 'times' ? t('session.gpxTimes') : t('session.gpxNoTimes'),
    ex.distanceKm - line >= 0.1 ? t('session.gpxShorter', { line: fmtKm(line, 1), distance: fmtKm(ex.distanceKm, 1) }) : null,
    t('session.gpxHome'),
  ].filter(Boolean).join(' ');
  const save = async () => {
    const name = `catofit-${t('session.gpxFile')}-${ex.date}.gpx`;
    const text = sessionGpx(ex, { name: title, desc: kind === 'times' ? t('session.gpxDescTimes') : t('session.gpxDescNoTimes'), run: typeMeta(ex.type).cat === 'run' });
    const res = await saveFile(name, new Blob([text], { type: 'application/gpx+xml' }));
    toast(res === 'cancelled' ? t('session.gpxCancelled') : savedFileMessage(res, name), res === 'cancelled' ? '' : 'good', 5000);
  };
  return el('div', { class: 'mt-3' }, [
    el('button', { class: 'btn btn--soft btn--block', type: 'button', onclick: save }, [icon('download'), t('session.gpxSave')]),
    el('div', { class: 'dim mt-2', style: { fontSize: '.76rem' }, text: hint }),
  ]);
}

/** Mile splits for a person on miles when the file gave them, otherwise the km splits – the header
    says honestly which. Each time is shown as it is (m:ss per split), not converted. */
function splitsCard(ex) {
  const perMile = (units().distance === 'mi' && ex.splitsMi?.length) || !ex.splits?.length;
  const splits = perMile ? ex.splitsMi : ex.splits;
  const key = perMile ? 'mi' : 'km';
  const tbl = el('table', { class: 'splits' }, [
    el('thead', {}, el('tr', {}, [el('th', { text: key }), el('th', { text: t('session.pace') }), el('th', { text: '', style: 'width:45%' })])),
    el('tbody', {}, splits.map((s) => el('tr', {}, [
      el('td', { text: String(s[key]) }),
      el('td', { text: fmtMinSec(s.sec) }),
      el('td', {}, el('div', { class: 'splits__bar' }, el('i', { style: { width: `${splitBarPct(s.sec, splits)}%` } }))),
    ]))),
  ]);
  return el('div', {}, [sectionHead(t('session.splits')), el('div', { class: 'card', title: t('session.splitsBarHint') }, tbl)]);
}
