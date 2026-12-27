/* =========================================================================
   gpx-export.js — a session's stored route as a GPX 1.1 file (since v4.4).
   Pure, DOM-free logic → covered by node:test (test/gpx-export.test.js).

   The app keeps a simplified line (at most 150 points), 60 elevation values and the time per kilometre, not
   the recording. So the file is an estimate and says so: the line as stored, the elevation along the
   distance, and – if the start is known (`route.start`, stored since v4.4) – times that follow the splits.
   Heart rate is left out: the app only knows its average, and a flat line would look like a measurement.
   ========================================================================= */

import { decodePolyline, haversineSum } from './gpx.js';

const MILE_KM = 1.609344;

/** Session type → GPX `<type>`, as other programs and our own import (gpx.js sportType) read it. */
const GPX_TYPES = { run: 'running', cross_bike: 'cycling', walk: 'walking', hike: 'hiking', swim: 'swimming' };

/**
 * Seconds per section of a session: `splits` are the times of the full kilometres (or miles), `rest` is the
 * length of the last, unfinished one in the same unit; together they last `total`, the moving time.
 * Splits contain the pauses, the moving time does not – what is too much is taken from the slowest
 * sections, because that is where somebody stood still.
 * @returns {number[]} one value per split, plus one for the rest
 */
export function sectionTimes(splits, rest, total) {
  const n = splits.length;
  const sum = splits.reduce((a, b) => a + b, 0);
  const mean = sum / n;
  const left = total - sum;
  if (rest > 0 ? left >= 0.5 * mean * rest && left <= 1.5 * mean * rest : left === 0) return [...splits, left];
  const share = 1 + rest / n;   // the rest at the average pace of the sections
  const lasting = (cap) => splits.reduce((a, s) => a + Math.min(s, cap), 0) * share;
  const slowest = Math.max(...splits);
  let cap = slowest;
  if (total < lasting(slowest)) {
    let lo = 0;
    for (let i = 0; i < 50; i++) { const mid = (lo + cap) / 2; if (lasting(mid) > total) cap = mid; else lo = mid; }
  }
  const factor = total / lasting(cap);
  const out = splits.map((s) => Math.min(s, cap) * factor);
  return [...out, out.reduce((a, b) => a + b, 0) * (rest / n)];
}

/** Marks { f: share of the distance, sec } the times are interpolated between; [] without a duration. */
function timeMarks(session) {
  const total = Number(session.durationSec);
  if (!(total > 0)) return [];
  const perMile = !session.splits?.length;
  const splits = ((perMile ? session.splitsMi : session.splits) || []).map((s) => Number(s.sec)).filter((s) => s > 0);
  if (!splits.length) return [{ f: 0, sec: 0 }, { f: 1, sec: total }];
  const unit = perMile ? MILE_KM : 1;
  const length = Math.max(splits.length, (Number(session.distanceKm) || 0) / unit);
  const out = [{ f: 0, sec: 0 }];
  let sec = 0;
  sectionTimes(splits, length - splits.length, total).forEach((s, i) => {
    sec += s;
    if (s > 0) out.push({ f: Math.min(1, (i + 1) / length), sec });
  });
  out[out.length - 1] = { f: 1, sec: total };
  return out;
}

/** Linear interpolation of `key` at `f` in a list sorted by `f`. */
function at(marks, f, key) {
  let i = 1;
  while (i < marks.length - 1 && marks[i].f < f) i++;
  const a = marks[i - 1], b = marks[i];
  return b.f > a.f ? a[key] + ((b[key] - a[key]) * Math.min(1, Math.max(0, (f - a.f) / (b.f - a.f)))) : b[key];
}

/**
 * The points of the file: the stored line, plus points on it wherever an elevation value or a split lies –
 * otherwise a long straight would swallow hills and changes of pace.
 * @returns {Array<{lat:number, lon:number, ele:number|null, sec:number|null}>|null} null without a usable route
 */
export function trackPoints(session) {
  const coords = session?.route?.poly ? decodePolyline(session.route.poly) : [];
  const line = [];
  let cum = 0;
  coords.forEach(([lat, lon], i) => {
    const step = i ? haversineSum([coords[i - 1], coords[i]]) : 0;
    if (i && !(step > 0)) return;
    cum += step;
    line.push({ lat, lon, cum });
  });
  if (line.length < 2) return null;
  line.forEach((p) => { p.f = p.cum / cum; });

  const eles = (session.route.ele || []).map((ele, i, all) => ({ f: i / (all.length - 1), ele })).filter((p) => Number.isFinite(p.ele));
  const times = timeMarks(session);
  const near = 1 / cum;   // closer than a metre to a point that is already there: no new one
  const extra = [...(eles.length > 1 ? eles : []), ...times].map((p) => p.f).filter((f) => f > 0 && f < 1).sort((a, b) => a - b);
  const out = [];
  let next = 0;
  line.forEach((p, i) => {
    for (; next < extra.length && extra[next] < p.f; next++) {
      const f = extra[next];
      if (!i || f - out[out.length - 1].f < near || p.f - f < near) continue;
      out.push({ f, lat: at(line, f, 'lat'), lon: at(line, f, 'lon') });
    }
    out.push({ f: p.f, lat: p.lat, lon: p.lon });
  });
  return out.map(({ f, lat, lon }) => ({
    lat, lon,
    ele: eles.length > 1 ? at(eles, f, 'ele') : eles.length ? eles[0].ele : null,
    sec: times.length ? at(times, f, 'sec') : null,
  }));
}

/** Length of the line in the file (km) – a little shorter than the recorded distance, because corners are cut. */
export function lineKm(session) {
  return haversineSum((trackPoints(session) || []).map((p) => [p.lat, p.lon])) / 1000;
}

/** Is there a route to save, and with times? null | 'route' | 'times' */
export function gpxKind(session) {
  const points = trackPoints(session);
  if (!points) return null;
  return Number.isFinite(Date.parse(session.route.start)) && points[0].sec != null ? 'times' : 'route';
}

const xml = (s) => String(s ?? '')
  // eslint-disable-next-line no-control-regex
  .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]|[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g, '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/**
 * The file as text, or null without a usable route.
 * @param {object} session performed session with `route`
 * @param {{name:string, desc:string, run:boolean}} text title and the note that the route is simplified (translated),
 *   `run`: is the session type a run? (the many kinds of runs are one sport for other programs)
 */
export function sessionGpx(session, { name = '', desc = '', run = false } = {}) {
  const points = trackPoints(session);
  if (!points) return null;
  const timed = gpxKind(session) === 'times';
  const start = Date.parse(session.route.start);
  const time = (sec) => `<time>${new Date(start + Math.round(sec * 1000)).toISOString()}</time>`;
  const type = run ? GPX_TYPES.run : GPX_TYPES[session.type];
  const about = `<name>${xml(name)}</name><desc>${xml(desc)}</desc>`;
  return `${[
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<gpx version="1.1" creator="Cat-O-Fit" xmlns="http://www.topografix.com/GPX/1/1" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xsi:schemaLocation="http://www.topografix.com/GPX/1/1 http://www.topografix.com/GPX/1/1/gpx.xsd">',
    `<metadata>${about}${timed ? time(0) : ''}</metadata>`,
    `<trk>${about}${type ? `<type>${type}</type>` : ''}`,
    '<trkseg>',
    ...points.map((p) => `<trkpt lat="${p.lat.toFixed(6)}" lon="${p.lon.toFixed(6)}">${p.ele != null ? `<ele>${p.ele.toFixed(1)}</ele>` : ''}${timed ? time(p.sec) : ''}</trkpt>`),
    '</trkseg>',
    '</trk>',
    '</gpx>',
  ].join('\n')}\n`;
}
