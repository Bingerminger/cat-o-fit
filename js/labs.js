/* =========================================================================
   labs.js — lab values for athletes: catalogue, unit conversion,
   rating and trend. Pure, DOM-free logic → covered by node:test.

   Guiding principles:
   - TWO ranges per analyte: the LAB reference range ("still normal") and the
     sport TARGET range ("favourable for training and recovery"). The two
     sometimes differ considerably – ferritin, for instance, counts as normal from
     15 µg/l, but for female endurance athletes ~30–40 µg/l is only just comfortable.
   - CONTEXT beats the limit: ferritin is an acute-phase protein and can only be
     assessed to a limited extent when CRP from the same blood draw is raised; CK,
     urea and CRP are raised after hard exertion; oestradiol depends on the cycle
     day; biotin interferes with some tests. Such cases are flagged instead of
     being rated cheerfully.
   - TREND before snapshot – but only above the natural variation
     (reference change value) and projected only in the unfavourable direction.
   - Every range has a SOURCE (field `source`), which appears in the view.

   Deliberately NO diagnostics: Cat-O-Fit classifies and documents values, but
   makes no diagnosis and does not replace a medical assessment.
   ========================================================================= */

import { diffDays, fmtDec, fmtDate } from './ui.js';
import { locale, t, tp } from './i18n.js';
import { units } from './units.js';

/* ----------------------------- Analyte catalogue ---------------------------- */

/**
 * Sport-relevant analytes. Per entry:
 *   unit        canonical unit (the one that is stored)
 *   alt         other units common in Germany with factor -> canonical
 *   offset      for a unit whose zero lies elsewhere (HbA1c in %): canonical = value · factor + offset
 *   digits      decimals per unit for display (otherwise as stored, converted ones with three significant digits)
 *   ref         lab reference range [min|null, max|null] (rough default; `bySex` possible,
 *               `null` = no limit on that side – there the report often prints one limit only)
 *   needsSex    cannot be assessed without sex (or own lab range)
 *   sport       sport target range [min, max|null] (optional, `sportBySex` possible)
 *   sportFirst  above the lab range but within the sport range = "common in people who train"
 *   higherBetter/lowerBetter controls trend and projection
 *   context     analyte from the same blood draw without which the value only holds with reservations
 *   exercise    raised after hard exertion (48 h) – then cannot be assessed
 *   biotin      immunoassay that biotin supplements can distort
 *   cycle       cycle-dependent – for women only assessable with their own lab range
 *   rcv         reference change value in % (minimum change from which a trend counts)
 *   plain       a recommended limit (guideline), not a lab's reference range: named like that, no sport target, no
 *               projection; outside it the tone stays calm until `clarify` (`clarifyLow`) – from there on the text
 *               sends the person to a doctor
 *   fastingOnly the range applies to fasting blood only; `clarifyNotFasting`: from here on high in any case
 *   refNotFasting range for blood that was not drawn fasting (or where nobody said so)
 *   plausible   [min, max] outside of which the unit is probably wrong
 *   validDays   how long a value supports recommendations (afterwards "have it re-measured")
 *   source      basis of the ranges
 */
export const ANALYTES = {
  ferritin: {
    get label() { return t('labs.analyte.ferritin.label'); }, unit: 'µg/l', alt: { 'ng/ml': 1 }, group: 'Eisenstatus',
    ref: [15, 300], sport: [40, 200], higherBetter: true, context: 'crp', rcv: 48, validDays: 365,
    get source() { return t('labs.analyte.ferritin.source'); },
    get hint() { return t('labs.analyte.ferritin.hint'); },
  },
  transferrinSat: {
    get label() { return t('labs.analyte.transferrinSat.label'); }, unit: '%', group: 'Eisenstatus',
    ref: [16, 45], sport: [20, 45], higherBetter: true, validDays: 365,
    get source() { return t('labs.analyte.transferrinSat.source'); },
    get hint() { return t('labs.analyte.transferrinSat.hint'); },
  },
  hb: {
    get label() { return t('labs.analyte.hb.label'); }, unit: 'g/dl', group: 'Eisenstatus',
    // Lower limits as in the source the app names (WHO 2024 anaemia: 13.0 men, 12.0 women, 11.0 pregnancy);
    // until 4.2 men started at 13.5, a common lab range that contradicted the source shown.
    alt: { 'mmol/l': 1.6114 }, bySex: { m: [13.0, 17.5], w: [12.0, 16.0] }, needsSex: true,
    pregnancyLow: 11.0, higherBetter: true, rcv: 9, validDays: 365,
    get source() { return t('labs.analyte.hb.source'); },
    get hint() { return t('labs.analyte.hb.hint'); },
  },
  crp: {
    get label() { return t('labs.analyte.crp.label'); }, unit: 'mg/l', alt: { 'mg/dl': 10 }, group: 'Entzündung',
    ref: [0, 5], lowerBetter: true, exercise: true, rcv: 97, validDays: 60,
    get source() { return t('labs.analyte.crp.source'); },
    get hint() { return t('labs.analyte.crp.hint'); },
  },
  vitaminD: {
    get label() { return t('labs.analyte.vitaminD.label'); }, unit: 'nmol/l', alt: { 'ng/ml': 2.496 }, group: 'Vitamine',
    ref: [50, 125], sport: [50, 125], deficiencyBelow: 30, higherBetter: true, seasonal: true, rcv: 30, validDays: 120,
    get source() { return t('labs.analyte.vitaminD.source'); },
    get hint() { return t('labs.analyte.vitaminD.hint'); },
  },
  b12: {
    get label() { return t('labs.analyte.b12.label'); }, unit: 'pmol/l', group: 'Vitamine',
    ref: [35, null], sport: [50, null], get greyLabel() { return t('labs.analyte.b12.grey'); }, higherBetter: true, validDays: 365,
    get source() { return t('labs.analyte.b12.source'); },
    get hint() { return t('labs.analyte.b12.hint'); },
  },
  b12total: {
    get label() { return t('labs.analyte.b12total.label'); }, unit: 'pmol/l', alt: { 'pg/ml': 0.738 }, group: 'Vitamine',
    ref: [150, null], sport: [300, null], get greyLabel() { return t('labs.analyte.b12total.grey'); }, higherBetter: true, validDays: 365,
    get source() { return t('labs.analyte.b12total.source'); },
    get hint() { return t('labs.analyte.b12total.hint'); },
  },
  folate: {
    get label() { return t('labs.analyte.folate.label'); }, unit: 'nmol/l', alt: { 'ng/ml': 2.266 }, group: 'Vitamine',
    ref: [10, 45], higherBetter: true, validDays: 365,
    get source() { return t('labs.analyte.folate.source'); },
    get hint() { return t('labs.analyte.folate.hint'); },
  },
  magnesium: {
    get label() { return t('labs.analyte.magnesium.label'); }, unit: 'mmol/l', alt: { 'mg/dl': 0.4114 }, group: 'Mineralstoffe',
    ref: [1.3, 1.7], higherBetter: true, validDays: 180,
    get source() { return t('labs.analyte.magnesium.source'); },
    get hint() { return t('labs.analyte.magnesium.hint'); },
  },
  magnesiumSerum: {
    get label() { return t('labs.analyte.magnesiumSerum.label'); }, unit: 'mmol/l', alt: { 'mg/dl': 0.4114, 'mval/l': 0.5 }, group: 'Mineralstoffe',
    ref: [0.70, 1.05], higherBetter: true, validDays: 180,
    get source() { return t('labs.analyte.magnesiumSerum.source'); },
    get hint() { return t('labs.analyte.magnesiumSerum.hint'); },
  },
  zinc: {
    get label() { return t('labs.analyte.zinc.label'); }, unit: 'µmol/l', alt: { 'µg/dl': 0.153, 'µg/l': 0.0153 }, group: 'Mineralstoffe',
    ref: [11, 18], higherBetter: true, validDays: 365,
    get source() { return t('labs.sourceLabDependent'); },
    get hint() { return t('labs.analyte.zinc.hint'); },
  },
  selenium: {
    get label() { return t('labs.analyte.selenium.label'); }, unit: 'µg/l', alt: { 'µmol/l': 78.96 }, group: 'Mineralstoffe',
    ref: [70, 130], higherBetter: true, validDays: 365,
    get source() { return t('labs.sourceLabDependent'); },
    get hint() { return t('labs.analyte.selenium.hint'); },
  },
  sodium: {
    get label() { return t('labs.analyte.sodium.label'); }, unit: 'mmol/l', alt: { 'mval/l': 1 }, group: 'Mineralstoffe',
    ref: [135, 145], validDays: 30,
    get source() { return t('labs.analyte.sodium.source'); },
    get hint() { return t('labs.analyte.sodium.hint'); },
  },
  tsh: {
    get label() { return t('labs.analyte.tsh.label'); }, unit: 'mU/l', alt: { 'µIU/ml': 1 }, group: 'Hormone & Stoffwechsel',
    ref: [0.4, 4.0], biotin: true, rcv: 52, validDays: 365,
    get source() { return t('labs.analyte.tsh.source'); },
    get hint() { return t('labs.analyte.tsh.hint'); },
  },
  ft3: {
    get label() { return t('labs.analyte.ft3.label'); }, unit: 'pmol/l', alt: { 'pg/ml': 1.536 }, group: 'Hormone & Stoffwechsel',
    ref: [3.1, 6.8], higherBetter: true, biotin: true, validDays: 365,
    get source() { return t('labs.analyte.ft3.source'); },
    get hint() { return t('labs.analyte.ft3.hint'); },
  },
  testosterone: {
    get label() { return t('labs.analyte.testosterone.label'); }, unit: 'nmol/l', alt: { 'ng/ml': 3.467, 'ng/dl': 0.03467 }, group: 'Hormone & Stoffwechsel',
    bySex: { m: [8.6, 29], w: [0.3, 1.7] }, needsSex: true, higherBetter: true, validDays: 365,
    get source() { return t('labs.analyte.testosterone.source'); },
    get hint() { return t('labs.analyte.testosterone.hint'); },
  },
  estradiol: {
    get label() { return t('labs.analyte.estradiol.label'); }, unit: 'pmol/l', alt: { 'pg/ml': 3.671 }, group: 'Hormone & Stoffwechsel',
    bySex: { m: [40, 160] }, needsSex: true, cycle: true, validDays: 365,
    get source() { return t('labs.analyte.estradiol.source'); },
    get hint() { return t('labs.analyte.estradiol.hint'); },
  },
  ck: {
    get label() { return t('labs.analyte.ck.label'); }, unit: 'U/l', alt: { 'µkat/l': 60 }, group: 'Belastung & Regeneration',
    bySex: { m: [0, 190], w: [0, 170] }, ref: [0, 170],
    sportBySex: { m: [0, 1083], w: [0, 513] }, sport: [0, 513], sportFirst: true,
    lowerBetter: true, exercise: true, rcv: 42, validDays: 60,
    get source() { return t('labs.analyte.ck.source'); },
    get hint() { return t('labs.analyte.ck.hint'); },
  },
  urea: {
    get label() { return t('labs.analyte.urea.label'); }, unit: 'mmol/l', alt: { 'mg/dl': 0.1665, 'mg/dl (BUN)': 0.357 }, group: 'Belastung & Regeneration',
    ref: [2.5, 7.5], lowerBetter: true, exercise: true, validDays: 60,
    get source() { return t('labs.analyte.urea.source'); },
    get hint() { return t('labs.analyte.urea.hint'); },
  },
  /* Blood sugar and blood lipids (4.5): general health values, not sport values. Their limits are recommendations –
     most adults lie above that for cholesterol –, so the app calls them that and says nothing about the personal risk.
     mg/dl limits are converted from mmol/l; the guidelines round them (193 here, 190 there).
     rcv after Fraser like CRP, TSH and CK (CVA 5 %), CVI: HbA1c 1.6, glucose 5.0, total 5.7, LDL 7.9, HDL 5.7,
     triglycerides 20.4 %. Sources: docs/knowledge/methods-and-sources.md */
  hba1c: {
    get label() { return t('labs.analyte.hba1c.label'); }, unit: 'mmol/mol', group: 'Blutzucker & Blutfette',
    // Master equation: % = 0.09148 · mmol/mol + 2.152
    alt: { '%': 1 / 0.09148 }, offset: { '%': -2.152 / 0.09148 }, digits: { 'mmol/mol': 1, '%': 1 },
    // DDG 2025: below 39 mmol/mol (5.7 %) no diabetes, from 48 (6.5 % = 47.5) on diabetes.
    ref: [null, 38], plain: true, clarify: 47.5, plausible: [15, 180], rcv: 15, validDays: 365,
    get source() { return t('labs.analyte.hba1c.source'); },
    get hint() { return t('labs.analyte.hba1c.hint'); },
  },
  glucose: {
    get label() { return t('labs.analyte.glucose.label'); }, unit: 'mmol/l', alt: { 'mg/dl': 0.05551 }, group: 'Blutzucker & Blutfette',
    digits: { 'mmol/l': 2, 'mg/dl': 0 },
    // DDG 2025: fasting below 5.55 (100 mg/dl) no diabetes, from 7.0 (126 mg/dl = 6.99) on, or 11.1 at any time, diabetes.
    // No lower limit: the Endocrine Society (2009) names no single value for “too low”, only that symptoms start at
    // about 3.0 – below that the app sends the person to a doctor, above it says nothing.
    ref: [null, 5.5], plain: true, fastingOnly: true, clarify: 6.99, clarifyNotFasting: 11.1, clarifyLow: 3, plausible: [1.5, 35], rcv: 20, validDays: 365,
    get source() { return t('labs.analyte.glucose.source'); },
    get hint() { return t('labs.analyte.glucose.hint'); },
  },
  cholesterol: {
    get label() { return t('labs.analyte.cholesterol.label'); }, unit: 'mmol/l', alt: { 'mg/dl': 0.02586 }, group: 'Blutzucker & Blutfette',
    digits: { 'mmol/l': 2, 'mg/dl': 0 },
    // EAS/EFLM 2016 and 2020, also below: flagged from 5 on.
    ref: [null, 5], plain: true, plausible: [1.5, 20], rcv: 21, validDays: 365,
    get source() { return t('labs.sourceLipids'); },
    get hint() { return t('labs.analyte.cholesterol.hint'); },
  },
  ldl: {
    get label() { return t('labs.analyte.ldl.label'); }, unit: 'mmol/l', alt: { 'mg/dl': 0.02586 }, group: 'Blutzucker & Blutfette',
    digits: { 'mmol/l': 2, 'mg/dl': 0 },
    // Flagged from 3 on; above 5 the consensus refers to a specialist.
    ref: [null, 3], plain: true, clarify: 5, plausible: [0.2, 20], rcv: 26, validDays: 365,
    get source() { return t('labs.sourceLipids'); },
    get hint() { return t('labs.analyte.ldl.hint'); },
  },
  hdl: {
    get label() { return t('labs.analyte.hdl.label'); }, unit: 'mmol/l', alt: { 'mg/dl': 0.02586 }, group: 'Blutzucker & Blutfette',
    digits: { 'mmol/l': 2, 'mg/dl': 0 },
    // Update 2020: men 1.0, women 1.2 (2016: 1.0 for both).
    ref: [1, null], bySex: { m: [1, null], w: [1.2, null] }, plain: true, plausible: [0.2, 6], rcv: 21, validDays: 365,
    get source() { return t('labs.sourceLipids'); },
    get hint() { return t('labs.analyte.hdl.hint'); },
  },
  triglycerides: {
    get label() { return t('labs.analyte.triglycerides.label'); }, unit: 'mmol/l', alt: { 'mg/dl': 0.01129 }, group: 'Blutzucker & Blutfette',
    digits: { 'mmol/l': 2, 'mg/dl': 0 },
    // Flagged from 1.7 on fasting, from 2 on otherwise; above 10 the consensus refers to a specialist.
    ref: [null, 1.7], refNotFasting: [null, 2], plain: true, clarify: 10, plausible: [0.2, 25], rcv: 58, validDays: 365,
    get source() { return t('labs.sourceLipids'); },
    get hint() { return t('labs.analyte.triglycerides.hint'); },
  },
};

/** Groups in a sensible display order. */
export const ANALYTE_GROUPS = [
  'Eisenstatus', 'Vitamine', 'Mineralstoffe', 'Hormone & Stoffwechsel',
  'Belastung & Regeneration', 'Entzündung', 'Blutzucker & Blutfette',
];

/** Display name of an analyte group (the group itself stays the German internal value). */
export function groupLabel(group) {
  switch (group) {
    case 'Eisenstatus': return t('labs.group.iron');
    case 'Vitamine': return t('labs.group.vitamins');
    case 'Mineralstoffe': return t('labs.group.minerals');
    case 'Hormone & Stoffwechsel': return t('labs.group.hormones');
    case 'Belastung & Regeneration': return t('labs.group.loadRecovery');
    case 'Entzündung': return t('labs.group.inflammation');
    case 'Blutzucker & Blutfette': return t('labs.group.sugarLipids');
    default: return group;
  }
}

/** Data version of new lab values: from 2 on, magnesium type and reference origin count as settled. */
export const LAB_SCHEMA = 2;

/** Minimum change (%) from which a course counts as a trend, if the analyte has no value of its own. */
const DEFAULT_RCV = 25;

/** All selectable units of an analyte (canonical first). */
export function unitsFor(key) {
  const a = ANALYTES[key];
  if (!a) return [];
  return [a.unit, ...Object.keys(a.alt || {})];
}

/** Factor of a unit -> canonical (1 for the canonical unit), otherwise null. The factor alone converts differences;
    for values there are toCanonical/fromCanonical, which also know the offset. */
export function unitFactor(key, unit) {
  const a = ANALYTES[key];
  if (!a) return null;
  if (!unit || unit === a.unit) return 1;
  return (a.alt || {})[unit] || null;
}

const unitOffset = (key, unit) => (ANALYTES[key].offset || {})[unit] || 0;

/**
 * Converts a value into the canonical unit. Most common source of error with
 * lab values: vitamin D is stated sometimes in ng/ml, sometimes in nmol/l (factor 2.5),
 * CRP in mg/l or mg/dl (factor 10).
 */
export function toCanonical(key, value, unit) {
  const v = Number(value);
  const f = unitFactor(key, unit);
  if (f == null || value === '' || value == null || !Number.isFinite(v)) return null;
  return f === 1 ? v : Math.round((v * f + unitOffset(key, unit)) * 1000) / 1000;
}

/** Converts a canonical value into another unit (for placeholders and display). */
export function fromCanonical(key, value, unit) {
  const v = Number(value);
  const f = unitFactor(key, unit);
  if (f == null || !Number.isFinite(v)) return null;
  return f === 1 ? v : Math.round(((v - unitOffset(key, unit)) / f) * 1000) / 1000;
}

/* --------------------- Conventional lab units (v4.1) ---------------------- */

/* The canonical units are the ones German labs report. A person who chose conventional lab units
   (Settings → Appearance, default in the United States) sees these instead – only where an analyte
   has a common conventional unit; storage, ranges and ratings stay canonical. */
const CONVENTIONAL = {
  ferritin: 'ng/ml', vitaminD: 'ng/ml', b12total: 'pg/ml', folate: 'ng/ml', magnesium: 'mg/dl',
  magnesiumSerum: 'mg/dl', zinc: 'µg/dl', tsh: 'µIU/ml', ft3: 'pg/ml', testosterone: 'ng/dl',
  estradiol: 'pg/ml', urea: 'mg/dl (BUN)',
  hba1c: '%', glucose: 'mg/dl', cholesterol: 'mg/dl', ldl: 'mg/dl', hdl: 'mg/dl', triglycerides: 'mg/dl',
};
const conventional = () => units().labs === 'conventional';

/** Unit an analyte is shown in: canonical, or its conventional unit when the person chose those. */
export function shownUnit(key) {
  const a = ANALYTES[key];
  if (!a) return '';
  return conventional() && CONVENTIONAL[key] ? CONVENTIONAL[key] : a.unit;
}
/** Canonical value → value in the shown unit; converted values to three significant
    digits, as labs report them (75 nmol/l → 30 ng/ml, not 30.048) – or with the `digits` of the unit. */
export function toShown(key, value) {
  if (value == null || value === '') return value;
  const a = ANALYTES[key] || {}, u = shownUnit(key), digits = (a.digits || {})[u];
  const v = u === a.unit ? Number(value) : fromCanonical(key, value, u);
  if (v != null && digits != null) return Number(v.toFixed(digits));
  return u === a.unit || v == null || v === 0 ? v : Number(v.toPrecision(3));
}
/** A difference (the change per month) in the shown unit: only the factor counts, never the offset. */
export function toShownDelta(key, delta) {
  const f = unitFactor(key, shownUnit(key));
  return f === 1 || !delta ? delta : Number((delta / f).toPrecision(3));
}
/** Unit as written for the person: conventional style capitalises the litre ("mg/dL", "ng/mL"). */
export function unitLabel(unit) {
  return conventional() ? String(unit).replace(/(\/[µnpm]?)l\b/, '$1L').replace(/\/dl\b/, '/dL') : unit;
}

/* ------------------------- Read migration (v3.20.0) ----------------------- */

/* Up to v3.19.0 the entry form showed the default ranges as a VALUE (not as a
   placeholder) and saved them along – on a unit change even converted wrongly.
   Such records are not "your lab". Here are the defaults of that time (canonical) and
   the unit factors of that time. */
const LEGACY_REFS = {
  ferritin: [[15, 300]], transferrinSat: [[16, 45]], hb: [[12, 17.5], [13.5, 17.5], [12, 16]],
  crp: [[0, 5]], vitaminD: [[50, 125]], b12: [[35, 150]], folate: [[10, 45]], magnesium: [[1.6, 2.4]],
  zinc: [[11, 18]], selenium: [[70, 130]], sodium: [[135, 145]], tsh: [[0.4, 4.0]], ft3: [[3.1, 6.8]],
  testosterone: [[0.3, 29], [8.6, 29], [0.3, 1.7]], estradiol: [[70, 1200]], ck: [[0, 200]], urea: [[2.5, 7.5]],
};
const LEGACY_FACTORS = { hb: [1.6114], vitaminD: [2.496] };
const close = (a, b) => Math.abs(a - b) <= Math.max(1e-6, Math.abs(b) * 0.002);

/** Was the stored range merely the old prefill (possibly converted wrongly)? */
function isLegacyDefaultRef(key, lo, hi) {
  const refs = LEGACY_REFS[key];
  if (!refs || !Number.isFinite(lo) || !Number.isFinite(hi)) return false;
  const factors = [1, ...(LEGACY_FACTORS[key] || [])];
  return refs.some(([l, h]) => factors.some((f) => close(lo, l * f) && close(hi, h * f)));
}

const labMemo = new WeakMap();

/**
 * Reinterprets an older lab-value record on reading (nothing is saved):
 * - The saved default prefill does not count as the range of your lab.
 * - "Magnesium (whole blood)" below 1.2 mmol/l is almost certainly a SERUM value:
 *   all published whole-blood ranges start at 1.2–1.3 mmol/l, the serum
 *   range is 0.70–1.10. Up to v3.19.0 there was only the whole-blood field, so
 *   the far more frequently measured serum value ended up there as well.
 */
export function migrateLabRecord(r) {
  if (!r || typeof r !== 'object' || (r.schema || 0) >= LAB_SCHEMA) return r;
  const cached = labMemo.get(r);
  if (cached) return cached;
  let out = null;
  if (r.analyte === 'magnesium' && Number(r.value) < 1.2) out = { ...r, analyte: 'magnesiumSerum', migratedFrom: 'magnesium' };
  if (r.refSource == null && isLegacyDefaultRef(r.analyte, Number(r.refLow), Number(r.refHigh))) {
    out = { ...(out || r), refSource: 'default' };
  }
  const result = out ? { ...out, schema: LAB_SCHEMA } : r;
  labMemo.set(r, result);
  return result;
}
/** Reinterpret the whole list on reading (idempotent). */
export function migrateLabs(labs = []) {
  return (labs || []).map(migrateLabRecord);
}

/* ------------------------------ Ranges --------------------------------- */

/** Side on which the usual range is open: 'low' (“up to 5”), 'high' (“from 1”) or null. */
export function openSide(key) {
  const r = (ANALYTES[key] || {}).ref;
  return !r ? null : r[0] == null ? 'low' : r[1] == null ? 'high' : null;
}

/**
 * Can these limits (numbers or null) be a reference range? Both belong together – unless the usual range has one
 * side only: “LDL < 3.0” is all a report prints.
 * @returns {null|'missing'|'order'} null = fine (also: none at all)
 */
export function limitsProblem(key, lo, hi) {
  if (lo == null && hi == null) return null;
  if (lo == null) return openSide(key) === 'low' ? null : 'missing';
  if (hi == null) return openSide(key) === 'high' ? null : 'missing';
  return hi > lo ? null : 'order';
}

/** Does the reference range of this record come from the user's own lab? */
export function hasOwnRef(record) {
  if (!record || record.refSource === 'default') return false;
  const [lo, hi] = [record.refLow, record.refHigh].map((x) => (x == null ? null : Number(x)));
  if ((lo == null && hi == null) || Number.isNaN(lo) || Number.isNaN(hi)) return false;
  return limitsProblem(record.analyte, lo, hi) === null;
}

/**
 * Reference range of an analyte.
 *
 * IMPORTANT: Germany has NO nationwide uniform reference ranges –
 * every lab states its own, depending on measurement method, device and reference population.
 * Therefore the range printed on your own report ALWAYS takes precedence over the
 * stored default; the default is only the fallback.
 * Without sex there is no default any more for sex-dependent values (Hb, testosterone, oestradiol)
 * – a "union range" would have rated men with anaemia as good.
 *
 * @param {object|null} record lab-value record with optional refLow/refHigh
 * @returns {[number|null, number|null]|null}
 */
export function refRange(key, sex, record = null, { pregnant = false } = {}) {
  if (hasOwnRef(record)) return [record.refLow, record.refHigh].map((x) => (x == null ? null : Number(x)));
  const a = ANALYTES[key];
  if (!a) return null;
  let r = null;
  if (a.bySex && sex && a.bySex[sex]) r = a.bySex[sex];
  else if (a.needsSex) return null;
  else r = (a.refNotFasting && !fasted(record) ? a.refNotFasting : a.ref) || null;
  if (r && pregnant && a.pregnancyLow != null && sex === 'w') r = [a.pregnancyLow, r[1]];
  return r;
}

/** Was the blood drawn fasting? Only a clear yes counts; “not stated” is no answer. */
const fasted = (record) => !!record && record.fasting === true;

/** Would the answer to “fasting?” change how this value is rated? (Then the forms ask before saving.) */
export function fastingMatters(key, value) {
  const a = ANALYTES[key], v = Number(value);
  if (!a || !(a.fastingOnly || a.refNotFasting) || !above(v, a.ref[1])) return false;
  return a.fastingOnly ? v < a.clarifyNotFasting : !above(v, a.refNotFasting[1]);
}

/** Sport range (per sex, where stored). */
function sportRange(a, sex) {
  if (a.sportBySex && sex && a.sportBySex[sex]) return a.sportBySex[sex];
  return a.sport || null;
}

/* ------------------------------ Rating -------------------------------- */

/** Most recent value of an analyte (up to `today`), or null. */
export function latest(labs = [], key, today = null) {
  return migrateLabs(labs)
    .filter((l) => l && !l.deleted && l.analyte === key && (!today || l.date <= today))
    .sort((a, b) => a.date.localeCompare(b.date))
    .at(-1) || null;
}

/** All values of an analyte, chronological. */
export function series(labs = [], key) {
  return migrateLabs(labs)
    .filter((l) => l && !l.deleted && l.analyte === key && Number.isFinite(Number(l.value)))
    .sort((a, b) => a.date.localeCompare(b.date));
}

/** Is the value too old to still support recommendations? (Vitamin D: a summer value in winter counts as well.) */
export function isStale(key, record, today) {
  if (!record || !today) return false;
  const a = ANALYTES[key] || {};
  const age = diffDays(record.date, today);
  if (age > (a.validDays || 365)) return true;
  if (a.seasonal) {
    const m = (d) => Number(String(d).slice(5, 7));
    const summer = (x) => x >= 4 && x <= 9;
    if (summer(m(record.date)) && !summer(m(today)) && age > 45) return true;
  }
  return false;
}

/** Most recent value that is still current enough for recommendations (otherwise null). */
export function freshLatest(labs = [], key, today = null) {
  const l = latest(labs, key, today);
  return l && !isStale(key, l, today) ? l : null;
}

/** CRP from the same blood draw (± 3 days, for values entered with the report's instead of the draw's date)
    – a value from another appointment says nothing. The texts name the date when it is not the same day. */
export function sameDrawCrp(labs = [], record) {
  if (!record || !record.date) return null;
  const near = series(labs, 'crp').filter((c) => Math.abs(diffDays(c.date, record.date)) <= 3);
  if (!near.length) return null;
  return near.sort((x, y) => Math.abs(diffDays(x.date, record.date)) - Math.abs(diffDays(y.date, record.date)))[0];
}

const fmt = fmtDec;

/* A value on a shown limit lies within it. Limits are shown to three significant digits, in the unit the
   person reads (ng/ml, pg/ml …); typed back and converted, a value on that shown limit lands up to 0.5 %
   beside the stored one (20 ng/ml vitamin D → 49.92 nmol/l against 50). Compared with that tolerance,
   the same limit is judged alike in every unit. */
const LIMIT_TOLERANCE = 0.005;
const below = (v, lim) => v < lim - Math.abs(lim) * LIMIT_TOLERANCE;
const above = (v, lim) => v > lim + Math.abs(lim) * LIMIT_TOLERANCE;

/**
 * Rates a single lab value.
 * @param {object} opts `record` = the record (own range, circumstances of the blood draw),
 *   `pregnant` = pregnancy according to the delimitation (Hb limit per WHO)
 * @returns {{status, side, label, tone, ref, sport, ownRef, blocked?:string, caveats:string[], source}}
 *   status: 'niedrig' | 'grenzwertig' | 'gut' | 'hoch' | 'unbeurteilbar' | 'unbekannt'
 */
export function assess(key, value, { sex = null, labs = [], today = null, record = null, pregnant = false } = {}) {
  const a = ANALYTES[key];
  const v = Number(value);
  if (!a || !Number.isFinite(v)) return { status: 'unbekannt', label: t('labs.statusUnknown'), tone: 'neutral', caveats: [] };
  const rec = migrateLabRecord(record);

  const ownRef = hasOwnRef(rec);
  const ref = refRange(key, sex, rec, { pregnant });
  const sport = sportRange(a, sex);
  const caveats = [];
  const base = { ref, sport, ownRef, caveats, source: a.source };
  const blockedResult = (text) => ({ ...base, status: 'unbeurteilbar', side: null, label: t('labs.notAssessable'), tone: 'neutral', blocked: text });

  // Without sex (and without own lab range) no default.
  if (!ref) {
    return blockedResult(a.needsSex
      ? t('labs.blockedNeedsSex', { label: a.label })
      : t('labs.blockedNoRange'));
  }
  // Cycle-dependent: for women only with the range of their own lab (for the cycle phase).
  if (a.cycle && sex === 'w' && !ownRef) {
    const day = rec && rec.cycleDay ? ` ${t('labs.cycleDayNoted', { day: rec.cycleDay })}` : '';
    return blockedResult(t('labs.blockedCycle', { label: a.label, day }));
  }
  // Blood sugar and lipids change in pregnancy (and while breastfeeding): the usual limits say nothing then.
  if (a.plain && pregnant && !ownRef) return blockedResult(t('labs.blockedPregnancy', { label: a.label }));
  // Blood sugar after a meal: a normal value is normal all the same, a raised one says nothing – unless it is very high.
  if (a.fastingOnly && !fasted(rec) && above(v, ref[1]) && v < a.clarifyNotFasting) {
    return blockedResult(rec && rec.fasting === false ? t('labs.blockedNotFasting', { label: a.label }) : t('labs.blockedFastingUnknown', { label: a.label }));
  }
  if (a.refNotFasting && !ownRef && rec && rec.fasting == null && above(v, a.ref[1])) caveats.push(t('labs.caveatFastingUnknown'));
  // Raised after hard exertion (CK, urea, CRP): only meaningful at rest.
  if (a.exercise && rec && rec.exercise48h && ref[1] != null && v > ref[1]) {
    return blockedResult(t('labs.blockedExercise', { label: a.label }));
  }
  if (a.biotin && rec && rec.biotin) {
    caveats.push(t('labs.caveatBiotin'));
  }

  // Ferritin: CRP from the SAME blood draw. With inflammation a high value says nothing,
  // a low one very much does (WHO 2020: below 70 µg/l then points to iron deficiency).
  if (a.context === 'crp') {
    const ownDate = (rec && rec.date) || today;
    const crp = sameDrawCrp(labs, rec || { date: today });
    // From another day than the value (up to 3): say so – CRP peaks about 48 h after a trigger.
    const gap = crp && ownDate ? Math.abs(diffDays(crp.date, ownDate)) : 0;
    const otherDay = gap ? ` ${tp('labs.crpOtherDay', gap, { date: fmtDate(crp.date) })}` : '';
    if (crp && Number(crp.value) > 5) {
      if (v < 70) {
        const clearlyLow = v < ref[0] || v < 30;
        return {
          ...base, status: clearlyLow ? 'niedrig' : 'grenzwertig', side: 'low', tone: clearlyLow ? 'bad' : 'warn', inflamed: true,
          label: clearlyLow ? t('labs.inflamedLow') : t('labs.inflamedSuspicious'),
          caveats: [...caveats, `${t('labs.caveatCrp', { crp: fmt(crp.value) })}${otherDay}`],
        };
      }
      return blockedResult(`${t('labs.blockedCrp', { crp: fmt(crp.value), label: a.label })}${otherDay}`);
    }
    if (crp && otherDay) caveats.push(`${t('labs.crpNormalOtherDay', { crp: fmt(crp.value) })}${otherDay}`);
    if (!crp && rec && rec.date) caveats.push(t('labs.caveatNoCrp'));
  }

  // Above the lab range but within the sport range (CK): common in people who train.
  if (a.sportFirst && sport && ref[1] != null && above(v, ref[1]) && (sport[1] == null || !above(v, sport[1]))) {
    return { ...base, status: 'grenzwertig', side: 'high', label: t('labs.highForAthletes'), tone: 'warn' };
  }
  if (a.plain) return assessPlain(key, v, base, rec);
  if (below(v, ref[0])) {
    const deficient = a.deficiencyBelow != null && below(v, a.deficiencyBelow);
    return { ...base, status: 'niedrig', side: 'low', label: deficient ? t('labs.belowRangeDeficient') : t('labs.belowRange'), tone: 'bad', deficient };
  }
  if (ref[1] != null && above(v, ref[1])) return { ...base, status: 'hoch', side: 'high', label: t('labs.aboveRange'), tone: 'bad' };
  if (sport && below(v, sport[0])) return { ...base, status: 'grenzwertig', side: 'low', label: a.greyLabel || t('labs.normalButTight'), tone: 'warn' };
  if (sport && sport[1] != null && above(v, sport[1])) return { ...base, status: 'grenzwertig', side: 'high', label: t('labs.normalButHigh'), tone: 'warn' };
  return { ...base, status: 'gut', side: null, label: t('labs.favourable'), tone: 'good' };
}

/** Inside or outside the recommended limit – or the range of the own lab –, nothing more (see `plain`). */
function assessPlain(key, v, base, rec) {
  const a = ANALYTES[key], [lo, hi] = base.ref, own = base.ownRef;
  // A value that reads like the limit in the unit of the report or on the screen (HDL “from 46 mg/dl”) counts as
  // inside, also where whole numbers round further than the general tolerance.
  const onLimit = (lim) => [(rec && rec.enteredUnit) || shownUnit(key), shownUnit(key)].some((u) => { const [x, y] = [v, lim].map((n) => fromCanonical(key, n, u).toFixed(a.digits[u])); return x === y; });
  const clarify = (a.clarify != null && v >= a.clarify) || (a.clarifyLow != null && v < a.clarifyLow);
  if (clarify) base.caveats.push(t('labs.caveatClarify'));
  const tone = clarify ? 'bad' : 'warn';
  if (lo == null && a.clarifyLow != null && v < a.clarifyLow) return { ...base, status: 'niedrig', side: 'low', label: t('labs.strikinglyLow'), tone };
  if (lo != null && below(v, lo) && !onLimit(lo)) return { ...base, status: 'niedrig', side: 'low', label: own ? t('labs.belowRange') : t('labs.belowRecommended'), tone };
  if (hi != null && above(v, hi)) return { ...base, status: 'hoch', side: 'high', label: own ? t('labs.aboveRange') : t('labs.aboveRecommended'), tone };
  return { ...base, status: 'gut', side: null, label: own ? t('labs.inOwnRange') : t('labs.inRecommended'), tone: 'good' };
}

/**
 * Trend of an analyte: direction, change per 30 days and – only in the UNFAVOURABLE
 * direction (falling for "higher is better", rising for "lower is better") – a
 * projection of when the limit would be reached.
 * Noise protection: at least 3 values over 60 days, and the change must exceed the
 * reference change value (`rcv`) – otherwise it is natural variation.
 * There are no projections beyond 12 months (a straight line is too uncertain for that).
 * @returns {{dir, perMonth, n, daysToLimit:number|null, limit:number|null, limitSide:'low'|'high'|null, seasonal:boolean}|null}
 */
export function trend(labs = [], key, { days = 540, sex = null } = {}) {
  const a = ANALYTES[key] || {};
  let all = series(labs, key);
  // Blood sugar and triglycerides: only values drawn alike can be compared – a meal is no trend.
  if (a.fastingOnly) all = all.filter(fasted);
  else if (a.refNotFasting) all = all.filter((l) => fasted(l) === fasted(all.at(-1)));
  if (all.length < 3) return null;
  const last = all.at(-1);
  const pts = all.filter((l) => diffDays(l.date, last.date) <= days);
  if (pts.length < 3) return null;
  const span = diffDays(pts[0].date, last.date);
  if (span < 60) return null;

  // Linear regression over (days since the first point, value).
  const x0 = pts[0].date;
  const xs = pts.map((p) => diffDays(x0, p.date));
  const ys = pts.map((p) => Number(p.value));
  const n = xs.length;
  const mx = xs.reduce((s, x) => s + x, 0) / n;
  const my = ys.reduce((s, y) => s + y, 0) / n;
  const denom = xs.reduce((s, x) => s + (x - mx) ** 2, 0);
  if (!denom) return null;
  const slope = xs.reduce((s, x, i) => s + (x - mx) * (ys[i] - my), 0) / denom; // per day

  const perMonth = Math.round(slope * 30 * 100) / 100;
  const relChange = my ? Math.abs(slope * span) / Math.abs(my) * 100 : 0;
  const dir = relChange < (a.rcv || DEFAULT_RCV) ? 'flat' : (slope > 0 ? 'up' : 'down');
  const out = { dir, perMonth, n, daysToLimit: null, limit: null, limitSide: null, seasonal: !!a.seasonal };
  if (dir === 'flat') return out;

  // Projection only in the unfavourable direction; the range of the NEWEST report is decisive.
  const ref = refRange(key, sex, last);
  const sport = sportRange(a, sex);
  const cur = Number(last.value);
  if (a.higherBetter && dir === 'down') {
    const lo = sport ? sport[0] : ref && ref[0];
    if (lo != null && cur > lo) { out.limit = lo; out.limitSide = 'low'; out.daysToLimit = Math.round((cur - lo) / -slope); }
  } else if (a.lowerBetter && dir === 'up') {
    const hi = ref && ref[1] != null ? ref[1] : null;
    if (hi != null && cur < hi) { out.limit = hi; out.limitSide = 'high'; out.daysToLimit = Math.round((hi - cur) / slope); }
  }
  if (out.daysToLimit != null && (out.daysToLimit < 0 || out.daysToLimit > 365)) {
    out.daysToLimit = null; out.limit = null; out.limitSide = null;
  }
  return out;
}

/** Classification without rating – for children and adolescents: the stored ranges
    apply to adults, age-appropriate ranges are known only to the user's own lab. */
const UNRATED = { status: 'unbewertet', side: null, get label() { return t('labs.unrated'); }, tone: 'neutral', ref: null, sport: null, caveats: [] };

/**
 * Overall picture: all recorded analytes with rating and trend, conspicuous ones first.
 * @returns {Array<{key, label, group, value, unit, date, assessment, trend, hint, record, stale}>}
 */
export function overview(labs = [], { sex = null, today = null, evaluate = true, pregnant = false } = {}) {
  const list = migrateLabs(labs);
  const keys = [...new Set(list.filter((l) => l && !l.deleted).map((l) => l.analyte))];
  const rank = { niedrig: 0, hoch: 0, grenzwertig: 1, unbeurteilbar: 2, gut: 3, unbewertet: 3, unbekannt: 4 };
  return keys
    .map((key) => {
      const a = ANALYTES[key];
      const last = latest(list, key, today);
      if (!a || !last) return null;
      return {
        key, label: a.label, group: a.group, unit: a.unit, hint: a.hint,
        value: Number(last.value), date: last.date, note: last.note || null, record: last,
        stale: isStale(key, last, today),
        assessment: evaluate ? assess(key, last.value, { sex, labs: list, today, record: last, pregnant }) : { ...UNRATED },
        trend: evaluate ? trend(list, key, { sex }) : null,
      };
    })
    .filter(Boolean)
    .sort((x, y) => (rank[x.assessment.status] - rank[y.assessment.status])
      || x.label.localeCompare(y.label, locale()));
}

/**
 * Plausibility of an input: far outside the default (below 0.2 × lower limit,
 * above 5 × upper limit) → probably the wrong unit. Very high CRP, CK or
 * urea values do occur for real, however (infection, muscle damage) – there only
 * the lower limit is checked. Blood sugar and lipids bring their own limits (`plausible`): they have no lower
 * reference limit, and mg/dl typed as mmol/l must be noticed in both directions.
 */
export function implausible(key, canonicalValue, sex = null) {
  const a = ANALYTES[key];
  const v = Number(canonicalValue);
  if (!a || !Number.isFinite(v)) return false;
  if (a.plausible) return v < a.plausible[0] || v > a.plausible[1];
  const r = (a.bySex && sex && a.bySex[sex]) || a.ref || (a.bySex && (a.bySex.m || a.bySex.w));
  if (!r) return false;
  if (r[0] > 0 && v < r[0] * 0.2) return true;
  if (!a.lowerBetter && v > (r[1] != null ? r[1] : r[0] * 4) * 5) return true;
  return false;
}

/**
 * Several values of ONE report at once (MKT-09) → records as with single entry.
 * `rows`: [{ key, value, unit, refLow, refHigh }] as text from the fields (comma or point);
 * empty values do not count. `ctx`: circumstances of the blood draw, apply to all values.
 * `ctx.fasting`: true, false or null (not stated).
 * Returns the records (without id/timestamp), errors per value, the values with an
 * implausible order of magnitude (check the unit?) and those that cannot be rated without the answer to “fasting?”.
 * @returns {{records: object[], errors: string[], implausible: string[], askFasting: string[]}}
 */
export function labRecordsFromReport({ date, note = '', ctx = {}, rows = [] } = {}, { sex = null } = {}) {
  const records = [], errors = [], odd = [], ask = [];
  const txt = (v) => String(v == null ? '' : v).trim().replace(',', '.');
  for (const r of rows) {
    const a = ANALYTES[r && r.key];
    if (!a || txt(r.value) === '') continue;
    const unit = r.unit && unitFactor(r.key, r.unit) ? r.unit : a.unit;
    const v = toCanonical(r.key, txt(r.value), unit);
    if (v == null) { errors.push(t('labs.errorInvalidValue', { label: a.label })); continue; }
    const lo0 = txt(r.refLow), hi0 = txt(r.refHigh);
    const lo = lo0 !== '' ? toCanonical(r.key, lo0, unit) : null;
    const hi = hi0 !== '' ? toCanonical(r.key, hi0, unit) : null;
    const unreadable = (lo0 !== '' && lo == null) || (hi0 !== '' && hi == null), problem = unreadable ? 'order' : limitsProblem(r.key, lo, hi);
    if (problem === 'missing') { errors.push(t('labs.errorBothLimits', { label: a.label })); continue; }
    if (problem) { errors.push(t('labs.errorUpperLimit', { label: a.label })); continue; }
    if (implausible(r.key, v, sex)) odd.push(a.label);
    if (typeof ctx.fasting !== 'boolean' && fastingMatters(r.key, v)) ask.push(a.label);
    records.push({
      analyte: r.key, value: v, unit: a.unit, date, note: note ? String(note).trim() || null : null,
      refLow: lo, refHigh: hi, refSource: lo != null || hi != null ? 'lab' : null,
      enteredValue: unit !== a.unit ? Number(txt(r.value)) : null,
      enteredUnit: unit !== a.unit ? unit : null,
      exercise48h: ctx.exercise48h || null, fasting: ctx.fasting ?? null, biotin: ctx.biotin || null,
      cycleDay: Number(ctx.cycleDay) > 0 ? Number(ctx.cycleDay) : null,
      schema: LAB_SCHEMA,
    });
  }
  return { records, errors, implausible: odd, askFasting: ask };
}
