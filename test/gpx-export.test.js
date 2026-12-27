/* The stored route as a GPX file (4.4): the shape of the file, the way back through the app's own import, the
   estimate of the times, and the button in the evaluation of a session. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as store from '../js/storage.js';
import { buildActivity, parseActivityFile, encodePolyline, decodePolyline, haversineSum } from '../js/gpx.js';
import { sessionGpx, trackPoints, sectionTimes, gpxKind, lineKm } from '../js/gpx-export.js';
import { render as renderSession, openActivitySheet } from '../js/session.js';
import { saveImportedActivity, importActivities } from '../js/health-import.js';
import { sameActivity } from '../js/activity-import.js';

const sum = (xs) => xs.reduce((a, b) => a + b, 0);
const START = Date.UTC(2026, 5, 24, 5, 12, 7);

/** A recording with one point per second: streets with a turn every `block` metres and hills, optionally with a break. */
function recording({ km = 10, speed = 2.9, block = 230, breakAt = null, breakSec = 0, type = 'run', start = START } = {}) {
  const pts = [];
  let x = 0, y = 0, h = 0, d = 0, t = start, turn = 0, rested = false;
  while (d < km * 1000) {
    if (breakAt != null && !rested && d > breakAt * 1000) { t += breakSec * 1000; rested = true; }
    pts.push({ t, lat: 51 + y / 111320, lon: 13.7 + x / 70060, d: null, hr: 140, ele: 120 + 20 * Math.sin(d / 900), seg: 0 });
    const v = speed * (d > 6000 ? 1.15 : 1);   // faster from kilometre 7
    x += v * Math.cos(h); y += v * Math.sin(h); d += v; t += 1000;
    if (Math.floor(d / block) > turn) { turn = Math.floor(d / block); h += turn % 3 ? 1.2 : -1.4; }
  }
  return buildActivity(pts, { type });
}
/** The points of a file: [{ lat, lon, ele, t }]. */
const read = (text) => [...text.matchAll(/<trkpt lat="([^"]+)" lon="([^"]+)">(?:<ele>([^<]+)<\/ele>)?(?:<time>([^<]+)<\/time>)?<\/trkpt>/g)]
  .map((m) => ({ lat: Number(m[1]), lon: Number(m[2]), ele: m[3] == null ? null : Number(m[3]), t: m[4] ? Date.parse(m[4]) : null }));

test('the file is GPX 1.1: elements in the order of the schema, text escaped, nothing XML forbids', () => {
  const text = sessionGpx(recording(), { name: '„Runde" <am> See & 😀\u0007\uD800', desc: 'Zeiten geschätzt', run: true });
  const lines = text.trimEnd().split('\n');
  assert.equal(lines[0], '<?xml version="1.0" encoding="UTF-8"?>');
  assert.match(lines[1], /^<gpx version="1\.1" creator="Cat-O-Fit" xmlns="http:\/\/www\.topografix\.com\/GPX\/1\/1"/);
  const about = '<name>„Runde&quot; &lt;am&gt; See &amp; 😀</name><desc>Zeiten geschätzt</desc>';
  assert.equal(lines[2], `<metadata>${about}<time>2026-06-24T05:12:07.000Z</time></metadata>`);
  assert.equal(lines[3], `<trk>${about}<type>running</type>`);
  assert.equal(lines[4], '<trkseg>');
  assert.deepEqual(lines.slice(-3), ['</trkseg>', '</trk>', '</gpx>']);
  const points = lines.slice(5, -3);
  assert.ok(points.length > 60 && points.length < 300, `${points.length} points`);
  for (const p of points) assert.match(p, /^<trkpt lat="-?\d+\.\d{6}" lon="-?\d+\.\d{6}"><ele>-?\d+\.\d<\/ele><time>\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z<\/time><\/trkpt>$/);
  assert.doesNotMatch(text, /hr>|heart/i, 'no invented heart rate');
});

test('export → import: same day, same sport, same moving time, the distance a little shorter', () => {
  const cases = [
    ['a run', recording()],
    ['a run with a stop of ten minutes', recording({ breakAt: 4.3, breakSec: 600 })],
    ['a hike with a break of an hour', recording({ km: 8, speed: 1.1, breakAt: 3.5, breakSec: 3600, type: 'hike' })],
    ['a ride (no splits)', recording({ km: 40, speed: 7, block: 800, type: 'cross_bike' })],
    ['a short one below the first split', recording({ km: 0.8 })],
  ];
  for (const [what, a] of cases) {
    const b = parseActivityFile(sessionGpx(a, { run: a.type === 'run' }));
    assert.deepEqual([b.date, b.type, b.sportKnown], [a.date, a.type, true], what);
    assert.ok(Math.abs(b.durationSec - a.durationSec) <= 1 && Math.abs(b.elapsedSec - a.durationSec) <= 1, `${what}: ${a.durationSec} s → ${b.durationSec} s`);
    assert.ok(b.distanceKm <= a.distanceKm + 0.01 && b.distanceKm > a.distanceKm * 0.95, `${what}: ${a.distanceKm} km → ${b.distanceKm} km`);
    assert.ok(Math.abs(b.distanceKm - lineKm(a)) <= 0.01, `${what}: lineKm names the length of the file`);
    assert.ok(Math.abs(b.ascentM - a.ascentM) <= Math.max(6, a.ascentM * 0.1), `${what}: ${a.ascentM} m → ${b.ascentM} m of ascent`);
    const t = read(sessionGpx(a)).map((p) => p.t);
    assert.ok(t.every((x, i) => !i || x > t[i - 1]), `${what}: time runs forwards`);
    assert.equal(t[0], Date.parse(a.route.start));
  }
});

test('the times follow the splits: faster kilometres stay faster, and hills lie where they were', () => {
  const a = recording();
  const pts = trackPoints(a);
  let cum = 0;
  const along = pts.map((p, i) => { if (i) cum += haversineSum([[pts[i - 1].lat, pts[i - 1].lon], [p.lat, p.lon]]); return { ...p, cum }; });
  const secAt = (share) => along.find((p) => p.cum >= share * cum - 1).sec;
  const early = secAt(0.5) - secAt(0.2), late = secAt(1) - secAt(0.7);
  assert.ok(early / late > 1.1 && early / late < 1.2, `15 % faster from km 7 on: ${early.toFixed(0)} s, then ${late.toFixed(0)} s`);
  const top = along.reduce((x, p) => (p.cum < cum * 0.3 && p.ele > x.ele ? p : x));
  assert.ok(top.ele >= 139 && Math.abs(top.cum / cum - 0.141) < 0.02, `first hilltop at ${(top.cum / cum).toFixed(3)} of the way`);
});

test('sectionTimes: always lasts exactly the moving time, pauses come off the slowest sections', () => {
  assert.deepEqual(sectionTimes([300, 310, 305], 0.5, 1070), [300, 310, 305, 155], 'without pauses: as measured');
  const paused = sectionTimes([600, 4200, 600, 600], 0, 2400);
  assert.ok(paused.slice(0, 4).every((s) => Math.abs(s - 600) < 1), `an hour's break disappears: ${paused}`);
  const cases = [[[300], 0.2, 360], [[300, 900], 0.9, 1000], [[300, 300], 0, 500], [[300, 300], 0.001, 900], [[400, 380, 390], 0.4, 300], [[60], 0.99, 9000], [[500, 500], 0, 1000]];
  for (const [splits, rest, total] of cases) {
    const out = sectionTimes(splits, rest, total);
    assert.equal(out.length, splits.length + 1);
    assert.ok(Math.abs(sum(out) - total) < 1e-6, `${JSON.stringify([splits, rest, total])} → ${out}`);
    assert.ok(out.slice(0, -1).every((s) => s > 0) && (rest > 0 ? out.at(-1) > 0 : Math.abs(out.at(-1)) < 1e-9), `${out}`);
  }
});

test('without a start time or a duration: the route alone; without a route: no file', () => {
  const a = recording();
  const old = { ...a, route: { poly: a.route.poly, ele: a.route.ele } };
  assert.equal(gpxKind(a), 'times');
  assert.equal(gpxKind(old), 'route');
  assert.equal(gpxKind({ ...a, durationSec: null }), 'route');
  assert.equal(gpxKind({ ...a, route: { ...a.route, start: 'yesterday' } }), 'route');
  assert.doesNotMatch(sessionGpx(old), /<time>/);
  assert.equal(read(sessionGpx(old)).length, read(sessionGpx(a)).length);
  assert.equal(parseActivityFile(sessionGpx(old)), null, 'the own import does not take it for a training');
  for (const route of [null, undefined, {}, { poly: '' }, { poly: encodePolyline([[51, 13.7]]) }, { poly: encodePolyline([[51, 13.7], [51, 13.7]]) }]) {
    assert.deepEqual([gpxKind({ ...a, route }), sessionGpx({ ...a, route })], [null, null], JSON.stringify(route));
  }
});

test('odd data: gaps in the elevation, miles instead of kilometres, a distance corrected by hand', () => {
  const a = recording();
  const holes = sessionGpx({ ...a, route: { ...a.route, ele: a.route.ele.map((e, i) => (i % 3 ? e : null)) } });
  assert.ok(read(holes).every((p) => Number.isFinite(p.ele)));
  assert.ok(read(sessionGpx({ ...a, route: { ...a.route, ele: undefined } })).every((p) => p.ele === null));
  const miles = read(sessionGpx({ ...a, splits: [] }));
  assert.equal(miles.at(-1).t - miles[0].t, a.durationSec * 1000);
  for (const distanceKm of [4, null, 30]) {
    const pts = read(sessionGpx({ ...a, distanceKm }));
    assert.equal(pts.at(-1).t - pts[0].t, a.durationSec * 1000, `distance ${distanceKm}`);
    assert.ok(pts.every((p, i) => !i || p.t > pts[i - 1].t));
  }
});

const signIn = () => {
  const doc = globalThis.document;
  doc.body.childNodes = [];
  let view = null;
  for (const id of ['modal-root', 'header-title', 'header-subtitle', 'header-back', 'header-actions', 'toast-root', 'view']) {
    const e = doc.createElement('div'); e.setAttribute('id', id); doc.body.appendChild(e);
    view = e;
  }
  return view;
};

test('the import stores the start with the route, only there; duplicates are recognised as before', () => {
  signIn();
  const a = recording();
  store.replaceArea('plans', []);
  store.replaceArea('sessions', []);
  const { session } = saveImportedActivity(a, 'run');
  assert.equal(store.find('sessions', session.id).route.start, '2026-06-24T05:12:07.000Z');
  // The same training from a version before 4.4 has no start – it is still the same training, and stays as it is.
  const { start, ...route } = a.route;
  store.replaceArea('sessions', [{ ...session, route }]);
  assert.ok(start && sameActivity(store.get('sessions')[0], a));
  assert.deepEqual(importActivities([{ act: a }], '2026-06-25'), { added: 0, matched: 0, dup: 1 });
  assert.deepEqual(store.get('sessions')[0].route, route);
  // Without the route nothing says when somebody was on the road.
  store.replaceArea('sessions', []);
  importActivities([{ act: a }], '2027-01-01');   // older than the routes a bulk import keeps
  assert.equal(store.get('sessions').length, 1);
  assert.doesNotMatch(JSON.stringify(store.get('sessions')[0]), /05:12:07/);
});

test('a training moved to another day by hand loses its start time, not its route', () => {
  signIn();
  const a = recording();
  const root = globalThis.document.body.childNodes[0];
  const edit = (change) => {
    store.replaceArea('sessions', [{ id: 'x1', title: 'Lauf', source: 'gpx', ...a }]);
    openActivitySheet({ existing: store.find('sessions', 'x1') });
    change(root.querySelectorAll('input'));
    root.querySelectorAll('button').find((b) => b.textContent === 'Speichern').click();
    return store.find('sessions', 'x1');
  };
  const renamed = edit((inputs) => { inputs.find((i) => i.value === 'Lauf').value = 'Lauf am See'; });
  assert.deepEqual([renamed.title, renamed.route], ['Lauf am See', a.route]);
  const moved = edit((inputs) => { inputs.find((i) => i.value === a.date).value = '2026-06-20'; });
  assert.deepEqual([moved.date, moved.route.poly, moved.route.ele], ['2026-06-20', a.route.poly, a.route.ele]);
  assert.equal(gpxKind(moved), 'route');
});

test('the evaluation offers the file and says what it is', async () => {
  const view = signIn();
  const a = recording();
  const saved = [];
  const real = { create: URL.createObjectURL, revoke: URL.revokeObjectURL };
  URL.createObjectURL = (blob) => { saved.push(blob); return 'blob:x'; };
  URL.revokeObjectURL = () => {};
  try {
    const show = (session) => { store.replaceArea('sessions', [session]); view.innerHTML = ''; renderSession(view, session.id); return view.textContent; };
    const session = { id: 'x1', title: 'Lauf am See', source: 'gpx', ...a, distanceKm: 10.4, type: 'long' };
    const text = show(session);
    assert.match(text, /mit geschätzten Zeiten, nicht die volle Aufzeichnung/);
    assert.match(text, /Start und Ziel – oft also auch, wo du wohnst/);
    assert.match(text, /Die Linie misst \d+,\d\skm statt 10,4\skm/);
    view.querySelectorAll('button').find((b) => b.textContent.includes('Strecke als GPX speichern')).click();
    for (let i = 0; i < 100 && !saved.length; i++) await new Promise((r) => setTimeout(r, 5));
    assert.equal(saved[0].type, 'application/gpx+xml');
    const file = await saved[0].text();
    assert.match(file, /<name>Lauf am See<\/name><desc>Vereinfachte Strecke aus Cat-O-Fit, Zeiten geschätzt<\/desc><type>running<\/type>/, 'a long run is a run for other programs');
    assert.ok(decodePolyline(a.route.poly).length <= read(file).length);

    const { start, ...route } = a.route;
    assert.ok(start);
    assert.match(show({ ...session, route }), /ohne Zeiten, weil zu diesem Training keine Startzeit gespeichert ist/);
    assert.doesNotMatch(show({ ...session, route: null }), /GPX/);
    // A distance without cut corners: nothing to explain.
    assert.doesNotMatch(show({ ...session, distanceKm: Math.round(lineKm(a) * 100) / 100 }), /Die Linie misst/);
  } finally { URL.createObjectURL = real.create; URL.revokeObjectURL = real.revoke; }
});
