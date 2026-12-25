/* =========================================================================
   stage-gl.js — the picture: draws the trainer, the cat and the equipment with
   WebGL 2. No library, nothing to load but the trainer's model. One light and one
   figure for the whole app – the small pictures of the library, the preview of an
   exercise and the stage of a session come from here.

   One frame:
     1  the figure from the light's point of view (a shadow map) – so an arm throws
        a shadow on the thigh, and the body stands on the floor instead of over it;
     2  the backdrop, a ray per pixel (stage-worlds.js) with that shadow, the mat
        and the ring of light on the floor;
     3  the figure's reflection in the polished floor (studio);
     4  the figure: skin moved by 62 joints as dual quaternions – a turned forearm
        keeps its thickness –, sportswear drawn where it lies on the resting body,
        the muscles at work glowing through it;
     5  trails of light: the way a hand or a foot takes.

   Units are metres, x = the direction she faces at rest, y up, z her right.
   `createStage(canvas)` returns null where WebGL 2 is missing – the caller shows
   the still pictures then. A lost context (iOS takes it away in the background)
   is rebuilt on return.
   ========================================================================= */

import { STRIDE } from './stage-mesh.js';
import { FACE, VERTEX_BYTES } from './skeleton.js';
import { PRELUDE, FINISH, WORLDS, DEFAULT_WORLD } from './stage-worlds.js';

const HEAD = '#version 300 es\nprecision highp float;\nprecision highp int;\nprecision highp sampler2DShadow;\n';

/** Tone curve and output – the same for the backdrop and the figure, so both live in one picture. */
export const TONE = `
vec3 tone(vec3 c) { c = max(c, 0.0); c = c * (2.51 * c + 0.03) / (c * (2.43 * c + 0.59) + 0.14); return pow(clamp(c, 0.0, 1.0), vec3(1.0 / 2.2)); }
`;

/** Soft shadow from the light's depth picture: nine taps, each already smoothed by the graphics card. */
export const SHADOW = `
uniform sampler2DShadow uShadow; uniform mat4 uLight;
float shadowAt(vec3 p, float bias, float wide) {
  vec4 q = uLight * vec4(p, 1.0); vec3 s = q.xyz * 0.5 + 0.5; s.z -= bias;
  if (s.x < 0.01 || s.x > 0.99 || s.y < 0.01 || s.y > 0.99 || s.z > 1.0) return 1.0;
  float a = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) * 6.2831853;
  vec2 e = vec2(cos(a), sin(a)) * wide / 1024.0; vec2 f = vec2(-e.y, e.x);
  float k = texture(uShadow, s) * 2.0;
  k += texture(uShadow, vec3(s.xy + e, s.z)) + texture(uShadow, vec3(s.xy - e, s.z)) + texture(uShadow, vec3(s.xy + f, s.z)) + texture(uShadow, vec3(s.xy - f, s.z));
  e *= 1.9; f *= 1.9; vec2 g = (e + f) * 0.707; vec2 h = (e - f) * 0.707;
  k += texture(uShadow, vec3(s.xy + g, s.z)) + texture(uShadow, vec3(s.xy - g, s.z)) + texture(uShadow, vec3(s.xy + h, s.z)) + texture(uShadow, vec3(s.xy - h, s.z));
  return k / 10.0;
}
`;

const QUAD_VS = `${HEAD}
in vec2 aPos; uniform vec3 uCamR; uniform vec3 uCamU; uniform vec3 uCamF; uniform vec2 uShift; out vec3 vRay;
void main() { vRay = uCamF + (aPos.x - uShift.x) * uCamR + (aPos.y - uShift.y) * uCamU; gl_Position = vec4(aPos, 0.0, 1.0); }
`;

/* ---- The trainer ---- */
const SKIN_VS = `${HEAD}
uniform vec4 uSpan;
in vec3 aPos; in vec4 aNor; in vec2 aUV; in uvec4 aJoint; in vec4 aWeight; in vec3 aM0; in vec3 aM1;
uniform vec4 uDQ[124]; uniform vec4 uFit; uniform vec2 uMorph; uniform mat4 uVP; uniform float uMirror; uniform ivec4 uArms;
out vec3 vPos; out vec3 vNor; out vec3 vRest; out vec3 vRestN; out vec2 vUV; out float vAO; out float vArm;
void main() {
  vec3 p = (aPos + aM0 * uMorph.x + aM1 * uMorph.y) * uFit.x + uFit.yzw;
  vec4 r0 = uDQ[aJoint.x * 2u]; vec4 r = r0 * aWeight.x; vec4 t = uDQ[aJoint.x * 2u + 1u] * aWeight.x;
  float arm = 0.0; ivec4 j = ivec4(aJoint);
  for (int k = 0; k < 4; k++) {
    float w = aWeight[k];
    if ((j[k] >= uArms.x && j[k] <= uArms.y) || (j[k] >= uArms.z && j[k] <= uArms.w)) arm += w;
    if (k == 0 || w == 0.0) continue;
    vec4 q = uDQ[j[k] * 2]; if (dot(q, r0) < 0.0) w = -w;
    r += q * w; t += uDQ[j[k] * 2 + 1] * w;
  }
  float l = 1.0 / length(r); r *= l; t *= l;
  vec3 n = aNor.xyz;
  vNor = n + 2.0 * cross(r.xyz, cross(r.xyz, n) + r.w * n);
  vec3 w = p + 2.0 * cross(r.xyz, cross(r.xyz, p) + r.w * p) + 2.0 * (r.w * t.xyz - t.w * r.xyz + cross(r.xyz, t.xyz));
  vRest = p; vRestN = n; vUV = uSpan.xy + aUV * uSpan.zw; vArm = arm;
  // How open the place is to the light sits in the fourth byte, stored without sign.
  float o = aNor.w * 127.0; vAO = (o < 0.0 ? o + 256.0 : o) / 255.0;
  if (uMirror > 0.5) { w.y = -w.y; vNor.y = -vNor.y; }
  vPos = w; gl_Position = uVP * vec4(w, 1.0);
}
`;
const DEPTH_FS = `${HEAD}
in vec2 vUV; uniform sampler2D uTex; uniform float uCut; void main() { if (uCut > 0.5 && texture(uTex, vUV).a < 0.5) discard; }
`;

/* What the light does to a surface – shared by figure, cat and equipment. */
const LIGHT = `
uniform vec3 uEye; uniform vec3 uSun; uniform vec3 uKey; uniform vec3 uSky; uniform vec3 uBounce; uniform vec3 uFill; uniform vec3 uRimA; uniform vec3 uRimB; uniform vec3 uTone;
float D(float nh, float a) { float b = nh * nh * (a - 1.0) + 1.0; return a / (3.14159 * b * b); }
vec3 around(vec3 n) { return mix(uBounce, uSky, smoothstep(-1.0, 1.0, n.y)); }
/* Two lights from behind, left and right: they draw the outline, so the body reads from afar. */
vec3 rim(vec3 n, vec3 v, float w) {
  float fr = pow(1.0 - max(dot(n, v), 0.0), 2.6); vec3 side = normalize(cross(vec3(0.0, 1.0, 0.0), v));
  float s = dot(n, side); return (uRimA * smoothstep(-0.1, 0.9, s) + uRimB * smoothstep(-0.1, 0.9, -s) + (uRimA + uRimB) * 0.35 * max(n.y, 0.0)) * fr * w;
}
`;

/*
 * Kinds (uKind): 0 body – skin and the kit on it · 1 hair · 2 shoe · 3 eye · 4 lashes and brows.
 * The kit is a function of the resting body (uBody: heights of hips and shoulders, half width of the shoulders,
 * height of the ankles; metres): leggings with a waistband and a side panel, a top with straps – hems are lines on
 * the body and stay sharp in every close-up.
 */
const SKIN_FS = `${HEAD}
in vec3 vPos; in vec3 vNor; in vec3 vRest; in vec3 vRestN; in vec2 vUV; in float vAO; in float vArm; out vec4 oCol;
uniform sampler2D uTex; uniform float uKind; uniform vec3 uHairA; uniform vec3 uHairB; uniform vec2 uHairLight; uniform vec4 uBody; uniform float uKit; uniform float uTime;
uniform vec3 uTop; uniform vec3 uLegs; uniform vec3 uTrim; uniform vec3 uSkinTint; uniform float uIris; uniform vec3 uBrow; uniform float uMirror; uniform float uFade;
uniform vec4 uHeatA[16]; uniform vec4 uHeatB[16]; uniform int uHeatN; uniform float uHeat; uniform vec3 uHeatCol;
${LIGHT}${SHADOW}${TONE}
vec3 rgb2hsv(vec3 c) { vec4 K = vec4(0.0, -1.0 / 3.0, 2.0 / 3.0, -1.0); vec4 p = mix(vec4(c.bg, K.wz), vec4(c.gb, K.xy), step(c.b, c.g)); vec4 q = mix(vec4(p.xyw, c.r), vec4(c.r, p.yzx), step(p.x, c.r)); float d = q.x - min(q.w, q.y); return vec3(abs(q.z + (q.w - q.y) / (6.0 * d + 1e-10)), d / (q.x + 1e-10), q.x); }
vec3 hsv2rgb(vec3 c) { vec3 p = abs(fract(c.xxx + vec3(1.0, 2.0 / 3.0, 1.0 / 3.0)) * 6.0 - 3.0); return c.z * mix(vec3(1.0), clamp(p - 1.0, 0.0, 1.0), c.y); }
float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p) { vec2 i = floor(p); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y); }
/* > 0 inside, metres from the hem. */
float legsAt(vec3 p) {
  float waist = uBody.x + (uKit < 0.5 ? 0.15 : 0.1) - 0.02 * tanh(p.x / 0.05);
  float hem = uKit < 0.5 ? uBody.w + 0.045 : uBody.x - 0.33;
  return min(min(waist - p.y, p.y - hem), (0.5 - vArm) * 0.1);
}
float topAt(vec3 p) {
  float sh = uBody.y; float ax = abs(p.z);
  float under = uKit < 0.5 ? sh - 0.175 : uBody.x + 0.06;
  float ka = clamp((p.y - (sh - 0.1)) / 0.1, 0.0, 1.0); ka = ka * ka * (3.0 - 2.0 * ka);
  float arm = mix(uBody.z * 1.35, uBody.z * (uKit < 0.5 ? 0.7 : 0.84), ka);
  float scoop = sh - (p.x > 0.0 ? (uKit < 0.5 ? 0.022 : 0.045) : (uKit < 0.5 ? 0.11 : 0.02));
  float neck = uBody.z * (uKit < 0.5 ? 0.43 : 0.42) * sqrt(clamp((p.y - scoop) / 0.075, 0.0, 1.0));
  return min(min(min(p.y - under, sh + 0.13 - p.y), min(arm - ax, p.y > scoop ? ax - neck : 1.0)), (0.5 - vArm) * 0.1);
}
/* The mark on the kit: a cat's head, two ears. */
float cat(vec2 q) {
  float head = length(q * vec2(0.92, 1.12)) - 0.6; vec2 e = vec2(abs(q.x) - 0.36, q.y - 0.5); float ear = max(abs(e.x) * 1.7 + e.y - 0.42, -e.y - 0.3);
  return min(head, ear);
}
void main() {
  if (uMirror > 0.5 && vPos.y > 0.0) discard;
  vec4 t = texture(uTex, vUV); float alpha = 1.0;
  vec3 v = normalize(uEye - vPos); vec3 n = normalize(vNor); if (dot(n, v) < 0.0) n = -n;
  if (uKind > 0.5 && (uKind < 1.5 || uKind > 2.5)) { alpha = uKind > 2.5 && uKind < 3.5 ? step(0.5, t.a) : clamp((t.a - 0.42) / max(fwidth(t.a), 0.02) + 0.5, 0.0, 1.0); if (alpha < 0.05) discard; }
  vec3 alb; float rough = 0.5; float spec = 0.04; float skin = 0.0; float fuzz = 0.0; float cloth = 0.0;
  if (uKind < 0.5) {
    alb = pow(t.rgb * uSkinTint, vec3(2.2)); skin = 1.0; rough = 0.46; spec = 0.028;
    float dl = legsAt(vRest); float dt = topAt(vRest); float aa = max(fwidth(vRest.y) + fwidth(vRest.z), 0.0004);
    float kl = smoothstep(-aa, aa, dl); float kt = smoothstep(-aa, aa, dt); float d = max(dl, dt); cloth = max(kl, kt);
    if (cloth > 0.0) {
      vec3 c = dt > dl ? uTop : uLegs;
      if (dt <= dl) {
        // Leggings: a wide waistband, a panel down the outside of the leg with a fine bright seam, the hem.
        float waist = uBody.x + (uKit < 0.5 ? 0.15 : 0.1) - 0.02 * tanh(vRest.x / 0.05);
        float band = smoothstep(waist - 0.062, waist - 0.06, vRest.y);
        float out1 = sign(vRest.z) * vRestN.z; float lineX = vRestN.x + 0.12 * sin((vRest.y - uBody.w) * 5.0);
        float panel = smoothstep(0.16, 0.2, out1) * (1.0 - smoothstep(0.42, 0.46, abs(lineX))) * (1.0 - band);
        float w = fwidth(lineX) * 1.4; float seam = smoothstep(w + 0.035, 0.035, abs(abs(lineX) - 0.44)) * smoothstep(0.16, 0.24, out1) * (1.0 - band);
        c = mix(c, c * 1.75 + 0.012, panel); c = mix(c, uTrim, seam * 0.85);
        c = mix(c, c * 1.35 + 0.008, band); c = mix(c, uTrim, smoothstep(0.0022, 0.0008, abs(vRest.y - waist + 0.061)));
        vec2 q = vec2(-(vRest.z + uBody.z * 0.44) , vRest.y - waist + 0.092) / 0.0125;
        if (vRest.x > 0.0) c = mix(c, uTrim, (1.0 - smoothstep(-0.06, 0.06, cat(q))));
      } else {
        float under = uKit < 0.5 ? uBody.y - 0.175 : uBody.x + 0.06;
        if (uKit < 0.5) { c = mix(c, c * 0.72, 1.0 - smoothstep(0.024, 0.026, vRest.y - under)); c = mix(c, uTrim, smoothstep(0.0018, 0.0006, abs(vRest.y - under - 0.027)) * 0.8); }
        // A tone darker at the sides: a second fabric.
        if (uKit > 0.5) c = mix(c, c * 0.8, smoothstep(0.62, 0.66, abs(vRestN.z)));
        vec2 q = (uKit < 0.5 ? vec2(-(vRest.z + uBody.z * 0.57), vRest.y - uBody.y - 0.03) : vec2(-(vRest.z + uBody.z * 0.3), vRest.y - uBody.y + 0.075)) / 0.012;
        if (vRest.x > 0.0) c = mix(c, uTrim, 1.0 - smoothstep(-0.06, 0.06, cat(q)));
      }
      // The hem is stitched: a fold a few millimetres wide that catches the light.
      float fold = smoothstep(0.0075, 0.006, d) * smoothstep(0.0, 0.0012, d); c *= 1.0 - 0.22 * smoothstep(0.0012, 0.0004, abs(d - 0.0072)); c *= 1.0 + 0.12 * fold;
      float knit = noise(vRest.zy * vec2(900.0, 900.0)) * 0.5 + noise(vRest.xy * 700.0) * 0.5;
      c *= 0.96 + 0.08 * knit;
      alb = mix(alb, c, cloth); skin = 1.0 - cloth; rough = mix(rough, 0.62, cloth); spec = mix(spec, 0.035, cloth); fuzz = cloth;
    } else {
      // The cloth lies on the skin: a hint of shadow under its edge.
      alb *= 1.0 - 0.32 * smoothstep(-0.007, 0.0, d);
    }
  } else if (uKind < 1.5) {
    // The picture gives the strands, the figure the two colours between which they run.
    alb = mix(uHairA, uHairB, smoothstep(uHairLight.x, uHairLight.y, dot(t.rgb, vec3(0.3, 0.59, 0.11)))); rough = 0.58; spec = 0.03;
  } else if (uKind < 2.5) {
    // The shoe in its own space: along the foot, across it, and how high in which of its parts (upper · sock · foam sole).
    float u = vUV.x * 0.3 - 0.1; float l = (vAO - 0.5) * 0.12; float part = vUV.y; rough = 0.72; fuzz = 0.35; spec = 0.03;
    if (part < 0.5) {
      float h = part / 0.49 * 0.13; float al = abs(l);
      float knit = 0.5 + 0.5 * sin(u * 2600.0 + 1.6 * sin(l * 1500.0)) * sin(l * 2100.0 + h * 1300.0); float fine = 1.0 - smoothstep(0.35, 1.0, fwidth(u) * 420.0);
      alb = uTop * mix(1.0, 0.86 + 0.2 * knit, fine);
      // Toe cap and heel counter are smoother and deeper in colour.
      float cap = smoothstep(0.142, 0.146, u + 0.35 * h); float heel = 1.0 - smoothstep(-0.034, -0.030, u + 0.42 * (h - 0.05)); alb = mix(alb, uTop * 0.62, max(cap, heel) * 0.9);
      // A sweep in the colour of the trim from the heel to the laces.
      float mid = 0.036 + (u + 0.03) * 0.42; float wide = mix(0.0045, 0.0105, clamp((u + 0.03) / 0.09, 0.0, 1.0));
      float sweep = (1.0 - smoothstep(wide - 0.0008, wide + 0.0008, abs(h - mid))) * smoothstep(-0.036, -0.030, u) * (1.0 - smoothstep(0.056, 0.060, u)); alb = mix(alb, uTrim, sweep * step(0.012, al));
      // Tongue and laces on the instep, the row of eyelets beside them.
      float top = smoothstep(0.022, 0.025, u) * (1.0 - smoothstep(0.124, 0.13, u)); float w = mix(0.017, 0.0135, clamp((u - 0.03) / 0.09, 0.0, 1.0));
      float tongue = top * (1.0 - smoothstep(w - 0.0006, w + 0.0006, al)); float eye = top * smoothstep(w - 0.0006, w, al) * (1.0 - smoothstep(w + 0.005, w + 0.0056, al)) * step(0.001, w);
      alb = mix(alb, uTop * 0.5, tongue); alb = mix(alb, uTop * 0.72, eye);
      float row = fract((u - 0.03 + al * 0.18) / 0.0135); float lace = smoothstep(0.16, 0.24, row) * (1.0 - smoothstep(0.62, 0.70, row)) * top * (1.0 - smoothstep(w + 0.0024, w + 0.003, al)) * step(0.001, w);
      alb = mix(alb, vec3(0.86) * (0.72 + 0.28 * sin(3.1416 * clamp((row - 0.2) / 0.46, 0.0, 1.0))), lace);
      alb = mix(alb, uTop * 0.34, smoothstep(0.0935, 0.096, h) * (1.0 - smoothstep(0.012, 0.018, u)));
    } else if (part < 0.755) {
      // The sock: white, ribbed, two rings in the colours of the kit.
      float h = 0.04 + (part - 0.51) / 0.23 * 0.22; float rib = 0.5 + 0.5 * sin(atan(l, u - 0.005) * 46.0); float fine = 1.0 - smoothstep(0.2, 0.8, fwidth(atan(l, abs(u - 0.005))) * 16.0);
      alb = vec3(0.80, 0.81, 0.84) * mix(0.93, 0.84 + 0.18 * rib, fine); fuzz = 0.6;
      alb = mix(alb, uTop, smoothstep(0.1995, 0.2005, h) * (1.0 - smoothstep(0.2075, 0.2085, h))); alb = mix(alb, uLegs * 1.4 + 0.01, smoothstep(0.1875, 0.1885, h) * (1.0 - smoothstep(0.1955, 0.1965, h)));
      alb *= 1.0 - 0.45 * (1.0 - smoothstep(0.09, 0.115, h));
    } else {
      // The foam: white, a groove round it, rubber below with bars across.
      float h = ((part - 0.76) / 0.23 - 0.12) / 0.88; alb = vec3(0.86, 0.87, 0.89); fuzz = 0.0; rough = 0.55;
      alb *= 1.0 - 0.28 * (1.0 - smoothstep(0.02, 0.05, abs(h - 0.62)));
      alb = mix(uTrim * 0.9, alb, smoothstep(0.17, 0.2, h)); if (h < 0.0) { float bar = smoothstep(0.1, 0.2, abs(fract(u / 0.018 + 1.5 * abs(l) / 0.06) - 0.5)); alb = mix(uTrim * 0.45, uTrim * 0.95, bar); rough = 0.85; }
    }
  } else if (uKind < 3.5) {
    vec3 c = t.rgb; vec3 h = rgb2hsv(c); if (h.y > 0.22) c = hsv2rgb(vec3(fract(h.x + uIris), min(h.y * 1.15, 1.0), h.z)); alb = pow(c, vec3(2.2)); rough = 0.12; spec = 0.05;
  } else { alb = pow(t.rgb * vec3(0.62, 0.5, 0.42), vec3(2.2)) + uBrow; }

  float ao = mix(0.35, 1.0, vAO); if (uKind > 0.5) ao = 1.0;
  float nl = dot(n, uSun); float lit = uMirror > 0.5 ? 1.0 : shadowAt(vPos + n * 0.012, 0.0016, uKind > 2.5 ? 1.0 : 2.2);
  vec3 key = uKey * lit;
  // Skin lets light in: it is warm where light turns to shade.
  vec3 wrap = mix(vec3(clamp(nl, 0.0, 1.0)), clamp((nl + vec3(0.42, 0.18, 0.12)) / vec3(1.42, 1.18, 1.12), 0.0, 1.0), skin);
  if (uKind > 0.5 && uKind < 1.5) wrap = vec3(clamp((nl + 0.45) / 1.45, 0.0, 1.0));
  vec3 fill = uFill * pow(max(dot(n, normalize(v + vec3(0.0, 0.35, 0.0))), 0.0), 1.3);
  // Close to the floor its colour comes up.
  float low = 1.0 - smoothstep(0.0, 0.35, abs(vPos.y));
  vec3 amb = around(n) * (1.0 - 0.28 * low * smoothstep(0.2, -0.8, n.y));
  vec3 col = alb * (amb * ao + key * wrap + fill * mix(1.0, ao, 0.6));
  vec3 h = normalize(uSun + v); float nh = max(dot(n, h), 0.0); float a = rough * rough; a *= a;
  col += key * spec * D(nh, a) * clamp(nl, 0.0, 1.0) * mix(1.0, ao, 0.7);
  if (skin > 0.0) col += key * skin * 0.012 * D(nh, 0.02) * clamp(nl, 0.0, 1.0);
  if (uKind > 0.5 && uKind < 1.5) {
    // Hair shines in bands across the strands.
    vec3 T = normalize(cross(n, cross(vec3(0.15, 1.0, 0.0), n))); float th = dot(T, h); col += (key * 0.5 + uSky * 0.12) * (alb * 1.6 + 0.05) * pow(max(1.0 - th * th, 0.0), 42.0) * (0.55 + 0.45 * t.r);
  }
  float fr = pow(1.0 - max(dot(n, v), 0.0), 4.0);
  col += alb * fuzz * fr * (uSky + uKey * 0.3) * 1.1;
  col += rim(n, v, ao) * (0.22 + 0.9 * alb);
  if (uKind > 2.5 && uKind < 3.5) { col = alb * (uSky * 0.55 + uFill * 0.6 + key * 0.35); vec3 rr = reflect(-v, n); col += vec3(0.9) * smoothstep(0.965, 0.985, dot(rr, normalize(vec3(0.35, 0.75, 0.25) + v))); }
  // Muscles at work: warmth from inside, in the shape of the muscle.
  if (uHeat > 0.0 && uKind < 0.5) {
    float g = 0.0; float full = 1.0;
    for (int i = 0; i < uHeatN; i++) {
      vec3 A = uHeatA[i].xyz; vec3 ab = uHeatB[i].xyz - A; float k = clamp(dot(vRest - A, ab) / max(dot(ab, ab), 1e-6), 0.0, 1.0);
      float thick = uHeatA[i].w * (0.62 + 0.38 * sin(3.14159 * k)); float dd = length(vRest - A - ab * k) / thick; float gi = uHeatB[i].w * (1.0 - smoothstep(0.55, 1.1, dd)); if (gi > g) { g = gi; full = uHeatB[i].w; }
    }
    float fibre = 0.86 + 0.14 * noise(vec2(atan(vRest.z, vRest.x) * 34.0, vRest.y * 9.0));
    float gl = g * uHeat * fibre; float bare = skin; vec3 hot = mix(uHeatCol * vec3(0.92, 0.72, 0.4), uHeatCol * vec3(0.78, 0.3, 0.45), bare); gl = 1.0 - pow(1.0 - min(gl, 1.0), 1.7);
    col = mix(col, hot * (0.5 + 0.5 * max(dot(n, v), 0.0)) * (0.5 + 0.4 * min(dot(col, vec3(0.6)), 1.2)), gl * mix(0.94, 0.74, bare)); col += hot * gl * mix(0.12, 0.04, bare);
    // The edge of the muscle: a fine line of light, so it reads on every colour.
    float e = g / full; float line = smoothstep(0.02, 0.16, e) * (1.0 - smoothstep(0.2, 0.44, e)) * full * full; col += vec3(1.0, 0.66, 0.4) * line * uHeat * 0.12;
  }
  if (uMirror > 0.5) { alpha *= uFade * exp(vPos.y * 5.5); oCol = vec4(tone(col) * alpha, alpha); return; }
  oCol = vec4(tone(col) * alpha, alpha);
}
`;

/* ---- Cat, equipment, confetti ---- */
const MESH_VS = `${HEAD}
in vec3 aPos; in vec3 aNor; in vec3 aCol; in vec2 aMat; uniform mat4 uVP; uniform float uMirror;
out vec3 vPos; out vec3 vNor; out vec3 vCol; out vec2 vMat;
void main() { vPos = aPos; vNor = aNor; if (uMirror > 0.5) { vPos.y = -vPos.y; vNor.y = -vNor.y; } vCol = aCol; vMat = aMat; gl_Position = uVP * vec4(vPos, 1.0); }
`;
const MESH_FS = `${HEAD}
in vec3 vPos; in vec3 vNor; in vec3 vCol; in vec2 vMat; out vec4 oCol; uniform float uFlat; uniform float uMirror; uniform float uFade;
${LIGHT}${SHADOW}${TONE}
void main() {
  if (uFlat > 0.5) { oCol = vec4(tone(vCol * 1.15), 1.0); return; }
  vec3 n = normalize(vNor); vec3 v = normalize(uEye - vPos); float nl = dot(n, uSun); float lit = uMirror > 0.5 ? 1.0 : shadowAt(vPos + n * 0.012, 0.0016, 2.2);
  float soft = vMat.y; float wrap = mix(clamp(nl, 0.0, 1.0), clamp((nl + 0.35) / 1.35, 0.0, 1.0), soft);
  vec3 fill = uFill * max(dot(n, normalize(v + vec3(0.0, 0.35, 0.0))), 0.0);
  vec3 col = vCol * (around(n) + uKey * lit * wrap + fill);
  vec3 h = normalize(uSun + v); float r = mix(0.38, 0.8, soft); r *= r; col += uKey * lit * mix(0.06, 0.02, soft) * D(max(dot(n, h), 0.0), r * r) * clamp(nl, 0.0, 1.0);
  float fr = pow(1.0 - max(dot(n, v), 0.0), 3.0); col += vCol * soft * fr * uSky; col += rim(n, v, 1.0) * (0.2 + 0.8 * vCol);
  col = mix(col, vCol * 1.6, vMat.x);
  float a = 1.0; if (uMirror > 0.5) a = uFade * exp(vPos.y * 5.5);
  oCol = vec4(tone(col) * a, a);
}
`;
const MESH_DEPTH_FS = `${HEAD}
void main() {}
`;

/* ---- Trails: ribbons that face the camera; x along the way, y across ---- */
const TRAIL_VS = `${HEAD}
in vec3 aPos; in vec4 aCol; in vec2 aAt; uniform mat4 uVP; out vec4 vCol; out vec2 vAt; void main() { vCol = aCol; vAt = aAt; gl_Position = uVP * vec4(aPos, 1.0); }
`;
const TRAIL_FS = `${HEAD}
in vec4 vCol; in vec2 vAt; out vec4 oCol;
void main() { float y = abs(vAt.y); float core = 1.0 - smoothstep(0.18, 0.42, y); float glow = pow(1.0 - min(y, 1.0), 2.2); float a = vCol.a * (core * 0.85 + glow * 0.4); vec3 c = mix(vCol.rgb, vec3(1.0), core * 0.55); oCol = vec4(c * a, a * 0.55); }
`;

const KIND = { skin: 0, hair: 1, shoe: 2, eye: 3, lash: 4 };

/* ------------------------------ Matrices ------------------------------ */

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/** View-projection (column-major) and the camera axes for a camera { eye, target, fov (degrees, vertical), shift? [x, y] in −1…1 }. */
export function cameraOf(cam, aspect, near = 0.1, far = 80) {
  const f = norm(sub(cam.target, cam.eye));
  const r = norm(cross(f, [0, 1, 0]));
  const u = cross(r, f);
  const t = Math.tan((cam.fov * Math.PI / 180) / 2);
  const sy = 1 / t; const sx = sy / aspect;
  const a = (far + near) / (near - far); const b = (2 * far * near) / (near - far);
  const e = cam.eye;
  // P · V, written out (V rows: r, u, −f).
  const vp = new Float32Array([
    sx * r[0], sy * u[0], -a * f[0], f[0],
    sx * r[1], sy * u[1], -a * f[1], f[1],
    sx * r[2], sy * u[2], -a * f[2], f[2],
    -sx * dot(r, e), -sy * dot(u, e), a * dot(f, e) + b, -dot(f, e),
  ]);
  // A shifted picture (the subject off the middle of the canvas): x and y move by a share of w.
  const sh = cam.shift || [0, 0];
  for (let c = 0; c < 4; c++) { vp[c * 4] += sh[0] * vp[c * 4 + 3]; vp[c * 4 + 1] += sh[1] * vp[c * 4 + 3]; }
  return { vp, f, shift: sh, r: [r[0] * t * aspect, r[1] * t * aspect, r[2] * t * aspect], u: [u[0] * t, u[1] * t, u[2] * t] };
}
/** The light's view: parallel rays along −sun, a square of half width `h` round `c`. */
function lightOf(sun, c, h) {
  const f = [-sun[0], -sun[1], -sun[2]]; const r = norm(cross(f, Math.abs(f[1]) > 0.95 ? [1, 0, 0] : [0, 1, 0])); const u = cross(r, f); const d = 4;
  return new Float32Array([r[0] / h, u[0] / h, f[0] / d, 0, r[1] / h, u[1] / h, f[1] / d, 0, r[2] / h, u[2] / h, f[2] / d, 0, -dot(r, c) / h, -dot(u, c) / h, -dot(f, c) / d, 1]);
}

/** Where a point lands on the screen: [x, y] in 0…1 from the top left, and whether it is in front of the camera. */
export function projectPoint(vp, p) {
  const w = vp[3] * p[0] + vp[7] * p[1] + vp[11] * p[2] + vp[15];
  const x = (vp[0] * p[0] + vp[4] * p[1] + vp[8] * p[2] + vp[12]) / w;
  const y = (vp[1] * p[0] + vp[5] * p[1] + vp[9] * p[2] + vp[13]) / w;
  return { x: x * 0.5 + 0.5, y: 0.5 - y * 0.5, front: w > 0 };
}

/* ------------------------------ Stage ------------------------------ */

let lastError = '';
/** Why the last `createStage()` gave no stage (empty when it did). */
export const stageError = () => lastError;

function compile(gl, type, src) {
  const s = gl.createShader(type);
  gl.shaderSource(s, src); gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) { const log = gl.getShaderInfoLog(s); gl.deleteShader(s); throw new Error(`shader: ${log}`); }
  return s;
}
function program(gl, vs, fs, attribs) {
  const p = gl.createProgram();
  gl.attachShader(p, compile(gl, gl.VERTEX_SHADER, vs)); gl.attachShader(p, compile(gl, gl.FRAGMENT_SHADER, fs));
  attribs.forEach((name, i) => gl.bindAttribLocation(p, i, name));
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(`program: ${gl.getProgramInfoLog(p)}`);
  const u = {};
  const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
  for (let i = 0; i < n; i++) { const info = gl.getActiveUniform(p, i); const name = info.name.replace(/\[0\]$/, ''); u[name] = gl.getUniformLocation(p, name); }
  return { p, u };
}
const SHADOW_SIZE = 1024;
const SKIN_ATTR = ['aPos', 'aNor', 'aUV', 'aJoint', 'aWeight', 'aM0', 'aM1'];
export const TRAIL_STRIDE = 9;

/**
 * The stage on a canvas (`clear`: a see-through picture without a backdrop, for tiles). `draw(frame)` paints one picture:
 *   cam      { eye, target, fov, shift? }
 *   world    a key of WORLDS, null = no backdrop (only the shadow on the floor)
 *   tone     colour of the studio (linear rgb): the category of the exercise
 *   time, beat (0…1, falls after each beat), centre [x, y, z] of the figure, reach (half width of what throws shadows)
 *   mat      [cx, cz, half x, half z] or null
 *   ring     { at: [x, z], r, progress 0…1, pulse 0…1, light 0…1 }
 *   figures  [{ dq, face: [blink, smile], palette, heat: { caps: [[ax, ay, az, radius, bx, by, bz, weight]…], level }, fade? }]
 *   meshes   [mesh…] (stage-mesh.js; `flat` = unlit, `noShadow`, `noMirror`)
 *   trail    { v: Float32Array, n (vertices, triangle strips joined) }
 */
export function createStage(canvas, { clear = false } = {}) {
  const opts = { alpha: clear, premultipliedAlpha: true, antialias: true, depth: true, powerPreference: 'high-performance', preserveDrawingBuffer: clear };
  let gl = null; lastError = '';
  try { gl = canvas.getContext('webgl2', opts); } catch { gl = null; }
  if (!gl) { lastError = 'WebGL 2'; return null; }
  let res = null; let lost = false; let modelSrc = null;

  function build() {
    const r = { worlds: {} };
    r.skin = program(gl, SKIN_VS, SKIN_FS, SKIN_ATTR); r.skinDepth = program(gl, SKIN_VS, DEPTH_FS, SKIN_ATTR);
    r.mesh = program(gl, MESH_VS, MESH_FS, ['aPos', 'aNor', 'aCol', 'aMat']); r.meshDepth = program(gl, MESH_VS, MESH_DEPTH_FS, ['aPos', 'aNor', 'aCol', 'aMat']);
    r.trail = program(gl, TRAIL_VS, TRAIL_FS, ['aPos', 'aCol', 'aAt']);
    r.quadVao = gl.createVertexArray(); gl.bindVertexArray(r.quadVao);
    const quad = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, quad); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    const s = STRIDE * 4;
    r.meshVao = gl.createVertexArray(); gl.bindVertexArray(r.meshVao); r.vbo = gl.createBuffer(); r.ibo = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, r.vbo); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, r.ibo);
    [[3, 0], [3, 12], [3, 24], [2, 36]].forEach(([n, o], i) => { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, n, gl.FLOAT, false, s, o); });
    r.trailVao = gl.createVertexArray(); gl.bindVertexArray(r.trailVao); r.tbo = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, r.tbo);
    [[3, 0], [4, 12], [2, 28]].forEach(([n, o], i) => { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, n, gl.FLOAT, false, TRAIL_STRIDE * 4, o); });
    gl.bindVertexArray(null);
    r.depth = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, r.depth);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.DEPTH_COMPONENT24, SHADOW_SIZE, SHADOW_SIZE, 0, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, null);
    for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE], [gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    r.fbo = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, r.fbo); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, r.depth, 0);
    gl.drawBuffers([gl.NONE]); gl.readBuffer(gl.NONE); gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    r.model = null;
    return r;
  }
  function worldProgram(id) {
    if (!res.worlds[id]) res.worlds[id] = program(gl, QUAD_VS, `${HEAD}${SHADOW}${TONE}${PRELUDE}${WORLDS[id].glsl}${WORLDS[id].finish || FINISH}`, ['aPos']);
    return res.worlds[id];
  }
  try { res = build(); worldProgram(clear ? 'clear' : DEFAULT_WORLD); } catch (e) { lastError = String(e.message || e); console.warn('[stage]', lastError); return null; }

  /* ---- The trainer model: its meshes and textures on the graphics card ---- */
  function textureOf(img) {
    const tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, tex);
    if (!img) { gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([255, 255, 255, 255])); return tex; }
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, img); gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    const any = gl.getExtension('EXT_texture_filter_anisotropic'); if (any) gl.texParameteri(gl.TEXTURE_2D, any.TEXTURE_MAX_ANISOTROPY_EXT, 4);
    return tex;
  }
  function upload() {
    if (!modelSrc) return;
    const { model, images } = modelSrc; const { rig } = model;
    const parts = model.meshes.map((m) => {
      const vao = gl.createVertexArray(); gl.bindVertexArray(vao);
      const vbo = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, vbo); gl.bufferData(gl.ARRAY_BUFFER, m.data, gl.STATIC_DRAW);
      const S = VERTEX_BYTES;
      gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, S, 0);
      // Normal (signed bytes) – the fourth byte, how open the place is to the light, comes separately as unsigned.
      gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 4, gl.BYTE, true, S, 12);
      gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 2, gl.UNSIGNED_SHORT, true, S, 16);
      gl.enableVertexAttribArray(3); gl.vertexAttribIPointer(3, 4, gl.UNSIGNED_BYTE, S, 20);
      gl.enableVertexAttribArray(4); gl.vertexAttribPointer(4, 4, gl.UNSIGNED_BYTE, true, S, 24);
      FACE.forEach((name, k) => {
        const d = m.morphs[name]; if (!d) { gl.disableVertexAttribArray(5 + k); return; }
        const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, d, gl.STATIC_DRAW); gl.enableVertexAttribArray(5 + k); gl.vertexAttribPointer(5 + k, 3, gl.FLOAT, false, 0, 0);
      });
      const ibo = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, m.indices, gl.STATIC_DRAW);
      gl.bindVertexArray(null);
      return { vao, tex: textureOf(m.texture ? images[m.texture] : null), count: m.indices.length, kind: KIND[m.kind], span: m.span, light: m.light };
    });
    const { ix } = rig;
    res.model = {
      parts, fit: [model.scale, ...model.offset], kit: model.kit === 'tank' ? 1 : 0,
      body: [rig.rest[ix.thigh_r][1], rig.shoulderH, rig.shoulderW, rig.ankleH],
      arms: [ix.uarm_l, ix.pinky3_l, ix.uarm_r, ix.pinky3_r],
    };
  }
  /** Gives the stage the trainer model (skeleton.js parseModel) and its texture images by file name. */
  function setModel(model, images) {
    modelSrc = { model, images };
    try { upload(); return true; } catch (e) { lastError = String(e.message || e); res.model = null; modelSrc = null; return false; }
  }

  const onLost = (e) => { e.preventDefault(); lost = true; };
  const onBack = () => { try { res = build(); upload(); lost = false; } catch { lost = true; } };
  canvas.addEventListener('webglcontextlost', onLost);
  canvas.addEventListener('webglcontextrestored', onBack);

  function resize(cssW, cssH, dpr = 1) {
    const w = Math.max(2, Math.round(cssW * dpr)); const h = Math.max(2, Math.round(cssH * dpr));
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
  }

  const heatA = new Float32Array(64); const heatB = new Float32Array(64);
  function setLight(u, L, frame, light) {
    gl.uniform3fv(u.uEye, frame.cam.eye); gl.uniform3fv(u.uSun, L.sun); gl.uniform3fv(u.uKey, L.key); gl.uniform3fv(u.uSky, L.sky); gl.uniform3fv(u.uBounce, L.bounce); gl.uniform3fv(u.uFill, L.fill);
    gl.uniform3fv(u.uRimA, L.rim); gl.uniform3fv(u.uRimB, L.rimB || L.rim);
    gl.uniformMatrix4fv(u.uLight, false, light); gl.uniform1i(u.uShadow, 1);
  }
  function drawFigure(p, fig, vp, mirror, L, frame, light) {
    const M = res.model; const u = p.u; gl.useProgram(p.p);
    gl.uniformMatrix4fv(u.uVP, false, vp); gl.uniform4fv(u.uDQ, fig.dq); gl.uniform4fv(u.uFit, M.fit); gl.uniform4iv(u.uArms, M.arms); gl.uniform1f(u.uMirror, mirror ? 1 : 0);
    const face = fig.face || [0, 0]; gl.uniform2f(u.uMorph, face[0] || 0, face[1] || 0); gl.uniform1i(u.uTex, 0); gl.activeTexture(gl.TEXTURE0);
    if (!L) {
      for (const m of M.parts) { if (m.kind > 2) continue; gl.uniform1f(u.uCut, m.kind === 1 ? 1 : 0); gl.bindTexture(gl.TEXTURE_2D, m.tex); gl.bindVertexArray(m.vao); gl.drawElements(gl.TRIANGLES, m.count, gl.UNSIGNED_SHORT, 0); }
      return;
    }
    const pal = fig.palette; setLight(u, L, frame, light);
    gl.uniform4fv(u.uBody, M.body); gl.uniform1f(u.uKit, M.kit); gl.uniform3fv(u.uTop, pal.top); gl.uniform3fv(u.uLegs, pal.legs); gl.uniform3fv(u.uTrim, pal.trim); gl.uniform3fv(u.uSkinTint, pal.skin || [1, 1, 1]);
    gl.uniform3fv(u.uHairA, pal.hair[0]); gl.uniform3fv(u.uHairB, pal.hair[1]); gl.uniform1f(u.uIris, pal.iris || 0); gl.uniform3fv(u.uBrow, pal.brow || [0, 0, 0]); gl.uniform1f(u.uTime, frame.time || 0); gl.uniform1f(u.uFade, mirror ? L.gloss || 0 : 1);
    const heat = fig.heat && fig.heat.level > 0 ? fig.heat : null; const n = heat ? Math.min(16, heat.caps.length) : 0;
    for (let i = 0; i < n; i++) { const c = heat.caps[i]; heatA.set([c[0], c[1], c[2], c[3]], i * 4); heatB.set([c[4], c[5], c[6], c[7]], i * 4); }
    gl.uniform1i(u.uHeatN, n); gl.uniform1f(u.uHeat, heat ? heat.level : 0); if (n) { gl.uniform4fv(u.uHeatA, heatA); gl.uniform4fv(u.uHeatB, heatB); } gl.uniform3fv(u.uHeatCol, L.heat || [1.6, 0.42, 0.08]);
    for (const pass of [0, 1]) for (const m of M.parts) {
      const cut = m.kind === 1 || m.kind === 4; if (cut !== (pass === 1) || (mirror && m.kind > 2)) continue;
      if (cut && !mirror) gl.enable(gl.SAMPLE_ALPHA_TO_COVERAGE);
      gl.uniform1f(u.uKind, m.kind); gl.uniform4fv(u.uSpan, m.span); if (m.kind === 1) gl.uniform2fv(u.uHairLight, m.light); gl.bindTexture(gl.TEXTURE_2D, m.tex); gl.bindVertexArray(m.vao); gl.drawElements(gl.TRIANGLES, m.count, gl.UNSIGNED_SHORT, 0);
      gl.disable(gl.SAMPLE_ALPHA_TO_COVERAGE);
    }
  }
  function putMesh(m) {
    gl.bindVertexArray(res.meshVao); gl.bindBuffer(gl.ARRAY_BUFFER, res.vbo); gl.bufferData(gl.ARRAY_BUFFER, m.v.subarray(0, m.nv * STRIDE), gl.DYNAMIC_DRAW);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, m.i.subarray(0, m.ni), gl.DYNAMIC_DRAW); gl.drawElements(gl.TRIANGLES, m.ni, gl.UNSIGNED_SHORT, 0);
  }

  function draw(frame) {
    if (lost || gl.isContextLost()) return null;
    const W = canvas.width; const H = canvas.height; const cam = cameraOf(frame.cam, W / H);
    const id = clear ? 'clear' : WORLDS[frame.world] ? frame.world : DEFAULT_WORLD; const def = WORLDS[id]; const tone = frame.tone || [0.1, 0.5, 0.45];
    const L = def.light(tone); const prog = worldProgram(id);
    const figures = res.model ? (frame.figures || []) : []; const meshes = (frame.meshes || []).filter((m) => m.ni);
    const c = frame.centre || [0, 0.8, 0]; const light = lightOf(L.sun, [c[0], c[1] * 0.6, c[2]], frame.reach || 1.7);

    // 1 · What the light sees.
    gl.bindFramebuffer(gl.FRAMEBUFFER, res.fbo); gl.viewport(0, 0, SHADOW_SIZE, SHADOW_SIZE); gl.depthMask(true); gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL); gl.disable(gl.BLEND); gl.disable(gl.CULL_FACE); gl.clearDepth(1); gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, null); gl.activeTexture(gl.TEXTURE0);
    gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(1.5, 2);
    for (const f of figures) if (!f.ghost) drawFigure(res.skinDepth, f, light, false, null);
    gl.useProgram(res.meshDepth.p); gl.uniformMatrix4fv(res.meshDepth.u.uVP, false, light); gl.uniform1f(res.meshDepth.u.uMirror, 0);
    for (const m of meshes) if (!m.noShadow) putMesh(m);
    gl.disable(gl.POLYGON_OFFSET_FILL);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, W, H);
    gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, res.depth); gl.activeTexture(gl.TEXTURE0);
    gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);

    // 2 · The place.
    gl.disable(gl.DEPTH_TEST); gl.depthMask(false); gl.useProgram(prog.p); gl.bindVertexArray(res.quadVao);
    const u = prog.u; const ring = frame.ring || { at: [0, 0], r: 1, progress: 0, pulse: 0, light: 0 };
    gl.uniform3fv(u.uCamR, cam.r); gl.uniform3fv(u.uCamU, cam.u); gl.uniform3fv(u.uCamF, cam.f); gl.uniform2fv(u.uShift, cam.shift);
    gl.uniform3fv(u.uEye, frame.cam.eye); gl.uniform3fv(u.uSun, L.sun); gl.uniform1f(u.uTime, frame.time || 0); gl.uniform1f(u.uBeat, frame.beat || 0); gl.uniform2f(u.uRes, W, H);
    gl.uniform4fv(u.uMat, frame.mat || [0, 0, 0, 0]); gl.uniform3fv(u.uMatCol, L.mat); gl.uniform3fv(u.uTone, tone);
    gl.uniform4f(u.uRing, ring.at[0], ring.at[1], ring.r, ring.light == null ? 1 : ring.light); gl.uniform2f(u.uRingAt, ring.progress || 0, ring.pulse || 0); gl.uniform3fv(u.uCentre, c);
    gl.uniformMatrix4fv(u.uLight, false, light); gl.uniform1i(u.uShadow, 1);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

    // 3 · The floor shines a little.
    gl.enable(gl.DEPTH_TEST); gl.depthMask(true);
    if (L.gloss > 0 && !frame.plain) {
      gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      for (const f of figures) if (!f.ghost) drawFigure(res.skin, f, cam.vp, true, L, frame, light);
      const p = res.mesh; gl.useProgram(p.p); setLight(p.u, L, frame, light); gl.uniformMatrix4fv(p.u.uVP, false, cam.vp); gl.uniform1f(p.u.uMirror, 1); gl.uniform1f(p.u.uFade, L.gloss); gl.uniform1f(p.u.uFlat, 0);
      for (const m of meshes) if (!m.flat && !m.noMirror) putMesh(m);
      gl.disable(gl.BLEND); gl.clear(gl.DEPTH_BUFFER_BIT);
    }

    // 4 · Figures and things. A ghost (the start of a movement in a still picture) is see-through and lies behind.
    for (const f of figures) if (f.ghost) {
      // First only its depth, then its nearest surface: a glass body, not a pile of insides.
      gl.colorMask(false, false, false, false); drawFigure(res.skinDepth, f, cam.vp, false, null); gl.colorMask(true, true, true, true);
      gl.enable(gl.BLEND); gl.blendColor(0, 0, 0, f.ghost); gl.blendFunc(gl.CONSTANT_ALPHA, gl.ONE_MINUS_CONSTANT_ALPHA); drawFigure(res.skin, f, cam.vp, false, L, frame, light); gl.disable(gl.BLEND); gl.clear(gl.DEPTH_BUFFER_BIT);
    }
    const p = res.mesh; gl.useProgram(p.p); setLight(p.u, L, frame, light); gl.uniformMatrix4fv(p.u.uVP, false, cam.vp); gl.uniform1f(p.u.uMirror, 0); gl.uniform1f(p.u.uFade, 1);
    for (const m of meshes) { gl.uniform1f(p.u.uFlat, m.flat ? 1 : 0); putMesh(m); }
    for (const f of figures) if (!f.ghost) drawFigure(res.skin, f, cam.vp, false, L, frame, light);

    // 5 · Trails.
    if (frame.trail && frame.trail.n > 2) {
      gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false);
      gl.useProgram(res.trail.p); gl.uniformMatrix4fv(res.trail.u.uVP, false, cam.vp); gl.bindVertexArray(res.trailVao); gl.bindBuffer(gl.ARRAY_BUFFER, res.tbo);
      gl.bufferData(gl.ARRAY_BUFFER, frame.trail.v.subarray(0, frame.trail.n * TRAIL_STRIDE), gl.DYNAMIC_DRAW); gl.drawArrays(gl.TRIANGLE_STRIP, 0, frame.trail.n);
      gl.disable(gl.BLEND); gl.depthMask(true);
    }
    gl.bindVertexArray(null);
    return cam;
  }

  function destroy() {
    canvas.removeEventListener('webglcontextlost', onLost);
    canvas.removeEventListener('webglcontextrestored', onBack);
    const ext = gl.getExtension('WEBGL_lose_context');
    if (ext) ext.loseContext();
  }

  return { draw, resize, destroy, setModel, get hasModel() { return !!(res && res.model); }, get lost() { return lost; } };
}
