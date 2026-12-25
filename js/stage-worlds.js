/* =========================================================================
   stage-worlds.js — where the trainer works out. Each place is a small fragment
   shader that paints background and floor for every pixel of the picture (stage-gl.js
   casts one ray per pixel), plus the light that falls on the figure there. Nothing is
   loaded: no textures, no models – all arithmetic.

   The place of the app is the studio: a seamless wall in the colour of the exercise's
   category, a polished floor, a big soft light from the front and two lights from
   behind that draw the outline. The beach and the night arena are other backdrops for
   a whole session – the figure, the mat, the ring and the shadows stay the same.

   A place gives `glsl` with `vec3 world(vec3 ro, vec3 rd)` (linear colour) and may use
   the helpers of PRELUDE: noise(), fbm(), ground() – mat, shadow and ring of light on a
   floor colour. Lengths in the shaders of beach and arena are U to the metre.
   ========================================================================= */

export const PRELUDE = `
in vec3 vRay; out vec4 oCol;
uniform vec3 uEye; uniform vec3 uSun; uniform vec3 uCentre; uniform float uTime; uniform float uBeat; uniform vec2 uRes;
uniform vec4 uMat;      // centre x, centre z, half length (x), half width (z)
uniform vec3 uMatCol; uniform vec3 uTone;
uniform vec4 uRing;     // centre x, z, radius, brightness
uniform vec2 uRingAt;   // how far the repetition is (0…1), and the pulse when it is done (0…1)
const float U = 74.44;
float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p) {
  vec2 i = floor(p); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
}
float fbm(vec2 p) { float a = 0.5; float s = 0.0; for (int i = 0; i < 4; i++) { s += a * noise(p); p = p * 2.03 + 7.1; a *= 0.5; } return s; }
/* Shadow of the figure on the floor: sharp where it touches, soft and light further away. */
float floorShadow(vec2 p) { return shadowAt(vec3(p.x, 0.001, p.y), 0.001, 3.4); }
/* The ring of light: a fine track, the part of the repetition that is done, and a wave when it is complete. */
vec3 ringLight(vec2 p) {
  if (uRing.w <= 0.0) return vec3(0.0);
  vec2 q = p - uRing.xy; float r = length(q); float d = abs(r - uRing.z); float w = fwidth(r) + 0.002;
  float track = (1.0 - smoothstep(0.006, 0.006 + w * 1.5, d)) * 0.22;
  float a = fract(atan(q.x, q.y) / 6.2831853 + 0.5); float on = (1.0 - smoothstep(uRingAt.x - 0.012, uRingAt.x + 0.004, a)) * mix(smoothstep(0.0, 0.03, a), 1.0, smoothstep(0.96, 1.0, uRingAt.x));
  float head = exp(-abs(a - uRingAt.x) * r * 42.0) * on * step(0.002, uRingAt.x);
  float bright = (1.0 - smoothstep(0.011, 0.011 + w * 1.5, d)) * on; float glow = exp(-d * 34.0) * on * (0.2 + 0.55 * head) * smoothstep(0.0, 0.08, max(uRingAt.x - a, step(0.96, uRingAt.x)));
  float pr = uRing.z * (1.0 + 0.55 * uRingAt.y); float wave = (1.0 - smoothstep(0.0, 0.045 + 0.05 * uRingAt.y, abs(r - pr))) * (1.0 - uRingAt.y) * step(0.001, uRingAt.y);
  vec3 c = mix(uTone, vec3(1.0), 0.55); return (c * (track + bright * (1.1 + 0.5 * uBeat) + wave * 0.9) + mix(uTone, vec3(1.0), 0.2) * glow) * uRing.w;
}
/* The mat, the shadows and the ring on a floor colour; p in metres. */
vec3 ground(vec3 col, vec2 p) {
  if (uMat.z > 0.0) {
    vec2 q = abs(p - uMat.xy) - uMat.zw + 0.07; float d = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - 0.07;
    float edge = fwidth(d) + 0.002; float on = 1.0 - smoothstep(-edge, edge, d);
    col *= 1.0 - 0.3 * (1.0 - smoothstep(0.0, 0.05, d)) * (1.0 - on);
    vec3 mat = uMatCol * (0.95 + 0.05 * noise(p * 150.0)); mat *= 1.0 - 0.16 * smoothstep(-0.05, 0.0, d); mat += uMatCol * 0.4 * smoothstep(0.006, 0.0, abs(d + 0.035));
    col = mix(col, mat, on);
  }
  float s = floorShadow(p); col *= mix(vec3(0.34, 0.33, 0.42), vec3(1.0), s);
  return col + ringLight(p);
}
`;

export const FINISH = `
void main() {
  vec3 rd = normalize(vRay); vec3 col = world(uEye, rd); vec2 uv = gl_FragCoord.xy / uRes - 0.5;
  col *= 1.0 - 0.5 * dot(uv, uv);
  oCol = vec4(tone(col) + (hash(gl_FragCoord.xy + fract(uTime)) - 0.5) / 255.0, 1.0);
}
`;

const norm = (v) => { const l = Math.hypot(...v); return v.map((x) => x / l); };
const mix = (a, b, k) => a.map((x, i) => x + ((Array.isArray(b) ? b[i] : b) - x) * k);
const mul = (a, k) => a.map((x) => x * k);
/** The big light of the studio stands in front of her, high, a little to the side. */
const FRONT = norm([0.42, 0.86, 0.5]);

export const WORLDS = {
  /* The studio: a wall without edges in the category's colour, lit from behind the figure. */
  studio: {
    light: (tone) => ({
      sun: FRONT, key: [1.72, 1.62, 1.5], sky: mix([0.5, 0.54, 0.62], tone, 0.22), bounce: mix([0.3, 0.27, 0.27], tone, 0.35), fill: [0.3, 0.3, 0.32],
      rim: mix(mul(tone, 2.6), [1.5, 1.5, 1.6], 0.45), rimB: mix(mul(tone, 2.2), [1.7, 1.3, 1.0], 0.55), mat: mix(mul(tone, 0.5), [0.05, 0.05, 0.08], 0.3), gloss: 0.24, heat: [1.75, 0.5, 0.1],
    }),
    glsl: `
vec3 world(vec3 ro, vec3 rd) {
  vec3 deep = uTone * 0.2 + vec3(0.012, 0.012, 0.022); vec3 mid = uTone * 0.72 + 0.012; vec3 high = mix(uTone, vec3(1.0), 0.32) * 1.05;
  vec3 to = normalize(vec3(uCentre.x, max(uCentre.y, 0.7), uCentre.z) - ro); float c = max(dot(rd, to), 0.0); float ang = acos(min(c, 1.0));
  // The wall: bright behind the figure, dark towards the edges – the outline always stands on light.
  float halo = exp(-ang * ang * 11.0); vec3 wall = mix(deep, mid, exp(-ang * ang * 2.6)); wall = mix(wall, high, halo * 0.62);
  wall *= 1.0 - 0.22 * smoothstep(0.0, 0.5, rd.y);
  if (rd.y > -0.0005) return wall;
  float t = -ro.y / rd.y; vec3 p = ro + rd * t; float far = length(p.xz - uCentre.xz);
  float pool = exp(-far * far * 0.24); vec3 fl = mix(mid * 0.66, high * 0.86, pool);
  float fres = pow(1.0 - max(-rd.y, 0.0), 4.0); fl = mix(fl, wall, 0.12 + 0.5 * fres);
  fl = ground(fl, p.xz);
  return mix(fl, wall, smoothstep(2.4, 7.5, far));
}
`,
  },

  /* Morning on the beach. */
  beach: {
    light: () => ({
      sun: norm([0.5, 0.72, 0.5]), key: [1.7, 1.42, 1.14], sky: [0.56, 0.58, 0.72], bounce: [0.6, 0.46, 0.35], fill: [0.34, 0.31, 0.3], rim: [1.9, 1.25, 0.8], rimB: [1.2, 0.85, 0.75], mat: [0.05, 0.33, 0.36], gloss: 0, heat: [1.75, 0.5, 0.1],
    }),
    glsl: `
const vec3 SUN = vec3(-0.5748, 0.3584, -0.7357);
vec3 sky(vec3 d) {
  float h = max(d.y, 0.0);
  vec3 c = mix(vec3(0.98, 0.5, 0.25), vec3(0.8, 0.3, 0.32), smoothstep(0.0, 0.15, h));
  c = mix(c, vec3(0.2, 0.26, 0.58), smoothstep(0.06, 0.36, h));
  c = mix(c, vec3(0.05, 0.13, 0.4), smoothstep(0.3, 0.9, h));
  float sd = max(dot(d, SUN), 0.0);
  c += vec3(1.0, 0.6, 0.3) * pow(sd, 5.0) * 0.5;
  c += vec3(1.0, 0.85, 0.6) * pow(sd, 60.0) * 0.9;
  c += vec3(1.0, 0.97, 0.9) * smoothstep(0.9992, 0.9996, sd) * 6.0;
  vec2 q = d.xz / (d.y + 0.16) * 1.3 + vec2(uTime * 0.004, 0.0);
  float cl = smoothstep(0.46, 0.82, fbm(q * vec2(1.0, 2.2))) * smoothstep(0.015, 0.2, h);
  vec3 lit = mix(vec3(0.95, 0.5, 0.42), vec3(1.0, 0.86, 0.66), pow(sd, 3.0));
  c = mix(c, lit, cl * 0.8);
  // Headlands far out, in the haze.
  float az = atan(d.x, -d.z);
  float hill = (0.012 + 0.05 * fbm(vec2(az * 2.6 + 3.0, 1.0))) * smoothstep(0.25, 0.9, abs(az - 0.5));
  c = mix(c, vec3(0.2, 0.13, 0.27), (1.0 - smoothstep(hill - 0.004, hill + 0.004, d.y)) * 0.75);
  return c;
}

vec3 world(vec3 ro, vec3 rd) {
  if (rd.y > -0.0005) return sky(rd);
  ro *= U;
  float t = -ro.y / rd.y;
  vec3 p = ro + rd * t;
  float haze = 1.0 - exp(-t * 0.00022);
  // The shore: a wavy line behind the trainer; the water breathes in and out.
  float tide = 14.0 * sin(uTime * 0.45) + 6.0 * sin(uTime * 0.83 + 1.7);
  float shore = -330.0 + 26.0 * sin(p.x * 0.006 + 0.6) + 12.0 * sin(p.x * 0.021) + tide;
  float wet = smoothstep(shore + 95.0, shore + 8.0, p.z);
  vec3 col;
  if (p.z > shore) {
    float grain = noise(p.xz * 2.3);
    float dune = fbm(p.xz * 0.012);
    float ripple = sin(p.z * 0.33 + 3.0 * fbm(p.xz * 0.02)) * 0.5 + 0.5;
    col = mix(vec3(0.6, 0.4, 0.25), vec3(0.76, 0.55, 0.35), dune);
    col *= 0.9 + 0.1 * grain;
    col *= 1.0 - 0.07 * ripple * (1.0 - wet);
    // Low light rakes over the sand: warm where it faces the sun.
    col *= vec3(1.12, 0.98, 0.86);
    // Wet sand mirrors the sky.
    vec3 refl = sky(reflect(rd, vec3(0.0, 1.0, 0.0)));
    col = mix(col, col * 0.5 + refl * 0.5, wet * 0.75);
    float foam = smoothstep(7.0, 0.0, p.z - shore) * (0.6 + 0.4 * noise(p.xz * 0.35 + uTime * 0.3));
    col = mix(col, vec3(1.0, 0.94, 0.88), foam * 0.8);
    col = ground(col, p.xz / U);
  } else {
    float far = clamp((shore - p.z) / 2600.0, 0.0, 1.0);
    vec2 w = p.xz * 0.02;
    float n1 = noise(w * vec2(1.0, 3.2) + vec2(0.0, uTime * 0.5));
    float n2 = noise(w * vec2(2.3, 6.1) - vec2(uTime * 0.18, uTime * 0.7));
    // Waves smaller than a pixel are calm water, not glitter.
    float calm = 1.0 - 0.85 * smoothstep(0.12, 0.9, fwidth(w.y) * 3.2); n1 = 0.5 + (n1 - 0.5) * calm; n2 = 0.5 + (n2 - 0.5) * calm;
    vec3 n = normalize(vec3((n1 - 0.5) * 0.5, 1.0, (n2 - 0.5) * 0.9));
    vec3 r = reflect(rd, n);
    r.y = abs(r.y);
    vec3 water = mix(vec3(0.03, 0.34, 0.38), vec3(0.015, 0.13, 0.26), smoothstep(0.0, 0.25, far));
    float fres = pow(1.0 - max(dot(-rd, n), 0.0), 4.0);
    col = mix(water, sky(r), 0.14 + 0.66 * fres);
    col += vec3(1.0, 0.8, 0.5) * pow(max(dot(r, SUN), 0.0), 90.0) * 2.4;
    // Waves roll in: bright lines that travel to the shore.
    float line = smoothstep(0.86, 1.0, sin((shore - p.z) * 0.05 - uTime * 0.9 + n1 * 2.5)) * (1.0 - smoothstep(0.0, 260.0, shore - p.z));
    col = mix(col, vec3(1.0, 0.95, 0.9), line * 0.5 + smoothstep(5.0, 0.0, shore - p.z) * 0.7);
  }
  return mix(col, sky(vec3(rd.x, 0.004, rd.z)), haze);
}
`,
  },

  /* A night arena: a dark, mirroring floor with a grid of light that beats with the music. */
  neon: {
    light: () => ({
      sun: norm([0.36, 0.86, 0.6]), key: [1.0, 0.82, 1.02], sky: [0.27, 0.24, 0.46], bounce: [0.26, 0.09, 0.3], fill: [0.3, 0.27, 0.36], rim: [2.3, 0.4, 1.7], rimB: [0.25, 1.6, 2.2], mat: [0.03, 0.12, 0.2], gloss: 0.3, heat: [1.7, 0.62, 0.14],
    }),
    glsl: `
const vec3 SUN = vec3(-0.3288, 0.2756, -0.9033);
vec3 sky(vec3 d) {
  float h = max(d.y, 0.0);
  vec3 c = mix(vec3(0.42, 0.06, 0.4), vec3(0.015, 0.012, 0.07), pow(h, 0.42));
  float sd = dot(d, SUN);
  // The sun: a disc in two colours, cut into stripes towards the horizon.
  float disc = smoothstep(0.972, 0.974, sd);
  vec3 sun = mix(vec3(1.0, 0.16, 0.5), vec3(1.0, 0.82, 0.3), smoothstep(0.02, 0.36, d.y));
  float cut = mix(step(0.42, fract(d.y * 34.0 - uTime * 0.03)), 1.0, smoothstep(0.16, 0.3, d.y));
  c = mix(c, sun, disc * cut);
  c += sun * pow(max(sd, 0.0), 22.0) * 0.3;
  vec2 q = d.xz / (d.y + 0.25) * 46.0;
  c += vec3(0.8, 0.85, 1.0) * step(0.9965, hash(floor(q))) * smoothstep(0.12, 0.5, h) * (0.6 + 0.4 * sin(uTime * 2.0 + q.x));
  float az = atan(d.x, -d.z);
  float ridge = 0.02 + 0.07 * noise(vec2(az * 5.0, 2.0)) * smoothstep(0.1, 0.7, abs(az + 0.35));
  c = mix(c, vec3(0.03, 0.012, 0.08), 1.0 - smoothstep(ridge - 0.003, ridge + 0.003, d.y));
  return c;
}

vec3 world(vec3 ro, vec3 rd) {
  if (rd.y > -0.0005) return sky(rd);
  ro *= U;
  float t = -ro.y / rd.y;
  vec3 p = ro + rd * t;
  float far = 1.0 - exp(-t * 0.00035);
  vec3 col = vec3(0.018, 0.014, 0.05);
  // The floor mirrors the sky a little.
  float fres = pow(1.0 - max(-rd.y, 0.0), 4.0);
  vec3 up = reflect(rd, vec3(0.0, 1.0, 0.0));
  col += mix(vec3(0.42, 0.06, 0.4), vec3(0.015, 0.012, 0.07), pow(max(up.y, 0.0), 0.42)) * (0.04 + 0.4 * fres);
  // The grid: lines of light, brighter on the beat.
  vec2 cell = p.xz / 58.0;
  vec2 g = abs(fract(cell) - 0.5);
  vec2 w = fwidth(cell) * 1.5 + 0.012;
  float line = max(smoothstep(0.5 - w.x, 0.5, g.x), smoothstep(0.5 - w.y, 0.5, g.y));
  col += vec3(1.0, 0.12, 0.78) * line * (0.75 + 0.7 * uBeat * uBeat) * (1.0 - far);
  col = ground(col, p.xz / U);
  return mix(col, vec3(0.24, 0.035, 0.28), far * 0.55);
}
`,
  },

  /* No place at all: only the figure's shadow, for pictures that lie on a page. */
  clear: {
    light: (tone) => ({
      sun: FRONT, key: [1.72, 1.62, 1.5], sky: mix([0.5, 0.54, 0.62], tone, 0.15), bounce: mix([0.32, 0.29, 0.29], tone, 0.25), fill: [0.32, 0.32, 0.34],
      rim: mix(mul(tone, 1.6), [0.9, 0.9, 1], 0.5), rimB: mix(mul(tone, 1.4), [1, 0.85, 0.75], 0.5), mat: [0, 0, 0], gloss: 0, heat: [1.75, 0.5, 0.1],
    }),
    glsl: 'vec3 world(vec3 ro, vec3 rd) { return vec3(0.0); }',
  },
};
WORLDS.clear.finish = `
void main() {
  vec3 rd = normalize(vRay); if (rd.y > -0.0005) { oCol = vec4(0.0); return; }
  vec2 p = (uEye - rd * (uEye.y / rd.y)).xz; float k = (1.0 - floorShadow(p)) * (1.0 - smoothstep(0.9, 2.2, length(p - uCentre.xz)));
  oCol = vec4(0.0, 0.0, 0.0, 0.34 * k);
}
`;
export const DEFAULT_WORLD = 'studio';
