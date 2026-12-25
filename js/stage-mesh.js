/* =========================================================================
   stage-mesh.js — what stands on the stage besides the trainer: the cat and the
   equipment, as triangles for stage-gl.js. Pure arithmetic into typed arrays, no
   DOM, no WebGL – rebuilt every frame (a few thousand vertices). The trainer is a
   real model with a skeleton (skeleton.js).

   Vertex layout (STRIDE floats): position 3 (metres), normal 3, colour 3 (linear),
   then how much it shines by itself and how soft its surface is (0 metal … 1 fur).
   ========================================================================= */

import { V } from './skeleton.js';

export const STRIDE = 11;
/** A growing vertex/index store, reset per frame. */
export function createMesh(maxVerts = 12000, maxIndex = 66000) {
  return { v: new Float32Array(maxVerts * STRIDE), i: new Uint16Array(maxIndex), nv: 0, ni: 0, reset() { this.nv = 0; this.ni = 0; } };
}

/** Turns what is in a mesh (from vertex `first` on) about the vertical axis (degrees), then moves it. */
export function turnMesh(M, deg, by = [0, 0, 0], first = 0) {
  const c = Math.cos(deg * Math.PI / 180); const s = Math.sin(deg * Math.PI / 180); const v = M.v;
  for (let o = first * STRIDE; o < M.nv * STRIDE; o += STRIDE) for (const k of [0, 3]) { const x = v[o + k]; const z = v[o + k + 2]; v[o + k] = x * c + z * s + (k ? 0 : by[0]); v[o + k + 2] = z * c - x * s + (k ? 0 : by[2]); if (!k) v[o + 1] += by[1]; }
}

/** Makes what is in a mesh from vertex `first` on smaller, towards the point `at`: k = [x, y, z] shares of its size. */
export function shrinkMesh(M, first, at, k) { const v = M.v; for (let o = first * STRIDE; o < M.nv * STRIDE; o += STRIDE) for (let a = 0; a < 3; a++) v[o + a] = at[a] + (v[o + a] - at[a]) * k[a]; }

function vert(M, p, n, c, glow = 0) {
  const o = M.nv * STRIDE; const v = M.v;
  v[o] = p[0]; v[o + 1] = p[1]; v[o + 2] = p[2];
  v[o + 3] = n[0]; v[o + 4] = n[1]; v[o + 5] = n[2];
  v[o + 6] = c[0]; v[o + 7] = c[1]; v[o + 8] = c[2];
  v[o + 9] = glow; v[o + 10] = M.soft == null ? 0.5 : M.soft;
  return M.nv++;
}
function tri(M, a, b, c) { const i = M.i; i[M.ni++] = a; i[M.ni++] = b; i[M.ni++] = c; }

/** A vector at right angles to `t`, as close to `ref` as possible. */
function sideOf(t, ref) {
  let n = V.sub(ref, V.mul(t, V.dot(ref, t)));
  if (V.len(n) < 1e-3) n = Math.abs(t[1]) < 0.9 ? V.cross(t, [0, 1, 0]) : [1, 0, 0];
  return V.norm(n);
}
const dark = (c, k) => [c[0] * k, c[1] * k, c[2] * k];

/**
 * Loft through rings. Each ring: { p, n, b, a, bp, bm, c, g, e, cf, groove } – centre, the two axes across
 * (unit; b is the front), half-size along n, along +b and along −b, colour, glow, the squareness
 * of the outline (2 = ellipse, more = boxier), a colour per place on the outline `cf(cos, sin)` (null keeps `c`), and a darker line down the front and the back `{ f, b }` (a spine, the middle of
 * a belly).
 */
function loft(M, rings, sides, capA = true, capB = true) {
  const start = M.nv;
  const R = rings.length;
  const P = new Float32Array(R * sides * 3);
  for (let k = 0; k < R; k++) {
    const r = rings[k];
    const pw = r.e ? 2 / r.e : 1;
    for (let s = 0; s < sides; s++) {
      const th = (s / sides) * Math.PI * 2;
      let cu = Math.cos(th); let sv = Math.sin(th);
      if (r.e) { cu = Math.sign(cu) * Math.abs(cu) ** pw; sv = Math.sign(sv) * Math.abs(sv) ** pw; }
      const u = cu * r.a; const w = sv * (sv >= 0 ? r.bp : r.bm);
      const o = (k * sides + s) * 3;
      P[o] = r.p[0] + r.n[0] * u + r.b[0] * w; P[o + 1] = r.p[1] + r.n[1] * u + r.b[1] * w; P[o + 2] = r.p[2] + r.n[2] * u + r.b[2] * w;
    }
  }
  // Normals from the surface itself (around × along), so that domes and tapers catch the light as what they are.
  const p = [0, 0, 0]; const nr = [0, 0, 0];
  const far = (k, dir) => {
    // The next ring in a direction that is not at the same place (hems are two rings in one spot).
    let j = k + dir;
    while (j > 0 && j < R - 1 && V.dist(rings[j].p, rings[k].p) < 1e-4 && Math.abs(rings[j].a - rings[k].a) < 0.08 * rings[k].a) j += dir;
    return Math.min(R - 1, Math.max(0, j));
  };
  const front = sides / 4; const back = (sides * 3) / 4;
  for (let k = 0; k < R; k++) {
    const r = rings[k];
    const ka = far(k, -1); const kb = far(k, 1);
    for (let s = 0; s < sides; s++) {
      const o = (k * sides + s) * 3;
      const oa = (k * sides + ((s + sides - 1) % sides)) * 3; const ob = (k * sides + ((s + 1) % sides)) * 3;
      const oc = (ka * sides + s) * 3; const od = (kb * sides + s) * 3;
      const ax = P[ob] - P[oa]; const ay = P[ob + 1] - P[oa + 1]; const az = P[ob + 2] - P[oa + 2];
      const bx = P[od] - P[oc]; const by = P[od + 1] - P[oc + 1]; const bz = P[od + 2] - P[oc + 2];
      let nx = ay * bz - az * by; let ny = az * bx - ax * bz; let nz = ax * by - ay * bx;
      p[0] = P[o]; p[1] = P[o + 1]; p[2] = P[o + 2];
      const ox = p[0] - r.p[0]; const oy = p[1] - r.p[1]; const oz = p[2] - r.p[2];
      let l = Math.hypot(nx, ny, nz);
      if (l < 1e-12) { nx = ox; ny = oy; nz = oz; l = Math.hypot(nx, ny, nz) || 1; }
      const sign = nx * ox + ny * oy + nz * oz < 0 ? -1 : 1;
      nr[0] = sign * nx / l; nr[1] = sign * ny / l; nr[2] = sign * nz / l;
      let c = r.c;
      if (r.cf) { const th = (s / sides) * Math.PI * 2; const over = r.cf(Math.cos(th), Math.sin(th)); if (over) c = over; }
      if (r.groove) {
        const g = s === front ? r.groove.f : s === back ? r.groove.b : 0;
        if (g) c = dark(c, 1 - g);
      }
      vert(M, p, nr, c, r.g || 0);
    }
  }
  for (let k = 0; k + 1 < R; k++) {
    for (let s = 0; s < sides; s++) {
      const a = start + k * sides + s; const b = start + k * sides + ((s + 1) % sides);
      const c = a + sides; const d = b + sides;
      tri(M, a, c, b); tri(M, b, c, d);
    }
  }
  const cap = (r, base, dir, flip) => {
    const centre = vert(M, r.p, dir, r.c, r.g || 0);
    for (let s = 0; s < sides; s++) {
      const a = base + s; const b = base + ((s + 1) % sides);
      if (flip) tri(M, centre, b, a); else tri(M, centre, a, b);
    }
  };
  if (capA && R) cap(rings[0], start, V.norm(V.cross(rings[0].b, rings[0].n)), false);
  if (capB && R) cap(rings[R - 1], start + (R - 1) * sides, V.norm(V.cross(rings[R - 1].n, rings[R - 1].b)), true);
}

/**
 * Ellipsoid with the half-axes ax, ay, az (vectors). `glow` goes into the glow channel as it is;
 * `paint(x, y, z)` may give a colour per direction; `flatBelow` cuts the underside flat; `shape(x, y, z)` may move a
 * point of the unit sphere (a chin, a hairline) – the normal stays that of the ellipsoid.
 */
function ellipsoid(M, c, ax, ay, az, col, glow = 0, rows = 7, cols = 10, paint = null, flatBelow = null, shape = null) {
  const start = M.nv;
  const lx = V.len(ax) || 1; const ly = V.len(ay) || 1; const lz = V.len(az) || 1;
  for (let r = 0; r <= rows; r++) {
    const ph = (r / rows) * Math.PI;
    const y = Math.cos(ph); const s = Math.sin(ph);
    for (let k = 0; k < cols; k++) {
      const th = (k / cols) * Math.PI * 2;
      const x = Math.cos(th) * s; const z = Math.sin(th) * s;
      const yy = flatBelow != null && y < flatBelow ? flatBelow : y;
      const q = shape ? shape(x, yy, z) : null;
      const px = q ? q[0] : x; const py = q ? q[1] : yy; const pz = q ? q[2] : z;
      const p = [c[0] + ax[0] * px + ay[0] * py + az[0] * pz, c[1] + ax[1] * px + ay[1] * py + az[1] * pz, c[2] + ax[2] * px + ay[2] * py + az[2] * pz];
      // Normal of an ellipsoid: direction scaled by the inverse squares of the half-axes.
      const n = V.norm([ax[0] * x / (lx * lx) + ay[0] * y / (ly * ly) + az[0] * z / (lz * lz), ax[1] * x / (lx * lx) + ay[1] * y / (ly * ly) + az[1] * z / (lz * lz), ax[2] * x / (lx * lx) + ay[2] * y / (ly * ly) + az[2] * z / (lz * lz)]);
      vert(M, p, flatBelow != null && y < flatBelow ? V.norm(V.mul(ay, -1)) : n, paint ? paint(x, yy, z) : col, glow);
    }
  }
  for (let r = 0; r < rows; r++) {
    for (let k = 0; k < cols; k++) {
      const a = start + r * cols + k; const b = start + r * cols + ((k + 1) % cols);
      const d = a + cols; const e = b + cols;
      tri(M, a, b, d); tri(M, b, e, d);
    }
  }
}

/* ------------------------------ Colours ------------------------------ */

const rgb = (hex) => [parseInt(hex.slice(1, 3), 16) / 255, parseInt(hex.slice(3, 5), 16) / 255, parseInt(hex.slice(5, 7), 16) / 255].map((x) => x ** 2.2);

/* ------------------------------ Cat ------------------------------ */

const CAT = { fur: rgb('#f0923e'), dark: rgb('#c4631f'), belly: rgb('#fff0dc'), eye: rgb('#231f1c'), shine: rgb('#ffffff'), nose: rgb('#e9756b'), ear: rgb('#f6b7a2'), whisker: rgb('#fff7ec') };
/** Tabby: `v` runs across the stripes, `w` along them; the stripes fade out towards the light side. */
const tabby = (v, w, on = 1) => { const s = Math.sin(v * 11 + 0.9 * Math.sin(w * 3.1)); const k = Math.min(1, Math.max(0, (s - 0.25) * 2.4)) * on; return CAT.fur.map((x, i) => x + (CAT.dark[i] - x) * k); };
/** Points on a smooth curve through the given ones. */
function curve(pts, steps) {
  const out = []; const n = pts.length - 1; const at = (i) => pts[Math.min(n, Math.max(0, i))];
  for (let q = 0; q <= n * steps; q++) {
    const i = Math.min(n - 1, Math.floor(q / steps)); const t = q / steps - i; const [p0, p1, p2, p3] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
    out.push([0, 1, 2].map((a) => 0.5 * (2 * p1[a] + (p2[a] - p0[a]) * t + (2 * p0[a] - 5 * p1[a] + 4 * p2[a] - p3[a]) * t * t + (3 * p1[a] - p0[a] - 3 * p2[a] + p3[a]) * t * t * t)));
  }
  return out;
}
/** A soft limb along a curve; `radius(k)` and `colour(k)` with k = 0…1 along it. */
function limb(M, pts, radius, colour, hint, steps = 5, sides = 12) {
  const line = curve(pts, steps); const last = line.length - 1; const rings = []; let n = null;
  for (let i = 0; i <= last; i++) {
    const tg = V.norm(V.sub(line[Math.min(last, i + 1)], line[Math.max(0, i - 1)])); n = sideOf(tg, n || hint); const k = i / last; const r = radius(k);
    rings.push({ p: line[i], n, b: V.cross(tg, n), a: r, bp: r, bm: r, c: colour(k) });
  }
  loft(M, rings, sides, true, true);
}

/**
 * The cat that keeps the trainer company. `at` its place on the floor, `face` the direction it looks (unit, level),
 * `fx`: { tail −1…1 (swish), look [x,y,z] head turn target, sit 0…1 (1 sitting, 0 standing), hop height, stretch 0…1, blink, paw 0…1 }.
 */
export function buildCat(M, at, face, fx = {}) {
  const up = [0, 1, 0];
  const side = V.cross(up, face);
  const hop = fx.hop || 0; const sit = fx.sit == null ? 1 : fx.sit; const stretch = fx.stretch || 0;
  const P = (f, u, s) => [at[0] + face[0] * f + side[0] * s, at[1] + u + hop, at[2] + face[2] * f + side[2] * s];
  // Body: upright when sitting, long when stretching; narrow at the shoulders, a white bib, stripes over the back.
  const bodyUp = V.norm([face[0] * (0.25 + 0.9 * stretch), 0.95 * sit + 0.25, face[2] * (0.25 + 0.9 * stretch)]);
  const bodyC = P(-1 - 3 * stretch, 9 + 2 * sit - 3 * stretch, 0);
  const bFwd = V.cross(side, bodyUp);
  ellipsoid(M, bodyC, V.mul(side, 6.3), V.mul(bodyUp, 9.8 + 2 * stretch), V.mul(bFwd, 6.8), CAT.fur, 0, 18, 26,
    (x, y, z) => (z > 0.5 - 0.12 * y && Math.abs(x) < 0.62 ? CAT.belly : tabby(y * 1.15, x, z < 0.3 ? 1 : 0)), null, (x, y, z) => { const k = 1 - 0.16 * Math.max(0, y) + 0.05 * Math.max(0, -y); return [x * k, y, z * k]; });
  for (const s of [1, -1]) {
    // Haunch with its hind paw, foreleg with its paw.
    ellipsoid(M, P(-3.2, 4.6, s * 4.7), V.mul(side, 3.5), V.mul(up, 4.6), V.mul(face, 5.4), CAT.fur, 0, 12, 18, (x, y, z) => tabby(z * 0.8 + 0.2, y, x * s > 0.1 && y > -0.1 ? 1 : 0));
    ellipsoid(M, P(2.2, 1.5, s * 5.2), V.mul(side, 1.8), V.mul(up, 1.5), V.mul(face, 3.0), CAT.belly, 0, 8, 12);
    const lift = s > 0 ? (fx.paw || 0) : 0; const paw = P(5.4 + 2.2 * stretch + 2.4 * lift, 1.5 + 10 * lift, s * 2.7);
    limb(M, [P(2.6 + 2 * stretch, 11 - 3 * stretch, s * 2.9), P(3.9 + 2 * stretch + 1.6 * lift, 6 + 2.4 * lift, s * 3.0), paw], (k) => 2.1 - 0.5 * k, (k) => (k > 0.7 ? CAT.belly : CAT.fur), side, 4, 12);
    ellipsoid(M, V.add(paw, V.mul(face, 0.7)), V.mul(side, 1.9), V.mul(up, 1.5 + 0.7 * lift), V.mul(face, 2.4), CAT.belly, 0, 8, 12);
  }
  // Head: turns towards what it watches.
  const hc = V.add(bodyC, V.add(V.mul(bodyUp, 10.9 + 2 * stretch), V.mul(face, 2.2)));
  let hf = face;
  if (fx.look) { const d = V.sub(fx.look, hc); const flat = V.norm([d[0], d[1] * 0.5, d[2]]); hf = V.norm(V.lerp(face, flat, 0.7)); }
  const hs = V.norm(V.cross(up, hf)); const hu = V.cross(hf, hs);
  const H = (f, u, s) => [hc[0] + hf[0] * f + hu[0] * u + hs[0] * s, hc[1] + hf[1] * f + hu[1] * u + hs[1] * s, hc[2] + hf[2] * f + hu[2] * u + hs[2] * s];
  // Round with full cheeks; a white muzzle, three stripes on the forehead, two on each cheek.
  ellipsoid(M, hc, V.mul(hs, 6.9), V.mul(hu, 5.7), V.mul(hf, 5.8), CAT.fur, 0, 22, 34, (x, y, z) => {
    if (z > 0.45 && y < 0.02 - 0.5 * Math.abs(x)) return CAT.belly;
    if (y > 0.42 && z > -0.2 && Math.abs(x) < 0.5) return Math.cos(x * 19) > 0.35 ? CAT.dark : CAT.fur;
    return tabby(y * 1.05 + 0.1, z, Math.abs(x) > 0.72 || z < -0.3 ? 1 : 0);
  }, null, (x, y, z) => { const k = 1 + 0.07 * Math.max(0, 1 - Math.abs(y + 0.25) * 2.2) * Math.abs(x); return [x * k, y, z]; });
  for (const s of [1, -1]) {
    ellipsoid(M, H(4.9, -1.75, s * 1.15), V.mul(hs, 1.75), V.mul(hu, 1.35), V.mul(hf, 1.5), CAT.belly, 0, 10, 14);
    // Ears with a soft inside.
    const base = H(-0.3, 3.7, s * 3.9); const tip = H(-0.6, 10, s * 5.3); const tg = V.norm(V.sub(tip, base)); const en = sideOf(tg, hs); const eb = V.cross(tg, en); const bw = V.dot(eb, hf) > 0 ? 1 : -1;
    const ear = (from, w, d, c, end) => loft(M, [0, 0.3, 0.6, 0.85, 1].map((k) => { const r = (1 - k ** 1.5) * 0.94 + 0.06; return { p: V.add(V.lerp(base, tip, k * end), V.mul(eb, from * bw)), n: en, b: eb, a: w * r, bp: d * r, bm: d * r, c }; }), 14, true, true);
    ear(0, 2.7, 1.3, CAT.fur, 1); ear(0.75, 1.75, 0.75, CAT.ear, 0.8);
    // Large eyes with a light in them.
    const open = 1 - 0.92 * (fx.blink || 0);
    ellipsoid(M, H(4.75, 0.75, s * 2.65), V.mul(hs, 1.35), V.mul(hu, 1.75 * open), V.mul(hf, 0.95), CAT.eye, 0, 10, 14);
    if (open > 0.5) { ellipsoid(M, H(5.6, 1.4, s * 2.65 + 0.45), V.mul(hs, 0.44), V.mul(hu, 0.5), V.mul(hf, 0.24), CAT.shine, 0.5, 6, 8); ellipsoid(M, H(5.65, 0.2, s * 2.65 - 0.4), V.mul(hs, 0.2), V.mul(hu, 0.22), V.mul(hf, 0.14), CAT.shine, 0.3, 4, 6); }
    // Whiskers.
    for (const [u, drop] of [[-1.3, 0.35], [-2.0, -0.7]]) limb(M, [H(5.4, u, s * 2.2), H(5.0, u + drop * 0.6, s * 5.4), H(3.9, u + drop, s * 8.6)], (k) => 0.085 * (1 - 0.7 * k), () => CAT.whisker, hu, 3, 4);
  }
  ellipsoid(M, H(6.25, -0.85, 0), V.mul(hs, 0.8), V.mul(hu, 0.52), V.mul(hf, 0.5), CAT.nose, 0, 8, 12);
  // Tail: a soft curve that swishes, ringed, with a dark tip.
  const sw = fx.tail || 0;
  limb(M, [P(-6, 3, 0), P(-11.5, 2.6, 3 * sw), P(-16, 6, 8 * sw), P(-16.4, 12.5, 11.5 * sw), P(-13.6, 17.6, 11 * sw), P(-11.6, 19.6, 8.6 * sw)],
    (k) => 1.95 * (1 - 0.18 * k) * Math.sqrt(Math.max(0.02, 1 - Math.max(0, (k - 0.93) / 0.07) ** 2)), (k) => (k > 0.84 || Math.sin(k * 34) > 0.45 ? CAT.dark : CAT.fur), side, 8, 14);
}

/* ------------------------------ Equipment ------------------------------ */

const GEAR = { iron: rgb('#30343f'), grip: rgb('#aab3c2'), accent: rgb('#ff6a55'), ball: rgb('#2fa39b'), seam: rgb('#1c5f63'), wood: rgb('#d9b48c'), pad: rgb('#39404f'), wall: rgb('#e6e0da'), steel: rgb('#c3cad6'), band: rgb('#ffc94d') };

/** A box between two corners with softened edges. */
function block(M, lo, hi, c, r = 0.012, top = null) {
  const cx = (lo[0] + hi[0]) / 2; const cz = (lo[2] + hi[2]) / 2; const a = (hi[0] - lo[0]) / 2; const b = (hi[2] - lo[2]) / 2;
  // Its outline as eight corners with a small bevel; three heights of bevel at top and bottom.
  const ring = (y, k) => { const q = r * k; const o = []; for (const [sx, sz, f] of [[1, 1, 0], [1, 1, 1], [-1, 1, 0], [-1, 1, 1], [-1, -1, 0], [-1, -1, 1], [1, -1, 0], [1, -1, 1]]) { const inX = (f === 0) === (sx * sz > 0); o.push([cx + sx * (a - q - (inX ? 0 : r)), y, cz + sz * (b - q - (inX ? r : 0))]); } return o; };
  const face = (pts, n, col) => { const at = pts.map((p) => vert(M, p, n, col)); for (let k = 1; k + 1 < at.length; k++) tri(M, at[0], at[k], at[k + 1]); };
  const levels = [ring(lo[1], 1), ring(lo[1] + r, 0), ring(hi[1] - r, 0), ring(hi[1], 1)];
  for (let l = 0; l < 3; l++) for (let k = 0; k < 8; k++) {
    const p = [levels[l][k], levels[l][(k + 1) % 8], levels[l + 1][(k + 1) % 8], levels[l + 1][k]]; let n = V.norm(V.cross(V.sub(p[1], p[0]), V.sub(p[3], p[0])));
    if (V.dot(n, V.sub(p[0], [cx, (lo[1] + hi[1]) / 2, cz])) < 0) n = V.mul(n, -1); face(p, n, l === 2 && top ? top : c);
  }
  face(levels[3], [0, 1, 0], top || c); face(levels[0], [0, -1, 0], c);
}
/** A straight round bar from a to b. */
function rod(M, a, b, r, c, sides = 10) {
  const tg = V.norm(V.sub(b, a)); const n = sideOf(tg, [0, 1, 0]); const bn = V.cross(tg, n);
  loft(M, [{ p: a, n, b: bn, a: r, bp: r, bm: r, c }, { p: b, n, b: bn, a: r, bp: r, bm: r, c }], sides, true, true);
}
/** A round body along `axis` through [[way, radius, colour]…]. */
function turned(M, at, axis, steps, sides = 16, e = 0) {
  const n = sideOf(axis, [0, 1, 0]); const b = V.cross(axis, n);
  loft(M, steps.map(([k, r, c]) => ({ p: V.mad(at, axis, k), n, b, a: r, bp: r, bm: r, c, e })), sides, true, true);
}
/** A flat strap through points: `flat` is the direction of its width (unit), the strap is thin across it. */
function strap(M, pts, flat, c, closed = false, width = 0.032) {
  const list = closed ? [...pts, pts[0]] : pts; const n = list.length; const rings = [];
  for (let i = 0; i < n; i++) {
    const before = closed ? list[(i - 1 + n - 1) % (n - 1)] : list[Math.max(0, i - 1)];
    const after = closed ? list[(i + 1) % (n - 1)] : list[Math.min(n - 1, i + 1)];
    const tg = V.norm(V.sub(after, before)); let across = V.cross(tg, flat);
    across = V.len(across) < 0.05 ? sideOf(tg, [0, 0, 1]) : V.norm(across);
    rings.push({ p: list[i], n: across, b: V.cross(across, tg), a: 0.004, bp: width, bm: width, c });
  }
  loft(M, rings, 8, !closed, !closed);
}
function dumbbell(M, at, axis) {
  rod(M, V.mad(at, axis, -0.075), V.mad(at, axis, 0.075), 0.0155, GEAR.grip, 12);
  for (const s of [1, -1]) turned(M, V.mad(at, axis, 0.1 * s), axis, [[-0.032, 0.03, GEAR.iron], [-0.03, 0.046, GEAR.iron], [-0.012, 0.05, GEAR.iron], [-0.0115, 0.0505, GEAR.accent], [-0.004, 0.0505, GEAR.accent], [-0.0035, 0.05, GEAR.iron], [0.03, 0.046, GEAR.iron], [0.032, 0.03, GEAR.iron]].map(([k, r, c]) => [k * 1, r, c]), 18, 2.6);
}
function kettlebell(M, at, down, across) {
  const c = V.mad(at, down, 0.142); const f = V.cross(down, across); const r = 0.098;
  ellipsoid(M, c, V.mul(across, r), V.mul(down, -r * 0.94), V.mul(f, r), GEAR.iron, 0, 12, 18, (x, y) => (Math.abs(y + 0.05) < 0.16 ? GEAR.accent : GEAR.iron), -0.9);
  const arch = []; for (let k = -6; k <= 6; k++) { const a = (k / 6) * 1.95; arch.push(V.add(at, V.add(V.mul(across, Math.sin(a) * 0.066 * (1 + 0.1 * Math.cos(a))), V.mul(down, 0.052 - 0.052 * Math.cos(a) + 0.012 * Math.max(0, Math.abs(a) - 1.2))))); }
  const rings = arch.map((p, i) => { const tg = V.norm(V.sub(arch[Math.min(arch.length - 1, i + 1)], arch[Math.max(0, i - 1)])); const b = V.cross(tg, f); return { p, n: f, b, a: 0.0155, bp: 0.0155, bm: 0.0155, c: GEAR.iron }; });
  loft(M, rings, 10, true, true);
}

/**
 * The equipment of an exercise, in metres. `gear`: hold { r, l: 'db' | 'kb', both: 'db' | 'kb' | 'ball', hang (the kettlebell hangs down
 * instead of going on from the forearms) }, box [x from, x to, height, half width, z], wall x (the face she touches), bar [x, height], rope [length sideways, height over the head],
 * band [[from, to]…] between 'hands' or 'thighs' / 'ankles' / 'feet'. `grip`: per side { at (middle of the closed hand), axis (what runs through the
 * fist), along (direction of the forearm) }; `points`: places a band runs round, per name { r, l, radius }; `loose`: a thrown ball and the turn of a rope (looseGear).
 */
export function buildGear(M, gear, grip, points = {}, swap = false, loose = null) {
  const hold = gear.hold || {}; const side = (s) => (swap ? (s === 'r' ? 'l' : 'r') : s);
  M.soft = 0.12;
  for (const s of ['r', 'l']) {
    const g = grip[side(s)]; if (hold[s] === 'db') dumbbell(M, g.at, g.axis);
    if (hold[s] === 'kb') { const down = hold.hang ? [0, -1, 0] : g.along; kettlebell(M, g.at, down, V.perp(g.axis, down, [1, 0, 0])); }
  }
  if (hold.both) {
    const mid = V.lerp(grip.r.at, grip.l.at, 0.5); const along = V.norm(V.add(grip.r.along, grip.l.along)); const lat = V.norm(V.sub(grip.r.at, grip.l.at));
    if (hold.both === 'db') dumbbell(M, mid, V.perp(V.add(grip.r.axis, grip.l.axis), lat, [0, 1, 0]));
    if (hold.both === 'ball') { M.soft = 0.6; const r = hold.size || 0.125; ellipsoid(M, loose && loose.ball ? loose.ball : V.mad(mid, along, hold.fwd || 0), [r, 0, 0], [0, r, 0], [0, 0, r], GEAR.ball, 0, 14, 22, (x, y, z) => (Math.abs(y) < 0.05 || Math.abs(x) < 0.05 ? GEAR.seam : GEAR.ball)); }
    if (hold.both === 'kb') { const down = hold.hang ? [0, -1, 0] : along; kettlebell(M, mid, down, V.perp(lat, down, [0, 0, 1])); }
  }
  M.soft = 0.35;
  for (const b of gear.boxes || (gear.box ? [gear.box] : [])) { const [x0, x1, h, w, z = 0] = b; block(M, [x0, 0, z - w], [x1, h - 0.03, z + w], GEAR.wood, 0.014); block(M, [x0 - 0.006, h - 0.045, z - w - 0.006], [x1 + 0.006, h, z + w + 0.006], GEAR.pad, 0.016); }
  if (gear.wall != null) { M.soft = 0.6; const x = gear.wall; block(M, x > 0 ? [x, 0, -0.95] : [x - 0.09, 0, -0.95], x > 0 ? [x + 0.09, 2.15, 0.95] : [x, 2.15, 0.95], GEAR.wall, 0.02); M.soft = 0.35; }
  if (gear.bar) {
    M.soft = 0.05; const [x, y] = gear.bar;
    rod(M, [x, y, -0.62], [x, y, 0.62], 0.016, GEAR.steel, 14);
    for (const z of [-0.62, 0.62]) { block(M, [x - 0.03, 0, z - 0.03], [x + 0.03, y + 0.05, z + 0.03], GEAR.iron, 0.008); block(M, [x - 0.28, 0, z - 0.035], [x + 0.28, 0.035, z + 0.035], GEAR.iron, 0.008); }
  }
  if (gear.rope) {
    // From hand to hand in a wide bow that goes round: under the feet, up in front, over the head.
    M.soft = 0.4; const a = grip.l.at; const b = grip.r.at; const turn = ((loose && loose.rope != null ? loose.rope : 0) + 0.5) * Math.PI * 2; const mid = V.lerp(a, b, 0.5); const low = mid[1] - 0.012; const high = gear.rope[1] - mid[1];
    const up = Math.cos(turn); const r = -up > 0 ? low : low + (high - low) * up; const dir = [Math.sin(turn), up, 0]; const pts = []; const half = V.dist(a, b) / 2;
    for (let i = 0; i <= 28; i++) { const u = (i / 28) * Math.PI; const out = Math.cos(u) * (half + 0.13 * Math.sin(u)); pts.push(V.add(V.add(mid, [0, 0, -out]), V.mul(dir, r * Math.sin(u) ** 0.7))); }
    loft(M, pts.map((p, i) => { const tg = V.norm(V.sub(pts[Math.min(28, i + 1)], pts[Math.max(0, i - 1)])); const n = sideOf(tg, dir); return { p, n, b: V.cross(tg, n), a: 0.0085, bp: 0.0085, bm: 0.0085, c: GEAR.accent }; }), 6, true, true);
    for (const s of ['r', 'l']) { const g = grip[s]; const o = [0, 0, s === 'r' ? 1 : -1]; rod(M, V.mad(g.at, o, -0.06), V.mad(g.at, o, 0.07), 0.013, GEAR.iron, 10); }
  }
  M.soft = 0.7;
  for (const name of gear.bands || []) {
    const p = points[name]; if (!p) continue; const out = V.norm(V.sub(p.r, p.l)); if (V.dist(p.r, p.l) < 1e-3) continue;
    if (!p.radius) { strap(M, [V.mad(p.l, out, -0.05), V.lerp(p.l, p.r, 0.5), V.mad(p.r, out, 0.05)], Math.abs(out[1]) > 0.9 ? [0, 0, 1] : [0, 1, 0], GEAR.band, false, 0.018); continue; }
    // A loop that lies on the outside of both legs.
    const fwd = V.perp(p.front || [1, 0, 0], out); const flat = V.cross(fwd, out);
    const round = (c, o) => [-1, -0.75, -0.5, -0.25, 0, 0.25, 0.5, 0.75, 1].map((k) => { const a = k * Math.PI / 2; return V.add(c, V.add(V.mul(fwd, -Math.sin(a) * p.radius), V.mul(o, Math.cos(a) * p.radius))); });
    strap(M, [...round(p.r, out), ...round(p.l, V.mul(out, -1))], flat, GEAR.band, true, 0.022);
  }
  M.soft = 0.5;
}
