/* =========================================================================
   exercise-motions.js — the movements of the exercise library (plain data).

   Per exercise: a few postures (`keys`) in the words of posture.js – where feet and
   hands stand, how far a joint bends, where the weight is – and the sequence of one
   repetition (`seq`) at the real tempo with label, cue and breathing. The postures are
   solved on the skeleton of whoever shows them, movement.js moves between them.

   Rules:
   - She faces +x; `turn` turns her on the stage (90 = towards the viewer).
   - 2–4 postures; tempo as in training (e.g. 2 s down, 1 s up); what lies between two
     postures (`via`) and what flies (`air`) stands with the phase.
   - Every cycle ends in the start posture (`start`) again.
   - At most one short cue per phase (≤ 44 characters) and the breathing.
   - `sides: 'alternate'` switches the side with each repetition, `'each'` first does all
     repetitions of one side. The working side is always the right one (`r`).
   - `intro`: one-off path into the starting position (stretches, holds).
   - `reps` = repetitions per set (with sides: per side), `holdS` = seconds per set.
   - `muscles` are what glows while it works (stage-rig.js), `gear` the equipment.
   Lengths are metres on a body whose hips are 0.90 m high, angles degrees.
   ========================================================================= */

import { t as tr, hasOwnText } from './i18n.js';
import { both, pair, foot, knee, lay, leg, toe, palm, elbow, grip, arm, hold } from './posture.js';

/* ---------- Phases ---------- */
const DOWN = (s, cue, extra = {}) => ({ to: 'down', s, label: 'Down', cue, breath: 'ein', ...extra });
const UP = (s, cue, extra = {}) => ({ to: 'up', s, label: 'Up', cue, breath: 'aus', ...extra });
const HOLD = (s, label = 'Hold', extra = {}) => ({ hold: s, label, ...extra });
const STILL = (cue, breath = 'steady') => [HOLD(4, 'Hold', { cue, breath })];

/* ---------- Arms ---------- */
/** Hanging loosely, elbows a little bent. */
const HANG = arm(3, 7, 14, 14, 24);
/** Hands folded in front of the breastbone. */
const clasp = (fwd = 0.2, o = {}) => both(hold([fwd, -0.06, 0.012], { in: 'chest', elbow: [0.1, -0.8, 0.55], fingers: [0.5, 0.62, -0.6], palm: [-0.35, -0.1, -0.9], ...o }));
/** Hands on the hips, thumbs to the back. */
const HIPS = hold([0.035, 0.085, 0.15], { in: 'pelvis', elbow: [-0.35, -0.05, 1], fingers: [0.75, -0.62, -0.2], palm: [0, 0.05, -1] });
/** Fingertips at the temples, elbows wide. */
const EARS = hold([-0.01, 0.075, 0.098], { in: 'head', elbow: [0.15, 0.1, 1], fingers: [-0.75, 0.4, -0.25], palm: [0.1, 0, -1], dirs: 'head' });
/** Straight ahead at shoulder height, palms down. */
const AHEAD = arm(90, 2, 0, 6, 82, { flat: true, world: true });
/** Bent like a runner's. */
const run = (fwd) => arm(fwd, 9, 16, 88, 6, { fist: true, fi: [0.55, 0.5, 0] });

/* ---------- Standing ---------- */
/** Upright, weight over the middle of the feet. */
const stand = (o = {}) => ({ x: 0.06, y: 0.9, sp: [1, 0, 0], legs: both(foot(0, 0.1)), arms: both(HANG), look: 0, fit: { vary: ['x', 'y'], goals: { knee_r: 5, comx: 0.045 } }, ...o });
/** Down into the knees: `kn` how far they bend, tilt how far the trunk leans; the weight stays over the feet. */
const sink = (kn, tilt, o = {}) => ({ x: -0.18, y: 0.6, tilt, low: [-10, 0, 0], legs: both(foot(0, 0.16, { out: 16 })), arms: both(AHEAD), look: -4, fit: { vary: ['x', 'y'], goals: { knee_r: kn, comx: 0.045 } }, ...o });
/** One foot in front, one behind on its ball: `kn` bends the front knee, `low` the height of the back knee. */
const lunge = (o = {}) => ({ x: -0.3, y: 0.52, tilt: 6, legs: pair(foot(0, 0.09, { out: 3 }), foot(-0.78, 0.09, { heel: 68, out: 0 })), arms: both(HANG), look: 0, fit: { vary: ['x', 'y'], goals: { knee_r: 92, low_knee_l: 0.035 } }, ...o });

/* ---------- On the floor ---------- */
/** Arms straight, body one line from head to heels. */
const plank = (o = {}) => ({ x: 0, y: 0.5, tilt: 72, legs: both(foot(-0.8, 0.075, { heel: 74, out: 0 })), arms: both(palm(0.5, 0.22)), look: -72, fit: { vary: ['x', 'y', 'tilt'], goals: { knee_r: 4, elbow_r: 7, hipflex_r: 3 } }, ...o });
const HANDS = 0.42;
/** All fours: knees under the hips, hands under the shoulders. */
const quad = (o = {}) => ({ x: 0, y: 0.45, tilt: 82, sp: [-3, 0, 0], legs: both(knee(0, 0.1)), arms: both(palm(HANDS, 0.17)), look: -76, fit: { vary: ['x', 'y', 'tilt'], goals: { hipflex_r: 86, elbow_r: 7 } }, ...o });
/** Arms along the body, palms on the floor. */
const FLOOR = palm(0.02, 0.27, { elbow: [0.3, 0.1, 1] });
/** On the back, feet set up. */
const supine = (o = {}) => ({ x: 0, y: 0.1, tilt: -90, sp: [4, 0, 0], head: [6, 0, 0], legs: both(foot(0.42, 0.11, { out: 4 })), arms: both(FLOOR), fit: { vary: ['y', 'tilt', 'nod'], goals: { low_pelvis: 0, low_chest: 0, low_head: 0.01 } }, ...o });

/** On the left side, the head on the lower arm, the upper hand in front of the chest. */
const sideLying = (o = {}) => ({ x: 0, y: 0.16, z: 0, roll: -88, arms: pair(palm(0.27, -0.3, { yaw: -20, elbow: [-0.6, 0, 1] }), arm(172, 4, 0, 8, 100, { fi: [0.3, 0.2, 0.2], scap: [6, 0] })), head: [4, -12, 0], legs: both(leg(0)), fit: { vary: ['y', 'roll', 'side'], goals: { low_thigh_l: 0, low_chest: 0, low_shoulder_l: 0 } }, ...o });

/* ---------- Grips and stances used more than once ---------- */
/** A kettlebell held by its horns in front of the chest. */
const GOBLET = hold([0.25, -0.05, 0.05], { in: 'chest', elbow: [0.1, -1, 0.3], fingers: [0.35, 0.8, -0.3], palm: [0.2, 0, -1], fi: [0.7, 0.6, 0] });
/** A ball between the hands in front of the chest. */
const BALL = hold([0.25, -0.03, 0.128], { in: 'chest', elbow: [0.05, -1, 0.5], fingers: [0.6, 0.75, -0.1], palm: [0.1, 0, -1], fi: [0.14, 0.1, 0.6] });
/** Both hands on a wall in front of her. */
const WALL_HANDS = palm(0.56, 0.2, { y: 1.2, wall: 1, elbow: [-0.2, -1, 0.4] });
/** Sideways steps in a low stance: where the right foot is. */
const WALK = (z, y) => ({ x: -0.12, y: 0.8, tilt: 24, low: [-6, 0, 0], legs: pair(foot(0, z, { out: 6, y }), foot(0, 0.15, { out: 6 })), arms: clasp(), look: 0, fit: { vary: ['x', 'y'], goals: { knee_l: 42, comx: 0.05 } } });
/** One knee and one hand on a bench, the other foot on the floor. */
const BENCH_ROW = (o = {}) => ({ x: -0.1, y: 0.85, tilt: 82, sp: [-4, 0, 0], legs: pair(foot(-0.22, 0.2, { out: 8 }), knee(-0.16, 0.1, { y: 0.4 })), look: -70, fit: { vary: ['x', 'y', 'tilt'], goals: { elbow_l: 7, hipflex_l: 82 } }, ...o });

/** Hips up, shoulders and feet on the floor. */
const BRIDGE = (o = {}) => supine({ y: 0.32, tilt: -118, sp: [-4, 0, 0], head: [30, 0, 0], fit: { vary: ['x', 'y', 'tilt', 'nod'], goals: { hipflex_r: 2, atx_spine4: -0.345, low_chest: 0.01, low_head: 0.01 } }, ...o });

const M = {};

M.squat = {
  start: 'up', reps: 12, focus: ['thigh', 'hip'], muscles: ['quads', 'glutes'],
  keys: { up: stand({ legs: both(foot(0, 0.16, { out: 16 })) }), down: sink(114, 38) },
  seq: [DOWN(2, 'Hips back, chest stays open'), HOLD(0.4, 'Bottom'), UP(1.4, 'Press through the whole foot'), HOLD(0.6, 'Top')],
};

M.lunge = {
  start: 'up', reps: 10, sides: 'alternate', focus: ['thigh', 'hip'], muscles: ['quads:r', 'glutes:r', 'hams:r:0.5'],
  keys: {
    up: stand({ legs: pair(foot(-0.78, 0.09, { out: 3 }), foot(-0.78, 0.09, { out: 3 })), x: -0.72, arms: both(HIPS), fit: { vary: ['x', 'y'], goals: { knee_r: 5, comx: -0.735 } } }),
    step: lunge({ x: -0.36, y: 0.8, tilt: 3, arms: both(HIPS), fit: { vary: ['x', 'y'], goals: { knee_r: 24, knee_l: 18 } } }),
    down: lunge({ arms: both(HIPS) }),
  },
  seq: [
    { to: 'step', s: 0.6, label: 'Step forward' },
    { to: 'down', s: 1.4, label: 'Down', cue: 'Back knee sinks towards the floor', breath: 'ein' },
    HOLD(0.3, 'Bottom'),
    { to: 'step', s: 0.9, label: 'Push back', cue: 'Push off the front heel', breath: 'aus' },
    { to: 'up', s: 0.5, label: 'Standing' },
    HOLD(0.4, 'Standing'),
  ],
};

M.pushup = {
  start: 'up', reps: 10, focus: ['upper', 'fore', 'torso'], muscles: ['chest', 'triceps', 'delts:b:0.6'],
  keys: { up: plank(), down: plank({ y: 0.2, tilt: 86, arms: both(palm(0.5, 0.22, { elbow: [-0.8, 0.1, 0.62] })), look: -78, fit: { vary: ['x', 'y', 'tilt'], goals: { knee_r: 4, hipflex_r: 3, low_chest: 0.05 } } }) },
  seq: [
    { to: 'down', s: 2, label: 'Lower', cue: 'Body stays in a straight line', breath: 'ein' },
    HOLD(0.3, 'Bottom'),
    { to: 'up', s: 1, label: 'Push up', cue: 'Elbows back at an angle', breath: 'aus' },
    HOLD(0.5, 'Top'),
  ],
};

M.glute_bridge = {
  start: 'down', reps: 15, focus: ['hip', 'thigh'], muscles: ['glutes', 'hams:b:0.7'],
  keys: {
    down: supine(),
    up: supine({ y: 0.32, tilt: -118, sp: [-4, 0, 0], head: [30, 0, 0], fit: { vary: ['x', 'y', 'tilt', 'nod'], goals: { hipflex_r: 2, atx_spine4: -0.345, low_chest: 0.01, low_head: 0.01 } } }),
  },
  seq: [
    { to: 'up', s: 1.4, label: 'Lift pelvis', cue: 'Glutes tight, no arched back', breath: 'aus' },
    HOLD(1, 'Hold at the top'),
    { to: 'down', s: 2, label: 'Lower', cue: 'Lay down vertebra by vertebra', breath: 'ein' },
    HOLD(0.5, 'Bottom'),
  ],
};

M.jump_squat = {
  start: 'up', reps: 10, focus: ['thigh', 'hip'], muscles: ['quads', 'glutes', 'calves:b:0.6'],
  keys: {
    up: stand({ legs: both(foot(0, 0.15, { out: 12 })), tilt: 6, arms: both(arm(6, 10, 14, 24, 20)), fit: { vary: ['x', 'y'], goals: { knee_r: 20, comx: 0.05 } } }),
    down: sink(86, 40, { legs: both(foot(0, 0.15, { out: 12 })), arms: both(arm(-42, 12, 6, 14, 20)), look: 4 }),
    air: { x: 0.05, y: 1.16, tilt: 2, sp: [-4, 0, 0], legs: both(leg(4, 5, 8, 12, -38, { toe: 14 })), arms: both(arm(26, 14, 10, 20, 10)), look: 6 },
    land: sink(62, 26, { legs: both(foot(0, 0.15, { out: 12 })), arms: both(arm(16, 14, 10, 34, 20)), look: 0 }),
  },
  seq: [
    DOWN(0.8, 'Half squat'),
    { to: 'air', s: 0.35, label: 'Take off', cue: 'Extend explosively', breath: 'aus', air: true },
    { to: 'land', s: 0.35, label: 'Land', cue: 'Land softly and quietly', air: true },
    HOLD(0.5, 'Standing', { to: 'up' }),
  ],
};

M.kettlebell_swing = {
  start: 'top', reps: 15, focus: ['hip', 'thigh'], muscles: ['glutes', 'hams', 'back:b:0.5'], gear: { hold: { both: 'kb' } },
  keys: {
    top: stand({ legs: both(foot(0, 0.17, { out: 12 })), sp: [-2, 0, 0], arms: both(hold([0.5, -0.02, 0.045], { in: 'chest', elbow: [0, -0.7, 0.7], palm: [0, -1, 0], fingers: [1, 0, -0.1], fist: true })), fit: { vary: ['x', 'y'], goals: { knee_r: 6, comx: 0.05 } } }),
    back: sink(50, 66, { legs: both(foot(0, 0.17, { out: 12 })), low: [-6, 0, 0], arms: both(hold([-0.1, 0.6, 0.045], { elbow: [0, -0.3, 0.9], palm: [-0.2, 0.9, 0], fingers: [-0.8, -0.5, -0.1], fist: true })), look: -34 }),
  },
  seq: [
    { to: 'back', s: 0.7, label: 'Swing back', cue: 'Hips back, back straight', breath: 'ein', pace: 0 },
    { to: 'top', s: 0.6, label: 'Hips forward', cue: 'Swing from the hips, not the arms', breath: 'aus' },
    HOLD(0.15, 'Top'),
  ],
};

M.pullup = {
  start: 'hang', reps: 6, focus: ['upper', 'torso'], muscles: ['lats', 'biceps', 'upperback:b:0.7'], turn: 90, ground: false, gear: { bar: [0, 2.16] },
  keys: {
    hang: { x: -0.02, y: 1.12, tilt: 4, sp: [-2, 0, 0], legs: pair(leg(4, 3, 3, 30, -30), leg(8, 3, 3, 40, -30)), arms: both(grip(0, 2.16, 0.24, { scap: [6, 0] })), look: 8, fit: { vary: ['y'], goals: { elbow_r: 8 } } },
    top: { x: -0.16, y: 1.5, tilt: -6, sp: [-14, 0, 0], legs: pair(leg(-2, 3, 3, 46, -30), leg(4, 3, 3, 56, -30)), arms: both(grip(0, 2.16, 0.24, { elbow: [-0.25, -1, 0.35], scap: [-16, -6] })), look: 14, fit: { vary: ['y'], goals: { aty_head: 2.14 } } },
  },
  seq: [
    { to: 'top', s: 1.4, label: 'Pull up', cue: 'Chest to the bar, shoulders down', breath: 'aus' },
    HOLD(0.4, 'Top'),
    { to: 'hang', s: 2, label: 'Lower down slowly', breath: 'ein' },
    HOLD(0.4, 'Hang'),
  ],
};

M.side_plank = {
  start: 'hold', holdS: 25, sides: 'each', focus: ['torso', 'hip'], muscles: ['obliques:l', 'abductors:l', 'delts:l:0.5'], turn: 60,
  keys: {
    hold: { x: 0, y: 0.35, z: -0.03, roll: -76, legs: pair(leg(0, -5, 0, 3, -8), leg(0, -1, 0, 3, -8)), arms: pair(HIPS, elbow(0.0, 0.5, { yaw: 0 })), head: [0, 0, 0], fit: { vary: ['y', 'z', 'roll'], goals: { low_l: 0, uarm_l: -85 } } },
  },
  seq: STILL('Pelvis up, body stays straight'),
};

M.plank = {
  start: 'hold', holdS: 30, focus: ['torso', 'hip'], muscles: ['abs', 'obliques', 'quads:b:0.4'],
  keys: { hold: { x: 0, y: 0.3, tilt: 82, legs: both(foot(-0.8, 0.075, { heel: 78, out: 0 })), arms: both(elbow(0.5, 0.17, { yaw: 12, fist: true })), look: -80, fit: { vary: ['x', 'y', 'tilt', 'legs.*.x'], goals: { knee_r: 4, hipflex_r: 4, atx_uarm_r: 0.5 } } } },
  seq: STILL('Core tight, do not push the bum up'),
};

M.bird_dog = {
  start: 'base', reps: 8, sides: 'alternate', focus: ['torso', 'hip'], muscles: ['back', 'glutes:r', 'delts:l:0.6'],
  keys: {
    base: quad(),
    reach: quad({ legs: pair(leg(2, 2, 0, 4, 0), knee(0, 0.1)), arms: pair(palm(HANDS, 0.17), hold([0.93, 0.62, 0.14], { palm: [0, 0, -1], fingers: [1, 0.12, 0], elbow: [0, -1, 0.3], flat: true })), look: -66, fit: { vary: ['x', 'y', 'tilt'], goals: { hipflex_l: 86, elbow_r: 7 } } }),
  },
  seq: [
    { to: 'reach', s: 1.5, label: 'Extend', cue: 'Lengthen arm and opposite leg', breath: 'aus' },
    HOLD(1.5, 'Hold', { cue: 'Pelvis stays level' }),
    { to: 'base', s: 1.5, label: 'Back', breath: 'ein' },
    HOLD(0.4, 'All fours'),
  ],
};

M.cat_cow = {
  start: 'cat', reps: 8, focus: ['torso'], muscles: ['back', 'abs:b:0.8'],
  keys: {
    cow: quad({ tilt: 96, sp: [-44, 0, 0], arms: both(palm(HANDS, 0.17, { scap: [0, -12] })), look: 12, fit: { vary: ['x', 'y', 'tilt'], goals: { atx_thigh_r: 0.0, elbow_r: 6 } } }),
    cat: quad({ tilt: 50, sp: [74, 0, 0], arms: both(palm(HANDS, 0.17, { scap: [0, 14] })), look: null, head: [34, 0, 0], fit: { vary: ['x', 'y', 'tilt'], goals: { atx_thigh_r: 0.02, elbow_r: 6 } } }),
  },
  seq: [
    { to: 'cow', s: 2, label: 'Cow', cue: 'Back sinks, eyes forward and up', breath: 'ein' },
    HOLD(0.5, 'Cow'),
    { to: 'cat', s: 2, label: 'Cat', cue: 'Back rounded, chin to chest', breath: 'aus' },
    HOLD(0.5, 'Cat'),
  ],
};

M.jumping_jack = {
  start: 'closed', reps: 20, focus: ['shin', 'thigh'], muscles: ['calves', 'delts', 'abductors:b:0.6'], turn: 90,
  keys: {
    closed: stand({ legs: both(foot(0, 0.06, { out: 6 })), arms: both(arm(2, 9, 8, 10, 10)), fit: { vary: ['x', 'y'], goals: { knee_r: 16, comx: 0.05 } } }),
    air: { x: 0.03, y: 1.03, legs: both(leg(6, 10, 8, 16, -34, { toe: 10 })), arms: both(arm(6, 92, 0, 14, -10, { flat: true })), look: 0 },
    open: stand({ legs: both(foot(0, 0.36, { out: 18 })), arms: both(arm(8, 160, 0, 16, -40, { flat: true })), fit: { vary: ['x', 'y'], goals: { knee_r: 16, comx: 0.05 } } }),
  },
  seq: [
    { to: 'air', s: 0.29, label: 'Jump', air: true },
    { to: 'open', s: 0.29, label: 'Open', cue: 'Land lightly on the forefoot', breath: 'ein', air: true },
    { to: 'air', s: 0.29, label: 'Jump', air: true },
    { to: 'closed', s: 0.29, label: 'Closed', breath: 'aus', air: true },
    HOLD(0.1, 'Closed'),
  ],
};

/* ---------- What the hands hold ---------- */
/** A weight in each hand, hanging. */
const DBS = { hold: { r: 'db', l: 'db' } };
/** Dumbbells at the shoulders, palms facing each other. */
const RACK = hold([0.13, 0.07, 0.19], { in: 'chest', elbow: [0.35, -1, 0.25], fingers: [0.25, 1, 0], palm: [0, 0, -1], fist: true });
/** Dumbbells over the head. */
const PRESSED = arm(173, 5, 0, 5, 0, { fist: true, scap: [4, 0] });
/** Arms hanging straight down whatever the trunk does, fists closed. */
const PLUMB = (o = {}) => arm(2, 5, 0, 6, 60, { fist: true, world: true, ...o });

M.goblet_squat = {
  start: 'up', reps: 10, focus: ['thigh', 'hip'], muscles: ['quads', 'glutes', 'abs:b:0.5'], gear: { hold: { both: 'kb', hang: true } },
  keys: {
    up: stand({ legs: both(foot(0, 0.17, { out: 18 })), arms: both(GOBLET) }),
    down: sink(120, 30, { legs: both(foot(0, 0.17, { out: 18 })), arms: both(GOBLET), look: -2 }),
  },
  seq: [DOWN(2, 'Elbows between the knees, chest up'), HOLD(0.4, 'Bottom'), UP(1.4, 'Press the heels into the floor'), HOLD(0.5, 'Top')],
};

M.sumo_squat = {
  start: 'up', reps: 12, focus: ['thigh', 'hip'], muscles: ['adductors', 'glutes', 'quads'], turn: 90,
  keys: {
    up: stand({ legs: both(foot(0, 0.36, { out: 38 })), arms: clasp() }),
    down: sink(98, 14, { x: -0.05, low: [-4, 0, 0], legs: both(foot(0, 0.36, { out: 38 })), arms: clasp(), look: 0 }),
  },
  seq: [DOWN(2, 'Knees point outwards over the feet'), HOLD(0.4, 'Bottom'), UP(1.4, 'Squeeze the glutes and push up'), HOLD(0.5, 'Top')],
};

M.reverse_lunge = {
  start: 'up', reps: 10, sides: 'alternate', focus: ['thigh', 'hip'], muscles: ['quads:r', 'glutes:r', 'hams:r:0.5'],
  keys: {
    up: stand({ legs: both(foot(0, 0.09, { out: 3 })), arms: both(HIPS) }),
    back: lunge({ x: -0.3, y: 0.8, tilt: 6, arms: both(HIPS), fit: { vary: ['x', 'y'], goals: { knee_r: 26, knee_l: 20 } } }),
    down: lunge({ tilt: 10, arms: both(HIPS) }),
  },
  seq: [
    { to: 'back', s: 0.6, label: 'Step back' },
    { to: 'down', s: 1.4, label: 'Down', cue: 'Front knee stays over the foot', breath: 'ein' },
    HOLD(0.3, 'Bottom'),
    { to: 'back', s: 0.9, label: 'Push up', cue: 'Power from the front heel', breath: 'aus' },
    { to: 'up', s: 0.5, label: 'Standing' },
    HOLD(0.4, 'Standing'),
  ],
};

M.side_lunge = {
  start: 'mid', reps: 8, sides: 'alternate', focus: ['thigh', 'hip'], muscles: ['quads:r', 'glutes:r', 'adductors:l'], turn: 90,
  keys: {
    mid: stand({ legs: both(foot(0, 0.46, { out: 10 })), arms: clasp() }),
    side: { x: -0.2, y: 0.56, z: 0.3, tilt: 36, sp: [2, 0, 0], low: [-8, 0, 0], legs: both(foot(0, 0.46, { out: 10 })), arms: clasp(), look: 0, fit: { vary: ['x', 'y', 'z'], goals: { knee_r: 98, knee_l: 5, comx: 0.045 } } },
  },
  seq: [
    { to: 'side', s: 1.6, label: 'Bend sideways', cue: 'Other leg stays straight', breath: 'ein' },
    HOLD(0.4, 'Bottom'),
    { to: 'mid', s: 1.2, label: 'Back to centre', breath: 'aus' },
    HOLD(0.3, 'Centre'),
  ],
};

M.split_squat = {
  start: 'up', reps: 8, sides: 'each', focus: ['thigh', 'hip'], muscles: ['quads:r', 'glutes:r', 'hams:r:0.5'], gear: { box: [-1.0, -0.56, 0.4, 0.26] },
  keys: {
    up: { x: -0.1, y: 0.88, tilt: 14, low: [-6, 0, 0], legs: pair(foot(0, 0.09, { out: 3 }), lay(-0.66, 0.452, 0.09, { pitch: -138, knee: [1, -0.2, 0] })), arms: both(HIPS), look: 0, fit: { vary: ['x', 'y'], goals: { knee_r: 14, comx: 0.0 } } },
    down: { x: -0.27, y: 0.55, tilt: 24, low: [-6, 0, 0], legs: pair(foot(0, 0.09, { out: 3 }), lay(-0.66, 0.452, 0.09, { pitch: -156, knee: [1, -0.2, 0] })), arms: both(HIPS), look: 0, fit: { vary: ['x', 'y'], goals: { knee_r: 92, comx: -0.02 } } },
  },
  seq: [DOWN(2, 'Front knee stays over the foot'), HOLD(0.3, 'Bottom'), UP(1.2, 'Push up through the front heel'), HOLD(0.4, 'Top')],
};

M.wall_sit = {
  start: 'hold', holdS: 30, focus: ['thigh'], muscles: ['quads', 'glutes:b:0.6'], gear: { wall: -0.53 },
  keys: {
    stand: { x: -0.4, y: 0.8, tilt: 0, legs: both(foot(0, 0.11, { out: 4 })), arms: both(arm(6, 12, 10, 12, 20)), look: 0, fit: { vary: ['x', 'y'], goals: { knee_r: 8, back_pelvis: -0.53 } } },
    hold: { x: -0.4, y: 0.5, tilt: 0, legs: both(foot(0, 0.11, { out: 4 })), arms: both(arm(8, 13, 10, 12, 20)), look: 0, fit: { vary: ['x', 'y'], goals: { thigh_r: 0, back_pelvis: -0.53 } } },
  },
  intro: { from: 'stand', seq: [{ to: 'hold', s: 2, label: 'Slide down the wall' }] },
  seq: STILL('Knees over the ankles, back against the wall'),
  free: true,
};

M.step_up = {
  start: 'up', reps: 10, sides: 'alternate', focus: ['thigh', 'hip'], muscles: ['quads:r', 'glutes:r', 'calves:r:0.5'], gear: { box: [0.12, 0.64, 0.32, 0.34] },
  keys: {
    up: stand({ x: -0.14, legs: both(foot(-0.2, 0.1, { out: 4 })), arms: both(run(4)), fit: { vary: ['x', 'y'], goals: { knee_r: 5, comx: -0.155 } } }),
    plant: { x: -0.12, y: 0.86, tilt: 14, legs: pair(foot(0.28, 0.1, { y: 0.32, out: 4 }), foot(-0.2, 0.1, { out: 4, heel: 6 })), arms: pair(run(-34), run(30)), look: 0, fit: { vary: ['x', 'y'], goals: { knee_l: 9, comx: -0.08 } } },
    top: stand({ x: 0.34, y: 1.22, legs: both(foot(0.28, 0.1, { y: 0.32, out: 4 })), arms: both(run(4)), fit: { vary: ['x', 'y'], goals: { knee_r: 5, comx: 0.325 } } }),
    back: { x: 0.1, y: 0.95, tilt: 18, legs: pair(foot(0.28, 0.1, { y: 0.32, out: 4 }), foot(-0.2, 0.1, { out: 4, heel: 40 })), arms: pair(run(-24), run(26)), look: -6, fit: { vary: ['x', 'y'], goals: { knee_l: 12, comx: 0.14 } } },
  },
  seq: [
    { to: 'plant', s: 0.7, label: 'Foot on the step' },
    { to: 'top', s: 1.2, label: 'Push up', cue: 'Power from the heel, knee steady', breath: 'aus' },
    HOLD(0.4, 'Steady at the top'),
    { to: 'back', s: 0.7, label: 'Lower', cue: 'The upper leg brakes', breath: 'ein' },
    { to: 'plant', s: 0.6, label: 'Lower' },
    { to: 'up', s: 0.6, label: 'Standing' },
    HOLD(0.3, 'Standing'),
  ],
};

M.step_down = {
  start: 'up', reps: 8, sides: 'each', focus: ['thigh'], muscles: ['quads:r', 'glutes:r'], gear: { box: [-0.3, 0.2, 0.22, 0.3] },
  keys: {
    up: { x: 0.03, y: 1.12, z: 0.04, legs: pair(foot(0, 0.09, { y: 0.22, out: 4 }), leg(16, 3, 2, 8, 0)), arms: both(HIPS), look: 0, fit: { vary: ['x', 'y', 'z'], goals: { knee_r: 6, comx: 0.05, comz: 0.07 } } },
    down: { x: -0.09, y: 0.88, z: 0.04, tilt: 30, low: [-4, 0, 0], legs: pair(foot(0, 0.09, { y: 0.22, out: 4 }), foot(0.32, 0.1, { toes: 16, out: 2 })), arms: both(HIPS), look: -6, fit: { vary: ['x', 'y', 'z'], goals: { knee_l: 8, comx: 0.04, comz: 0.05 } } },
  },
  seq: [
    { to: 'down', s: 3, label: 'Lower slowly', cue: 'Knee stays over the foot', breath: 'ein' },
    HOLD(0.3, 'Heel taps'),
    { to: 'up', s: 1.2, label: 'Push up', breath: 'aus' },
    HOLD(0.5, 'Top'),
  ],
};

M.deadlift = {
  start: 'up', reps: 8, focus: ['hip', 'thigh'], muscles: ['hams', 'glutes', 'back'], gear: DBS,
  keys: {
    up: stand({ arms: both(arm(6, 5, 0, 8, 62, { fist: true })) }),
    down: sink(34, 74, { legs: both(foot(0, 0.1, { out: 6 })), low: [-8, 0, 0], arms: both(PLUMB({ flex: 4 })), look: -48, fit: { vary: ['x', 'y'], goals: { knee_r: 34, comx: 0.05 } } }),
  },
  seq: [
    { to: 'down', s: 2, label: 'Hips back', cue: 'Back straight, weight close to the leg', breath: 'ein' },
    HOLD(0.3, 'Bottom'),
    { to: 'up', s: 1.4, label: 'Straighten up', cue: 'Hips forward, squeeze the glutes', breath: 'aus' },
    HOLD(0.6, 'Top'),
  ],
};

M.single_leg_deadlift = {
  start: 'up', reps: 8, sides: 'each', focus: ['hip', 'thigh'], muscles: ['hams:r', 'glutes:r', 'back:b:0.5'],
  keys: {
    up: stand({ legs: pair(foot(0, 0.06, { out: 3 }), foot(-0.05, 0.07, { heel: 24, out: 3 })), arms: both(HANG) }),
    down: { x: -0.1, y: 0.85, z: 0.05, tilt: 82, low: [-5, 0, 0], legs: pair(foot(0, 0.06, { out: 3 }), leg(-3, 1, 0, 5, 2)), arms: both(arm(4, 5, 0, 8, 10, { world: true })), look: -62, fit: { vary: ['x', 'y', 'z'], goals: { knee_r: 18, comx: 0.05, comz: 0.06 } } },
  },
  seq: [
    { to: 'down', s: 2, label: 'Tip forward', cue: 'Back leg and back form one line', breath: 'ein' },
    HOLD(0.5, 'Bottom'),
    { to: 'up', s: 1.6, label: 'Straighten up', cue: 'Pelvis stays level', breath: 'aus' },
    HOLD(0.5, 'Standing'),
  ],
};

M.good_morning = {
  start: 'up', reps: 10, focus: ['hip', 'thigh', 'torso'], muscles: ['hams', 'glutes', 'back'],
  keys: { up: stand({ arms: both(EARS) }), down: sink(24, 72, { legs: both(foot(0, 0.11, { out: 6 })), low: [-8, 0, 0], arms: both(EARS), look: -48, fit: { vary: ['x', 'y'], goals: { knee_r: 24, comx: 0.05 } } }) },
  seq: [
    { to: 'down', s: 2, label: 'Lean forward', cue: 'Back straight, knees slightly bent', breath: 'ein' },
    HOLD(0.3, 'Bottom'),
    { to: 'up', s: 1.5, label: 'Straighten up', cue: 'Push the hips forward', breath: 'aus' },
    HOLD(0.5, 'Top'),
  ],
};

M.row = {
  start: 'down', reps: 10, focus: ['upper', 'torso'], muscles: ['lats', 'upperback', 'biceps:b:0.6'], gear: DBS,
  keys: {
    down: sink(34, 62, { legs: both(foot(0, 0.11, { out: 6 })), low: [-8, 0, 0], arms: both(PLUMB({ pr: 10, flex: 4 })), look: -44, fit: { vary: ['x', 'y'], goals: { knee_r: 34, comx: 0.05 } } }),
    up: sink(34, 60, { legs: both(foot(0, 0.11, { out: 6 })), low: [-8, 0, 0], high: [-5, 0, 0], arms: both(arm(-34, 12, 0, 88, 6, { fist: true, scap: [-2, -14] })), look: -42, fit: { vary: ['x', 'y'], goals: { knee_r: 34, comx: 0.05 } } }),
  },
  seq: [
    { to: 'up', s: 1, label: 'Pull', cue: 'Elbows back, close to the body', breath: 'aus' },
    HOLD(0.5, 'Top'),
    { to: 'down', s: 2, label: 'Lower down', cue: 'Back stays steady', breath: 'ein' },
    HOLD(0.3, 'Bottom'),
  ],
};

M.single_arm_row = {
  start: 'down', reps: 10, sides: 'each', focus: ['upper', 'torso'], muscles: ['lats:r', 'upperback:r', 'biceps:r:0.6'], gear: { hold: { r: 'db' }, box: [-0.62, 0.62, 0.4, 0.17, -0.12] },
  keys: {
    down: BENCH_ROW({ arms: pair(PLUMB({ pr: 6, flex: 4 }), palm(0.42, 0.13, { y: 0.4 })) }),
    up: BENCH_ROW({ high: [-3, 0, 10], arms: pair(arm(-36, 8, 0, 92, 6, { fist: true, scap: [-2, -14] }), palm(0.42, 0.13, { y: 0.4 })) }),
  },
  seq: [
    { to: 'up', s: 1, label: 'Pull', cue: 'Elbows to the hips, back straight', breath: 'aus' },
    HOLD(0.5, 'Top'),
    { to: 'down', s: 2, label: 'Lower down', breath: 'ein' },
    HOLD(0.3, 'Bottom'),
  ],
};

M.overhead_press = {
  start: 'down', reps: 10, focus: ['upper', 'fore'], muscles: ['delts', 'triceps', 'upperback:b:0.4'], gear: DBS,
  keys: { down: stand({ arms: both(RACK) }), up: stand({ arms: both(PRESSED) }) },
  seq: [
    { to: 'up', s: 1, label: 'Push up', cue: 'Core tight, no arched back', breath: 'aus' },
    HOLD(0.4, 'Top'),
    { to: 'down', s: 2, label: 'Lower', cue: 'Controlled up to shoulder height', breath: 'ein' },
    HOLD(0.3, 'Shoulder height'),
  ],
};

M.thruster = {
  start: 'rack', reps: 10, focus: ['thigh', 'upper'], muscles: ['quads', 'glutes', 'delts', 'triceps:b:0.6'], gear: DBS,
  keys: {
    rack: stand({ legs: both(foot(0, 0.15, { out: 14 })), arms: both(RACK) }),
    down: sink(112, 30, { legs: both(foot(0, 0.15, { out: 14 })), arms: both(RACK), look: 0 }),
    press: stand({ legs: both(foot(0, 0.15, { out: 14 })), arms: both(PRESSED), look: 4 }),
  },
  seq: [
    { to: 'down', s: 1.2, label: 'Down', cue: 'Weights stay on the shoulders', breath: 'ein' },
    { to: 'press', s: 1, label: 'Push up', cue: 'Drive up from the legs in one movement', breath: 'aus' },
    { to: 'rack', s: 0.8, label: 'Back to the shoulders' },
    HOLD(0.2, 'Standing'),
  ],
};

M.calf_raise = {
  start: 'down', reps: 15, focus: ['shin'], muscles: ['calves'],
  keys: { down: stand({ arms: both(HIPS) }), up: stand({ legs: both(foot(0, 0.1, { heel: 40 })), arms: both(HIPS), fit: { vary: ['x', 'y'], goals: { knee_r: 4, comx: 0.115 } } }) },
  seq: [UP(1, 'Onto the tiptoes'), HOLD(1, 'Hold at the top'), DOWN(2, 'Lower slowly', { label: 'Lower' }), HOLD(0.4, 'Bottom')],
};

M.soleus_raise = {
  start: 'down', reps: 15, focus: ['shin'], muscles: ['calves'], gear: { wall: 0.56 }, turn: -38,
  keys: {
    down: { x: -0.1, y: 0.84, tilt: 8, legs: both(foot(0, 0.1, { out: 3 })), arms: both(WALL_HANDS), look: 0, fit: { vary: ['x', 'y'], goals: { knee_r: 42, comx: 0.05 } } },
    up: { x: -0.02, y: 0.9, tilt: 8, legs: both(foot(0, 0.1, { out: 3, heel: 34 })), arms: both(WALL_HANDS), look: 0, fit: { vary: ['x', 'y'], goals: { knee_r: 42, comx: 0.115 } } },
  },
  seq: [UP(1, 'Heels up, knees stay bent'), HOLD(1, 'Hold at the top'), DOWN(3, 'Lower slowly (3 seconds)', { label: 'Lower' }), HOLD(0.3, 'Bottom')],
};

M.tibialis_raise = {
  start: 'down', reps: 15, focus: ['shin'], muscles: ['shins'], gear: { wall: -0.42 }, free: true,
  keys: {
    down: { x: -0.3, y: 0.85, tilt: -4, legs: both(foot(0, 0.1, { out: 3 })), arms: both(arm(4, 11, 10, 14, 24)), look: 0, fit: { vary: ['x', 'y'], goals: { knee_r: 4, back_pelvis: -0.42 } } },
    up: { x: -0.3, y: 0.85, tilt: -4, legs: both(foot(0, 0.1, { out: 3, toes: 26 })), arms: both(arm(4, 11, 10, 14, 24)), look: -10, fit: { vary: ['x', 'y'], goals: { knee_r: 4, back_pelvis: -0.42 } } },
  },
  seq: [UP(1, 'Toes up, heels stay on the floor', { label: 'Toes up' }), HOLD(1, 'Top'), DOWN(1.5, 'Lower slowly', { label: 'Lower' })],
};

M.wall_ball = {
  start: 'up', reps: 15, focus: ['thigh', 'upper'], muscles: ['quads', 'glutes', 'delts'], turn: -38, gear: { wall: 0.86, hold: { both: 'ball', size: 0.135 } },
  keys: {
    up: stand({ legs: both(foot(0, 0.16, { out: 14 })), arms: both(BALL) }),
    down: sink(110, 28, { legs: both(foot(0, 0.16, { out: 14 })), arms: both(BALL), look: 8 }),
    throw: stand({ legs: both(foot(0, 0.16, { out: 14, heel: 22 })), sp: [-4, 0, 0], arms: both(hold([0.2, 0.42, 0.13], { in: 'chest', elbow: [0.6, -0.4, 0.5], fingers: [0.3, 1, 0], palm: [0.25, 0, -1], fi: [0.12, 0.1, 0.5] })), look: 34, fit: { vary: ['x', 'y'], goals: { knee_r: 5, comx: 0.1 } } }),
  },
  seq: [
    DOWN(1, 'Squat deep, ball at the chest'),
    { to: 'throw', s: 0.6, label: 'Extend and throw', cue: 'From the legs to the target on the wall', breath: 'aus' },
    { to: 'up', s: 0.6, label: 'Catch the ball', toss: [0.71, 2.15] },
    HOLD(0.2, 'Standing'),
  ],
};

M.farmers_carry = {
  start: 'base', holdS: 30, sides: 'alternate', focus: ['fore', 'torso'], muscles: ['forearms', 'upperback', 'abs:b:0.5'], gear: DBS,
  keys: {
    base: stand({ legs: both(foot(0, 0.09, { out: 4 })), arms: both(arm(0, 7, 0, 6, 4, { fist: true })) }),
    lift: { x: 0.05, y: 0.9, z: -0.05, legs: pair(leg(42, 2, 2, 62, -8), foot(0, 0.09, { out: 4 })), arms: both(arm(0, 7, 0, 6, 4, { fist: true })), look: 0, fit: { vary: ['x', 'y', 'z'], goals: { knee_l: 5, comx: 0.05, comz: -0.05 } } },
  },
  seq: [{ to: 'lift', s: 0.3, label: 'Walk', cue: 'Upright, shoulders down, firm grip' }, { to: 'base', s: 0.3, label: 'Walk' }],
};

M.knee_pushup = {
  start: 'up', reps: 10, focus: ['upper', 'fore', 'torso'], muscles: ['chest', 'triceps', 'delts:b:0.6'],
  keys: {
    up: { x: -0.05, y: 0.3, tilt: 62, legs: both(knee(-0.36, 0.09)), arms: both(palm(0.42, 0.22)), look: -66, fit: { vary: ['x', 'y', 'tilt'], goals: { hipflex_r: 6, elbow_r: 7 } } },
    down: { x: 0.02, y: 0.16, tilt: 84, legs: both(knee(-0.36, 0.09)), arms: both(palm(0.42, 0.22, { elbow: [-0.8, 0.1, 0.62] })), look: -76, fit: { vary: ['x', 'y', 'tilt'], goals: { hipflex_r: 6, low_chest: 0.05 } } },
  },
  seq: [
    { to: 'down', s: 2, label: 'Lower', cue: 'Knees to head in one line', breath: 'ein' },
    HOLD(0.3, 'Bottom'),
    { to: 'up', s: 1, label: 'Push up', breath: 'aus' },
    HOLD(0.4, 'Top'),
  ],
};

M.incline_pushup = {
  start: 'up', reps: 12, focus: ['upper', 'fore', 'torso'], muscles: ['chest', 'triceps', 'delts:b:0.6'], gear: { box: [0.12, 0.6, 0.42, 0.36] },
  keys: {
    up: plank({ x: -0.28, y: 0.7, tilt: 50, legs: both(foot(-0.86, 0.08, { heel: 48, out: 0 })), arms: both(palm(0.19, 0.21, { y: 0.42 })), look: -52 }),
    down: plank({ x: -0.24, y: 0.55, tilt: 62, legs: both(foot(-0.86, 0.08, { heel: 58, out: 0 })), arms: both(palm(0.19, 0.21, { y: 0.42, elbow: [-0.8, 0.1, 0.62] })), look: -60, fit: { vary: ['x', 'y', 'tilt'], goals: { knee_r: 4, hipflex_r: 3, elbow_r: 100 } } }),
  },
  seq: [
    { to: 'down', s: 2, label: 'Lower', cue: 'Chest to the edge, body straight', breath: 'ein' },
    HOLD(0.3, 'Bottom'),
    { to: 'up', s: 1, label: 'Push up', breath: 'aus' },
    HOLD(0.4, 'Top'),
  ],
};

M.pike_pushup = {
  start: 'up', reps: 8, focus: ['upper', 'fore'], muscles: ['delts', 'triceps', 'upperback:b:0.4'],
  keys: {
    up: { x: -0.05, y: 0.82, tilt: 138, legs: both(foot(-0.42, 0.09, { heel: 40, out: 0 })), arms: both(palm(0.5, 0.22, { elbow: [0.5, -0.5, 0.8] })), head: [14, 0, 0], fit: { vary: ['x', 'y', 'tilt'], goals: { knee_r: 8, elbow_r: 6, hipflex_r: 88 } } },
    down: { x: 0.08, y: 0.72, tilt: 142, legs: both(foot(-0.42, 0.09, { heel: 52, out: 0 })), arms: both(palm(0.5, 0.22, { elbow: [0.5, -0.5, 0.8] })), head: [-6, 0, 0], fit: { vary: ['x', 'y', 'tilt'], goals: { knee_r: 8, low_head: 0.035, over_r: 0.03 } } },
  },
  seq: [
    { to: 'down', s: 2, label: 'Head towards the floor', cue: 'Hips stay high', breath: 'ein' },
    HOLD(0.3, 'Bottom'),
    { to: 'up', s: 1.2, label: 'Push up', breath: 'aus' },
    HOLD(0.4, 'Top'),
  ], floats: false,
};

M.bench_dip = {
  start: 'up', reps: 10, focus: ['upper', 'fore'], muscles: ['triceps', 'chest:b:0.5', 'delts:b:0.5'], gear: { box: [-0.86, -0.34, 0.42, 0.4] }, free: true,
  keys: {
    up: { x: -0.27, y: 0.5, tilt: -2, legs: both(foot(0.38, 0.1, { out: 4 })), arms: both(palm(-0.39, 0.2, { y: 0.42, elbow: [-1, 0, 0.2] })), look: 0, fit: { vary: ['y'], goals: { elbow_r: 6 } } },
    down: { x: -0.2, y: 0.26, tilt: -6, legs: both(foot(0.38, 0.1, { out: 4 })), arms: both(palm(-0.39, 0.2, { y: 0.42, elbow: [-1, 0, 0.2] })), look: 0, fit: { vary: ['y'], goals: { elbow_r: 88 } } },
  },
  seq: [
    { to: 'down', s: 2, label: 'Lower', cue: 'Elbows point back', breath: 'ein' },
    HOLD(0.3, 'Bottom'),
    { to: 'up', s: 1, label: 'Push up', breath: 'aus' },
    HOLD(0.4, 'Top'),
  ],
};

M.biceps_curl = {
  start: 'down', reps: 12, focus: ['upper'], muscles: ['biceps', 'forearms:b:0.5'], gear: DBS,
  keys: { down: stand({ arms: both(arm(2, 6, -4, 8, -72, { fist: true })) }), up: stand({ arms: both(arm(12, 6, -4, 136, -78, { fist: true })) }) },
  seq: [
    { to: 'up', s: 1, label: 'Bend', cue: 'Elbows stay by the body', breath: 'aus' },
    HOLD(0.4, 'Top'),
    { to: 'down', s: 2, label: 'Extend slowly', breath: 'ein' },
    HOLD(0.2, 'Bottom'),
  ],
};

M.triceps_extension = {
  start: 'up', reps: 12, focus: ['upper'], muscles: ['triceps'], gear: { hold: { both: 'db' } },
  keys: {
    up: stand({ arms: both(hold([0.06, 0.46, 0.035], { in: 'chest', elbow: [0.8, 0, 0.6], fingers: [0.25, 1, -0.2], palm: [0, 0.2, -1], fist: true })) }),
    down: stand({ sp: [-2, 0, 0], arms: both(hold([-0.17, 0.17, 0.035], { in: 'chest', elbow: [0.75, 0.7, 0.42], fingers: [-0.45, -0.85, -0.2], palm: [0, 0, -1], fist: true })) }),
  },
  seq: [
    { to: 'down', s: 2, label: 'Lower behind the head', cue: 'Upper arms stay beside the head', breath: 'ein' },
    HOLD(0.3, 'Bottom'),
    { to: 'up', s: 1, label: 'Extend', breath: 'aus' },
    HOLD(0.4, 'Top'),
  ],
};

M.lateral_raise = {
  start: 'down', reps: 12, focus: ['upper'], muscles: ['delts'], gear: DBS, turn: 90,
  keys: { down: stand({ arms: both(arm(6, 8, 0, 14, 0, { fist: true })) }), up: stand({ arms: both(arm(14, 84, 0, 14, 0, { fist: true, scap: [-6, 0] })) }) },
  seq: [
    { to: 'up', s: 1.2, label: 'Raise sideways', cue: 'Up to shoulder height, shoulders down', breath: 'aus' },
    HOLD(0.4, 'Top'),
    { to: 'down', s: 2, label: 'Lower', breath: 'ein' },
    HOLD(0.2, 'Bottom'),
  ],
};

M.band_pull_apart = {
  start: 'close', reps: 15, focus: ['upper', 'torso'], muscles: ['upperback', 'delts:b:0.7'], gear: { bands: ['hands'] }, turn: 90,
  keys: { close: stand({ arms: both(arm(86, 1, 0, 6, 72, { fist: true })) }), open: stand({ sp: [-3, 0, 0], arms: both(arm(82, 74, 0, 6, 72, { fist: true, scap: [0, -12] })) }) },
  seq: [
    { to: 'open', s: 1.2, label: 'Pull apart', cue: 'Shoulder blades together, arms long', breath: 'aus' },
    HOLD(0.6, 'Hold'),
    { to: 'close', s: 1.6, label: 'Bring back', breath: 'ein' },
    HOLD(0.2, 'Front'),
  ],
};

M.inverted_row = {
  start: 'down', reps: 10, focus: ['upper', 'torso'], muscles: ['upperback', 'lats', 'biceps:b:0.7'], gear: { bar: [-0.36, 0.92] }, free: true,
  keys: {
    down: { x: 0.05, y: 0.36, tilt: -70, legs: both(foot(0.74, 0.08, { toes: 58, out: 2 })), arms: both(grip(-0.36, 0.92, 0.24, { elbow: [-0.4, -0.9, 0.5] })), head: [8, 0, 0], fit: { vary: ['x', 'y', 'tilt'], goals: { knee_r: 4, hipflex_r: 0, elbow_r: 7 } } },
    up: { x: 0.05, y: 0.5, tilt: -60, legs: both(foot(0.74, 0.08, { toes: 48, out: 2 })), arms: both(grip(-0.36, 0.92, 0.24, { elbow: [-0.6, -0.9, 0.5], scap: [-6, -14] })), head: [10, 0, 0], fit: { vary: ['x', 'y', 'tilt'], goals: { knee_r: 4, hipflex_r: 0, elbow_r: 98 } } },
  },
  seq: [
    { to: 'up', s: 1.2, label: 'Chest to the bar', cue: 'Body stays in one line', breath: 'aus' },
    HOLD(0.4, 'Top'),
    { to: 'down', s: 2, label: 'Lower down', breath: 'ein' },
    HOLD(0.3, 'Bottom'),
  ],
};

M.hip_thrust = {
  start: 'down', reps: 12, focus: ['hip', 'thigh'], muscles: ['glutes', 'hams:b:0.6'], gear: { box: [-0.98, -0.52, 0.38, 0.46] }, free: true,
  keys: {
    down: { x: -0.17, y: 0.24, tilt: -44, sp: [10, 0, 0], legs: both(foot(0.33, 0.13, { out: 8 })), arms: both(HIPS), head: [24, 0, 0], fit: { vary: ['x', 'tilt'], goals: { atx_spine4: -0.44, aty_spine4: 0.5 } } },
    up: { x: -0.05, y: 0.48, tilt: -90, sp: [2, 0, 0], legs: both(foot(0.33, 0.13, { out: 8 })), arms: both(HIPS), head: [34, 0, 0], fit: { vary: ['x', 'y', 'tilt'], goals: { atx_spine4: -0.46, low_chest: 0.375, hipflex_r: 0 } } },
  },
  seq: [
    { to: 'up', s: 1.2, label: 'Pelvis up', cue: 'Glutes tight, knees over the heels', breath: 'aus' },
    HOLD(1, 'Hold at the top'),
    { to: 'down', s: 1.8, label: 'Lower', breath: 'ein' },
    HOLD(0.3, 'Bottom'),
  ],
};

M.single_leg_bridge = {
  start: 'down', reps: 10, sides: 'each', focus: ['hip', 'thigh'], muscles: ['glutes:r', 'hams:r:0.8', 'abs:b:0.4'],
  keys: {
    down: supine({ legs: pair(foot(0.42, 0.1, { out: 3 }), leg(46, 2, 0, 6, -6)) }),
    up: supine({ y: 0.32, tilt: -118, sp: [-4, 0, 0], head: [30, 0, 0], legs: pair(foot(0.42, 0.1, { out: 3 }), leg(2, 2, 0, 6, -6)), fit: { vary: ['x', 'y', 'tilt', 'nod'], goals: { hipflex_r: 2, atx_spine4: -0.345, low_chest: 0.01, low_head: 0.01 } } }),
  },
  seq: [
    { to: 'up', s: 1.4, label: 'Lift pelvis', cue: 'Pelvis stays level', breath: 'aus' },
    HOLD(1, 'Hold at the top'),
    { to: 'down', s: 2, label: 'Lower', breath: 'ein' },
    HOLD(0.4, 'Bottom'),
  ],
};

M.cossack_squat = {
  start: 'mid', reps: 6, sides: 'alternate', focus: ['thigh', 'hip'], muscles: ['quads:r', 'glutes:r', 'adductors:l'], turn: 90,
  keys: {
    mid: stand({ legs: both(foot(0, 0.5, { out: 14 })), arms: clasp() }),
    side: { x: -0.2, y: 0.4, z: 0.36, tilt: 38, sp: [10, 0, 0], legs: pair(foot(0, 0.5, { out: 24 }), foot(0, 0.5, { out: 10, toes: 34 })), arms: clasp(0.24), look: 0, fit: { vary: ['x', 'y', 'z'], goals: { knee_r: 124, knee_l: 5, comx: 0.03 } } },
  },
  seq: [
    { to: 'side', s: 2, label: 'Low to the side', cue: 'Heel stays on the floor, other leg long', breath: 'ein' },
    HOLD(0.5, 'Bottom'),
    { to: 'mid', s: 1.5, label: 'Back to centre', breath: 'aus' },
    HOLD(0.3, 'Centre'),
  ],
};

M.side_lying_leg_raise = {
  start: 'down', reps: 15, sides: 'each', focus: ['thigh'], muscles: ['abductors:r', 'glutes:r:0.5'], turn: 90,
  keys: { down: sideLying({ legs: pair(leg(0, -4, 0, 3, 0), leg(26, -5, 0, 48, -20)) }), up: sideLying({ legs: pair(leg(-2, 40, -4, 3, 4), leg(26, -5, 0, 48, -20)) }) },
  seq: [
    { to: 'up', s: 1.2, label: 'Lift leg', cue: 'Toes point forward, no tilting', breath: 'aus' },
    HOLD(0.6, 'Top'),
    { to: 'down', s: 1.8, label: 'Lower', breath: 'ein' },
    HOLD(0.2, 'Bottom'),
  ],
};

M.clamshell = {
  start: 'closed', reps: 15, sides: 'each', focus: ['thigh'], muscles: ['abductors:r', 'glutes:r'], turn: 90,
  keys: {
    closed: sideLying({ legs: pair(toe([0.02, -0.565, 0.005], { in: 'pelvis', knee: [1, 0, 0.02], ank: 0 }), leg(48, -4, 0, 92, 0)) }),
    open: sideLying({ legs: pair(toe([0.02, -0.565, 0.005], { in: 'pelvis', knee: [0.62, 0, 0.86], ank: 0 }), leg(48, -4, 0, 92, 0)) }),
  },
  seq: [
    { to: 'open', s: 1.2, label: 'Open knees', cue: 'Feet stay together, pelvis still', breath: 'aus' },
    HOLD(0.6, 'Top'),
    { to: 'closed', s: 1.6, label: 'Close', breath: 'ein' },
    HOLD(0.2, 'Closed'),
  ],
};

M.monster_walk = {
  start: 'base', reps: 10, sides: 'alternate', focus: ['hip', 'thigh'], muscles: ['abductors', 'glutes'], gear: { bands: ['thighs'] }, turn: 90,
  keys: {
    base: WALK(0.15, 0),
    lift: { ...WALK(0.3, 0.05), z: -0.12 },
    wide: { ...WALK(0.45, 0), z: 0.15, fit: { vary: ['x', 'y'], goals: { knee_l: 40, comx: 0.05 } } },
  },
  seq: [
    { to: 'lift', s: 0.4, label: 'Step sideways', cue: 'Keep tension in the band', lift: 0 },
    { to: 'wide', s: 0.4, label: 'Sit up', lift: 0 },
    { to: 'lift', s: 0.4, label: 'Back', lift: 0 },
    { to: 'base', s: 0.4, label: 'Sit up', lift: 0 },
  ],
};

M.donkey_kick = {
  start: 'base', reps: 12, sides: 'each', focus: ['hip'], muscles: ['glutes:r', 'hams:r:0.6'],
  keys: { base: quad(), kick: quad({ legs: pair(leg(-14, 2, 0, 88, 6), knee(0, 0.1)), look: -70, fit: { vary: ['x', 'y', 'tilt'], goals: { hipflex_l: 86, elbow_r: 7 } } }) },
  seq: [
    { to: 'kick', s: 1, label: 'Heel to the ceiling', cue: 'No arched back, pelvis stays straight', breath: 'aus' },
    HOLD(0.5, 'Top'),
    { to: 'base', s: 1.4, label: 'Back', breath: 'ein' },
    HOLD(0.2, 'All fours'),
  ],
};

M.nordic_hamstring = {
  start: 'up', reps: 5, focus: ['thigh'], muscles: ['hams', 'glutes:b:0.6', 'calves:b:0.4'], gear: { bar: [-0.37, 0.15] }, free: true,
  keys: {
    up: { x: 0.01, y: 0.46, tilt: 4, legs: both(knee(0, 0.1)), arms: both(arm(24, 8, 6, 92, 40)), look: 0, fit: { vary: ['x', 'y'], goals: { hipflex_r: 4 } } },
    lean: { x: 0.28, y: 0.35, tilt: 44, legs: both(knee(0, 0.1)), arms: both(arm(44, 10, 6, 84, 60, { flat: true })), look: -30, fit: { vary: ['x', 'y'], goals: { hipflex_r: 6 } } },
    catch: { x: 0.38, y: 0.2, tilt: 72, legs: both(knee(0, 0.1)), arms: both(palm(0.78, 0.22, { elbow: [-0.7, 0, 0.6] })), look: -60, fit: { vary: ['x', 'y', 'tilt'], goals: { hipflex_r: 8, elbow_r: 74 } } },
  },
  seq: [
    { to: 'lean', s: 2.5, label: 'Slowly forward', cue: 'Hips extended, brake with the back of the legs', breath: 'ein' },
    { to: 'catch', s: 0.7, label: 'Catch' },
    HOLD(0.3, 'Hands on the floor'),
    { to: 'up', s: 1.4, label: 'Push back', cue: 'Push off with the hands', breath: 'aus' },
    HOLD(0.6, 'Kneeling'),
  ],
};

M.pogo_jumps = {
  start: 'ground', holdS: 20, focus: ['shin'], muscles: ['calves'], off: 0.945,
  keys: {
    ground: stand({ legs: both(foot(0, 0.09, { heel: 14, out: 4 })), arms: both(arm(12, 9, 10, 62, 20)), fit: { vary: ['x', 'y'], goals: { knee_r: 16, comx: 0.09 } } }),
    air: { x: 0.08, y: 1.01, legs: both(leg(3, 4, 4, 6, -26, { toe: 10 })), arms: both(arm(20, 9, 10, 70, 20)), look: 0 },
  },
  seq: [
    { to: 'air', s: 0.25, label: 'Up', cue: 'Only from the ankle, short contacts', air: true },
    { to: 'ground', s: 0.25, label: 'Land', air: true },
  ],
};

/* ---------- More strength ---------- */
M.front_raise = {
  start: 'down', reps: 12, focus: ['upper'], muscles: ['delts'], gear: DBS,
  keys: { down: stand({ arms: both(arm(8, 5, 0, 8, 66, { fist: true })) }), up: stand({ arms: both(arm(88, 4, 0, 8, 78, { fist: true })) }) },
  seq: [
    { to: 'up', s: 1.2, label: 'Raise forward', cue: 'Up to shoulder height, no swinging', breath: 'aus' },
    HOLD(0.4, 'Top'),
    { to: 'down', s: 2, label: 'Lower', breath: 'ein' },
    HOLD(0.2, 'Bottom'),
  ],
};

M.floor_press = {
  start: 'up', reps: 12, focus: ['upper', 'fore'], muscles: ['chest', 'triceps', 'delts:b:0.6'], gear: DBS,
  keys: {
    up: supine({ arms: both(arm(88, 6, 0, 6, 40, { fist: true })) }),
    down: supine({ arms: both(arm(-4, 46, 0, 92, 30, { fist: true })) }),
  },
  seq: [
    { to: 'down', s: 2, label: 'Lower', cue: 'Upper arms touch the floor lightly', breath: 'ein' },
    HOLD(0.3, 'Bottom'),
    { to: 'up', s: 1, label: 'Push up', cue: 'Weights over the shoulders', breath: 'aus' },
    HOLD(0.4, 'Top'),
  ],
};

M.renegade_row = {
  start: 'plank', reps: 8, sides: 'alternate', focus: ['upper', 'torso'], muscles: ['lats:r', 'upperback:r', 'abs', 'triceps:l:0.5'], gear: DBS, free: true,
  keys: {
    plank: plank({ legs: both(foot(-0.8, 0.2, { heel: 72, out: 0 })), arms: both(grip(0.5, 0.055, 0.2, { axis: [1, 0, 0], hang: false, elbow: [-1, -0.1, 0.12] })) }),
    row: plank({ z: -0.045, roll: 0, high: [0, 0, 7], legs: both(foot(-0.8, 0.2, { heel: 72, out: 0 })), arms: pair(arm(-34, 9, 0, 98, 4, { fist: true, scap: [-2, -14] }), grip(0.5, 0.055, 0.2, { axis: [1, 0, 0], hang: false, elbow: [-1, -0.1, 0.12] })), fit: { vary: ['x', 'y', 'tilt'], goals: { knee_r: 6, elbow_l: 10, hipflex_r: 4 } } }),
  },
  seq: [
    { to: 'row', s: 1, label: 'Pull', cue: 'Elbow close to the body, hips still', breath: 'aus' },
    HOLD(0.4, 'Top'),
    { to: 'plank', s: 1.4, label: 'Lower down', breath: 'ein' },
    HOLD(0.3, 'Plank'),
  ],
};

M.decline_pushup = {
  start: 'up', reps: 8, focus: ['upper', 'fore', 'torso'], muscles: ['chest', 'delts', 'triceps'], gear: { box: [-1.12, -0.62, 0.36, 0.3] },
  keys: {
    up: plank({ y: 0.62, tilt: 86, legs: both(foot(-0.86, 0.075, { y: 0.36, heel: 78, out: 0 })), arms: both(palm(0.46, 0.22)), look: -76 }),
    down: plank({ y: 0.42, tilt: 100, legs: both(foot(-0.86, 0.075, { y: 0.36, heel: 84, out: 0 })), arms: both(palm(0.46, 0.22, { elbow: [-0.6, -0.55, 0.6] })), look: -80, fit: { vary: ['x', 'y', 'tilt'], goals: { knee_r: 4, hipflex_r: 3, low_chest: 0.07 } } }),
  },
  seq: [
    { to: 'down', s: 2, label: 'Lower', cue: 'Body straight, do not sag in the middle', breath: 'ein' },
    HOLD(0.3, 'Bottom'),
    { to: 'up', s: 1, label: 'Push up', breath: 'aus' },
    HOLD(0.5, 'Top'),
  ],
};

M.wall_pushup = {
  start: 'up', reps: 12, focus: ['upper', 'fore'], muscles: ['chest', 'triceps', 'delts:b:0.6'], gear: { wall: 0.72 }, turn: -38, free: true,
  keys: {
    up: { x: 0.14, y: 0.88, tilt: 10, legs: both(foot(0, 0.1, { out: 3 })), arms: both(palm(0.72, 0.21, { y: 1.29, wall: 1 })), look: 0, fit: { vary: ['x', 'y', 'tilt'], goals: { knee_r: 4, hipflex_r: 0, elbow_r: 9 } } },
    down: { x: 0.24, y: 0.86, tilt: 18, legs: both(foot(0, 0.1, { out: 3 })), arms: both(palm(0.72, 0.21, { y: 1.29, wall: 1, elbow: [-0.7, -0.45, 0.6] })), look: 4, fit: { vary: ['x', 'y', 'tilt'], goals: { knee_r: 4, hipflex_r: 0, elbow_r: 96 } } },
  },
  seq: [
    { to: 'down', s: 2, label: 'Lean in', cue: 'Body in one line, heels stay down', breath: 'ein' },
    HOLD(0.3, 'Close'),
    { to: 'up', s: 1, label: 'Push away', breath: 'aus' },
    HOLD(0.4, 'Long arms'),
  ],
};

M.push_press = {
  start: 'rack', reps: 8, focus: ['upper', 'thigh'], muscles: ['delts', 'triceps', 'quads:b:0.7', 'glutes:b:0.5'], gear: DBS,
  keys: {
    rack: stand({ legs: both(foot(0, 0.13, { out: 10 })), arms: both(RACK) }),
    dip: sink(46, 6, { legs: both(foot(0, 0.13, { out: 10 })), low: [0, 0, 0], arms: both(RACK), look: 0 }),
    press: stand({ legs: both(foot(0, 0.13, { out: 10 })), arms: both(PRESSED), look: 4 }),
  },
  seq: [
    { to: 'dip', s: 0.5, label: 'Dip', cue: 'Short dip, heels stay down', breath: 'ein' },
    { to: 'press', s: 0.6, label: 'Drive up', cue: 'Legs start, arms finish', breath: 'aus' },
    HOLD(0.4, 'Top'),
    { to: 'rack', s: 1.2, label: 'Back to the shoulders' },
    HOLD(0.3, 'Standing'),
  ],
};

M.box_squat = {
  start: 'up', reps: 10, focus: ['thigh', 'hip'], muscles: ['quads', 'glutes'], gear: { box: [-0.66, -0.22, 0.4, 0.28] }, free: true,
  keys: {
    up: stand({ legs: both(foot(0, 0.16, { out: 14 })), arms: both(HANG) }),
    sit: sink(96, 30, { legs: both(foot(0, 0.16, { out: 14 })), low: [-6, 0, 0], fit: { vary: ['x', 'y'], goals: { knee_r: 98, low_pelvis: 0.4 } } }),
  },
  seq: [
    { to: 'sit', s: 2, label: 'Sit back', cue: 'Hips back until you touch the box', breath: 'ein' },
    HOLD(0.5, 'Touch'),
    { to: 'up', s: 1.4, label: 'Stand up', cue: 'Push through the heels, no rocking', breath: 'aus' },
    HOLD(0.5, 'Top'),
  ],
};

M.triceps_kickback = {
  start: 'bent', reps: 12, focus: ['upper'], muscles: ['triceps'], gear: DBS,
  keys: {
    bent: sink(30, 62, { legs: both(foot(0, 0.11, { out: 6 })), low: [-8, 0, 0], arms: both(arm(-14, 6, 0, 96, 0, { fist: true, scap: [0, -8] })), look: -44, fit: { vary: ['x', 'y'], goals: { knee_r: 30, comx: 0.05 } } }),
    long: sink(30, 62, { legs: both(foot(0, 0.11, { out: 6 })), low: [-8, 0, 0], arms: both(arm(-20, 6, 0, 5, 0, { fist: true, scap: [0, -8] })), look: -44, fit: { vary: ['x', 'y'], goals: { knee_r: 30, comx: 0.05 } } }),
  },
  seq: [
    { to: 'long', s: 1, label: 'Extend back', cue: 'Upper arms stay beside the body', breath: 'aus' },
    HOLD(0.5, 'Long'),
    { to: 'bent', s: 1.6, label: 'Bend', breath: 'ein' },
    HOLD(0.2, 'Bent'),
  ],
};

M.pullover = {
  start: 'up', reps: 10, focus: ['upper', 'torso'], muscles: ['lats', 'chest', 'triceps:b:0.5'], gear: { hold: { both: 'db' } },
  keys: {
    up: supine({ arms: both(hold([0.55, 0.04, 0.035], { in: 'chest', elbow: [0, -0.4, 1], fingers: [1, 0.15, -0.15], palm: [0, 0, -1], fist: true })) }),
    over: supine({ sp: [-2, 0, 0], arms: both(hold([0.12, 0.58, 0.035], { in: 'chest', elbow: [0.6, 0, 1], fingers: [0.1, 1, -0.15], palm: [0, 0, -1], fist: true })) }),
  },
  seq: [
    { to: 'over', s: 2, label: 'Lower behind the head', cue: 'Arms long, ribs stay down', breath: 'ein' },
    HOLD(0.3, 'Stretch'),
    { to: 'up', s: 1.4, label: 'Pull back over the chest', breath: 'aus' },
    HOLD(0.4, 'Top'),
  ],
};

M.single_leg_calf_raise = {
  start: 'down', reps: 12, sides: 'each', focus: ['shin'], muscles: ['calves:r'], gear: { wall: 0.56 }, turn: -38,
  keys: {
    down: { x: 0.02, y: 0.9, z: 0.05, tilt: 4, legs: pair(foot(0, 0.05, { out: 3 }), leg(10, 2, 2, 74, -30)), arms: both(WALL_HANDS), look: 0, fit: { vary: ['x', 'y', 'z'], goals: { knee_r: 4, comx: 0.07, comz: 0.05 } } },
    up: { x: 0.08, y: 0.97, z: 0.05, tilt: 4, legs: pair(foot(0, 0.05, { out: 3, heel: 40 }), leg(10, 2, 2, 74, -30)), arms: both(WALL_HANDS), look: 0, fit: { vary: ['x', 'y', 'z'], goals: { knee_r: 4, comx: 0.115, comz: 0.05 } } },
  },
  seq: [UP(1, 'Onto the tiptoes of one foot'), HOLD(1, 'Hold at the top'), DOWN(2, 'Lower slowly', { label: 'Lower' }), HOLD(0.4, 'Bottom')],
};

/* ---------- Core ---------- */
M.copenhagen = {
  start: 'down', reps: 6, sides: 'each', focus: ['thigh', 'torso'], muscles: ['adductors:r', 'obliques:l', 'delts:l:0.4'], turn: 60, free: true, gear: { box: [-0.26, 0.16, 0.4, 0.2, 0.84] },
  keys: {
    down: { x: 0, y: 0.15, z: -0.03, roll: -76, sp: [0, 41, 0], legs: pair(lay(0, 0.45, 0.78, { pitch: null, ank: -12, knee: [1, 0, 0] }), leg(46, -26, 0, 74, -10)), arms: pair(HIPS, elbow(0, 0.5)), fit: { vary: ['y', 'z', 'roll'], goals: { knee_r: 4, low_pelvis: 0.08 } } },
    up: { x: 0, y: 0.44, z: 0, roll: -86, legs: pair(lay(0, 0.45, 0.78, { pitch: null, ank: -12, knee: [1, 0, 0] }), leg(46, -4, 0, 74, -10)), arms: pair(HIPS, elbow(0, 0.5)), fit: { vary: ['y', 'z', 'roll'], goals: { knee_r: 4, aty_pelvis: 0.43 } } },
  },
  seq: [
    { to: 'up', s: 1.4, label: 'Lift hips', cue: 'Upper leg presses into the bench', breath: 'aus' },
    HOLD(2, 'Hold'),
    { to: 'down', s: 1.6, label: 'Lower', breath: 'ein' },
    HOLD(0.4, 'Bottom'),
  ],
};

/** On the back, knees over the hips. */
const TABLE = leg(90, 4, 3, 88, 0);
M.dead_bug = {
  start: 'base', reps: 8, sides: 'alternate', focus: ['torso'], muscles: ['abs', 'hipflexors:b:0.6'],
  keys: {
    base: supine({ legs: both(TABLE), arms: both(arm(90, 3, 0, 5, 20, { flat: true })) }),
    reach: supine({ legs: pair(leg(13, 3, 2, 5, -12), TABLE), arms: pair(arm(90, 3, 0, 5, 20, { flat: true }), arm(166, 6, 0, 5, 20, { flat: true, scap: [6, 0] })) }),
  },
  seq: [
    { to: 'reach', s: 2, label: 'Extend', cue: 'Lower back stays on the floor', breath: 'aus' },
    HOLD(0.5, 'Long'),
    { to: 'base', s: 1.5, label: 'Back to centre', breath: 'ein' },
    HOLD(0.3, 'Centre'),
  ],
};

/** A hand on the outside of its thigh, `down` metres below the hip. */
const SLIDE = (down, s, o = {}) => hold([0.005, -down, 0.094], { in: `thigh_${s}`, elbow: [-1, 0, 0.45], fingers: [0.05, -1, 0], palm: [0, 0, -1], fi: [0.12, 0.1, 0], ...o });

M.side_crunch = {
  start: 'base', reps: 10, sides: 'alternate', focus: ['torso'], muscles: ['obliques:l', 'obliques:r:0.4'], turn: 90,
  keys: {
    base: stand({ legs: both(foot(0, 0.13, { out: 8 })), arms: pair(SLIDE(0.135, 'r'), SLIDE(0.135, 'l')) }),
    bend: stand({ legs: both(foot(0, 0.13, { out: 8 })), z: -0.04, sp: [0, 36, 0], arms: pair(SLIDE(0.27, 'r'), SLIDE(0.03, 'l')), look: null, head: [0, 6, 0], fit: { vary: ['x', 'y', 'z'], goals: { knee_l: 5, comx: 0.045, comz: 0 } } }),
  },
  seq: [
    { to: 'bend', s: 1.5, label: 'Lean sideways', cue: 'Do not bend forward', breath: 'ein' },
    HOLD(0.3, 'Bottom'),
    { to: 'base', s: 1.2, label: 'Straighten up', cue: 'From the side abdominals', breath: 'aus' },
    HOLD(0.3, 'Centre'),
  ],
};

/** Lying with set-up feet, the upper back rolled up by `curl` degrees. */
const curl = (deg, o = {}) => supine({ tilt: -90, sp: [deg * 0.72, 0, 0], high: [deg * 0.28, 0, 0], head: [deg * 0.22, 0, 0], fit: { vary: ['y'], goals: { low_pelvis: 0 } }, ...o });
M.crunch = {
  start: 'down', reps: 15, focus: ['torso'], muscles: ['abs'],
  keys: { down: supine({ arms: both(EARS) }), up: curl(38, { arms: both(EARS) }) },
  seq: [
    { to: 'up', s: 1, label: 'Curl in', cue: 'Power from the abs, neck relaxed', breath: 'aus' },
    HOLD(0.6, 'Top'),
    { to: 'down', s: 1.6, label: 'Lay down', breath: 'ein' },
    HOLD(0.3, 'Bottom'),
  ],
};

M.bicycle_crunch = {
  start: 'mid', reps: 10, sides: 'alternate', focus: ['torso'], muscles: ['abs', 'obliques', 'hipflexors:b:0.5'],
  keys: {
    mid: curl(34, { legs: both(leg(84, 4, 3, 86, 0)), arms: both(EARS) }),
    twist: curl(38, { sp: [30, 0, 40], legs: pair(leg(116, 3, 2, 112, 0), leg(26, 3, 2, 6, -20)), arms: both(EARS) }),
  },
  seq: [
    { to: 'twist', s: 0.7, label: 'Knee to opposite elbow', cue: 'Shoulders stay up', breath: 'aus' },
    HOLD(0.2, 'Rotate'),
    { to: 'mid', s: 0.6, label: 'Change over', breath: 'ein' },
  ],
};

M.reverse_crunch = {
  start: 'down', reps: 12, focus: ['torso'], muscles: ['abs', 'hipflexors:b:0.5'],
  keys: {
    down: supine({ legs: both(leg(84, 4, 3, 92, 0)) }),
    up: supine({ y: 0.18, tilt: -128, sp: [46, 0, 0], legs: both(leg(116, 4, 3, 112, 0)), head: [-4, 0, 0], fit: { vary: ['x', 'y', 'nod'], goals: { atx_spine4: -0.3, low_chest: 0, low_head: 0.01 } } }),
  },
  seq: [
    { to: 'up', s: 1.2, label: 'Tuck pelvis', cue: 'Knees towards the chest, no momentum', breath: 'aus' },
    HOLD(0.3, 'Top'),
    { to: 'down', s: 1.8, label: 'Lay down slowly', breath: 'ein' },
    HOLD(0.3, 'Bottom'),
  ],
};

M.leg_raise = {
  start: 'down', reps: 12, focus: ['torso', 'thigh'], muscles: ['abs', 'hipflexors'],
  keys: { down: supine({ legs: both(leg(8, 2, 0, 4, -24)) }), up: supine({ legs: both(leg(86, 2, 0, 5, -16)) }) },
  seq: [
    { to: 'up', s: 1.5, label: 'Lift legs', cue: 'Lower back stays on the floor', breath: 'aus' },
    HOLD(0.4, 'Top'),
    { to: 'down', s: 2.5, label: 'Lower slowly', cue: 'Do not lower the heels fully', breath: 'ein' },
    HOLD(0.3, 'Bottom'),
  ],
};

M.flutter_kicks = {
  start: 'mid', holdS: 30, sides: 'alternate', focus: ['torso', 'thigh'], muscles: ['abs', 'hipflexors'],
  keys: { mid: supine({ legs: both(leg(17, 2, 0, 4, -30)) }), kick: supine({ legs: pair(leg(28, 2, 0, 4, -30), leg(7, 2, 0, 6, -30)) }) },
  seq: [{ to: 'kick', s: 0.34, label: 'Small beats', cue: 'Lower back on the floor' }, { to: 'mid', s: 0.34, label: 'Switch' }],
};

M.hollow_hold = {
  start: 'hold', holdS: 20, focus: ['torso'], muscles: ['abs', 'hipflexors:b:0.6'],
  keys: {
    flat: supine({ legs: both(leg(1, 2, 0, 2, -30)), arms: both(arm(172, 6, 0, 6, 20, { flat: true })) }),
    hold: curl(22, { legs: both(leg(19, 1, 0, 3, -34)), arms: both(arm(166, 4, 0, 4, 20, { flat: true, scap: [8, 0] })) }),
  },
  intro: { from: 'flat', seq: [{ to: 'hold', s: 1.6, label: 'Lift shoulders and legs' }] },
  seq: STILL('Lower back firmly on the floor'),
};

M.v_up = {
  start: 'down', reps: 10, focus: ['torso', 'thigh'], muscles: ['abs', 'hipflexors'],
  keys: {
    down: supine({ legs: both(leg(3, 2, 0, 3, -30)), arms: both(arm(172, 6, 0, 6, 20, { flat: true })) }),
    up: { x: 0.03, y: 0.12, tilt: -50, sp: [34, 0, 0], head: [2, 0, 0], legs: both(leg(94, 2, 0, 6, -24)), arms: both(arm(98, 4, 0, 5, 30, { flat: true, scap: [0, 10] })), fit: { vary: ['y'], goals: { low_pelvis: 0 } } },
  },
  seq: [
    { to: 'up', s: 1, label: 'Fold together', cue: 'Hands towards the feet', breath: 'aus' },
    HOLD(0.3, 'Top'),
    { to: 'down', s: 1.6, label: 'Lay down slowly', breath: 'ein' },
    HOLD(0.3, 'Bottom'),
  ],
};

/** Flat on the front; the legs keep to the floor whatever the hips do. */
const prone = (o = {}) => ({ x: 0, y: 0.1, tilt: 90, legs: both(leg(-90, 5, 4, 2, -62, { world: true })), arms: both(palm(0.42, 0.24)), head: [-8, 0, 0], fit: { vary: ['y'], goals: { low_pelvis: 0 } }, ...o });
M.superman = {
  start: 'down', reps: 10, focus: ['torso', 'hip'], muscles: ['back', 'glutes', 'upperback:b:0.7'],
  keys: {
    down: prone({ sp: [-6, 0, 0], arms: both(arm(172, 8, 0, 6, 90, { flat: true })) }),
    up: prone({ sp: [-40, 0, 0], head: [4, 0, 0], legs: both(leg(-102, 5, 4, 4, -58, { world: true })), arms: both(arm(178, 8, 0, 6, 90, { flat: true, scap: [6, -6] })) }),
  },
  seq: [
    { to: 'up', s: 1.2, label: 'Lift off', cue: 'Eyes on the floor, neck long', breath: 'aus' },
    HOLD(1.5, 'Hold'),
    { to: 'down', s: 1.5, label: 'Lay down', breath: 'ein' },
    HOLD(0.5, 'Bottom'),
  ],
};

M.swimmer = {
  start: 'base', holdS: 30, sides: 'alternate', focus: ['torso', 'hip'], muscles: ['back', 'glutes', 'delts:b:0.6'],
  keys: {
    base: prone({ sp: [-26, 0, 0], head: [2, 0, 0], legs: both(leg(-97, 5, 4, 4, -58, { world: true })), arms: both(arm(172, 8, 0, 6, 90, { flat: true })) }),
    lift: prone({ sp: [-28, 0, 4], head: [2, 0, 0], legs: pair(leg(-93, 5, 4, 4, -58, { world: true }), leg(-107, 5, 4, 4, -58, { world: true })), arms: pair(arm(188, 8, 0, 5, 90, { flat: true, scap: [8, -6] }), arm(164, 8, 0, 8, 90, { flat: true })) }),
  },
  seq: [{ to: 'lift', s: 0.45, label: 'Arm and opposite leg up', cue: 'Small, calm beats, neck long' }, { to: 'base', s: 0.45, label: 'Switch' }],
};

M.shoulder_tap = {
  start: 'plank', reps: 10, sides: 'alternate', focus: ['torso', 'upper'], muscles: ['abs', 'obliques', 'delts:l'],
  keys: {
    plank: plank({ legs: both(foot(-0.8, 0.2, { heel: 72, out: 0 })) }),
    tap: plank({ z: -0.05, legs: both(foot(-0.8, 0.2, { heel: 72, out: 0 })), arms: pair(hold([0.12, -0.06, -0.09], { in: 'chest', elbow: [0.75, -0.7, 0.35], fingers: [0.05, 0.25, -1], palm: [-1, 0, -0.1], flat: true }), palm(0.5, 0.22)), fit: { vary: ['x', 'y', 'tilt'], goals: { knee_r: 5, elbow_l: 6, hipflex_r: 4 } } }),
  },
  seq: [
    { to: 'tap', s: 0.6, label: 'Tap shoulder', cue: 'Hips stay still' },
    HOLD(0.2, 'Tap'),
    { to: 'plank', s: 0.5, label: 'Hand back' },
    HOLD(0.2, 'Front support'),
  ],
};

/** All fours on the toes; `low` is the height of the knees over the floor. */
const bear = (low, o = {}) => quad({ x: -0.02, y: 0.47, legs: both(foot(-0.55, 0.1, { heel: 74, out: 0 })), fit: { vary: ['x', 'y', 'tilt'], goals: { low_knee_r: low, elbow_r: 7, hipflex_r: 88 } }, ...o });
M.bear_plank = {
  start: 'hold', holdS: 30, focus: ['torso', 'thigh'], muscles: ['abs', 'quads', 'delts:b:0.5'],
  keys: { quad: bear(0.0), hold: bear(0.09) },
  intro: { from: 'quad', seq: [{ to: 'hold', s: 1.5, label: 'Lift your knees' }] },
  seq: STILL('Knees hover, back stays flat'),
};

M.glute_bridge_march = {
  start: 'bridge', reps: 8, sides: 'alternate', focus: ['hip', 'torso'], muscles: ['glutes:l', 'hams:l:0.7', 'abs', 'hipflexors:r:0.6'],
  keys: {
    down: supine(),
    bridge: BRIDGE(),
    march: BRIDGE({ legs: pair(leg(84, 3, 2, 92, 4), foot(0.42, 0.11, { out: 4 })), fit: { vary: ['x', 'y', 'tilt', 'nod'], goals: { hipflex_l: 4, atx_spine4: -0.345, low_chest: 0.01, low_head: 0.01 } } }),
  },
  intro: { from: 'down', seq: [{ to: 'bridge', s: 1.2, label: 'Lift pelvis' }] },
  seq: [
    { to: 'march', s: 0.8, label: 'Raise knee', cue: 'Pelvis stays up and straight', breath: 'aus' },
    HOLD(0.4, 'Top'),
    { to: 'bridge', s: 0.8, label: 'Foot down', breath: 'ein' },
  ],
};

/** Sitting, the trunk leaning back by `lean` degrees. */
const sit = (lean, o = {}) => ({ x: 0, y: 0.1, tilt: -lean, legs: both(foot(0.5, 0.11, { out: 4 })), arms: clasp(0.26), look: 0, fit: { vary: ['y'], goals: { low_pelvis: 0 } }, ...o });
M.russian_twist = {
  start: 'mid', reps: 10, sides: 'alternate', focus: ['torso'], muscles: ['obliques', 'abs'], turn: 24,
  keys: { mid: sit(36, { sp: [18, 0, 0] }), side: sit(36, { sp: [18, 0, 58], look: null, head: [0, 0, 6], arms: clasp(0.28) }) },
  seq: [
    { to: 'side', s: 0.7, label: 'Turn sideways', cue: 'Upper body rotates, feet stay still', breath: 'aus' },
    HOLD(0.2, 'Side'),
    { to: 'mid', s: 0.6, label: 'To the centre', breath: 'ein' },
  ],
};

/** Arms folded over the chest, each hand near the other shoulder. */
const ARMS_FOLDED = pair(hold([0.158, -0.012, -0.085], { in: 'chest', elbow: [0.75, -0.55, 0.6], fingers: [-0.3, 0.55, -0.8], palm: [-1, 0, 0.3], fi: [0.2, 0.15, 0] }), hold([0.122, 0.012, -0.085], { in: 'chest', elbow: [0.55, -0.55, 0.6], fingers: [-0.3, 0.55, -0.8], palm: [-1, 0, 0.3], fi: [0.2, 0.15, 0] }));

M.sit_up = {
  start: 'down', reps: 12, focus: ['torso', 'hip'], muscles: ['abs', 'hipflexors:b:0.7'],
  keys: {
    down: supine({ arms: ARMS_FOLDED }),
    half: curl(54, { x: 0, tilt: -72, arms: ARMS_FOLDED }),
    up: sit(16, { x: -0.03, sp: [24, 0, 0], legs: both(foot(0.42, 0.11, { out: 4 })), arms: ARMS_FOLDED, look: -4 }),
  },
  seq: [
    { to: 'up', s: 1.4, label: 'Sit up', cue: 'Roll up, feet stay on the floor', breath: 'aus', via: { half: 0.42 } },
    HOLD(0.3, 'Top'),
    { to: 'down', s: 2, label: 'Roll down', cue: 'Vertebra by vertebra', breath: 'ein', via: { half: 0.58 } },
    HOLD(0.3, 'Bottom'),
  ],
};

M.toe_touch = {
  start: 'down', reps: 12, focus: ['torso'], muscles: ['abs'],
  keys: { down: supine({ legs: both(leg(88, 2, 0, 5, 0)), arms: both(arm(92, 2, 0, 5, 30, { flat: true })) }), up: curl(46, { legs: both(leg(88, 2, 0, 5, 0)), arms: both(arm(96, 1, 0, 3, 30, { flat: true, scap: [0, 12] })) }) },
  seq: [
    { to: 'up', s: 1, label: 'Reach for the toes', cue: 'Shoulder blades lift, legs stay vertical', breath: 'aus' },
    HOLD(0.4, 'Top'),
    { to: 'down', s: 1.4, label: 'Lay down', breath: 'ein' },
    HOLD(0.2, 'Bottom'),
  ],
};

const LOW = elbow(0.58, 0.19, { yaw: 6 }); const HIGH = palm(0.5, 0.19);
M.plank_up_down = {
  start: 'low', reps: 8, focus: ['torso', 'upper'], muscles: ['abs', 'triceps', 'chest:b:0.6'],
  keys: {
    low: plank({ y: 0.3, tilt: 82, arms: both(LOW), look: -80, fit: { vary: ['x', 'y', 'tilt'], goals: { knee_r: 4, hipflex_r: 4 } } }),
    one: plank({ y: 0.38, tilt: 78, roll: -9, high: [0, 0, -8], arms: pair(HIGH, LOW), fit: { vary: ['x', 'y', 'tilt', 'roll'], goals: { knee_l: 4, hipflex_l: 4 } } }),
    high: plank({ arms: both(HIGH) }),
  },
  seq: [
    { to: 'high', s: 1.2, label: 'Up onto the hands', cue: 'One hand after the other, hips still', breath: 'aus', via: { one: 0.48 } },
    HOLD(0.4, 'High plank'),
    { to: 'low', s: 1.2, label: 'Down onto the forearms', breath: 'ein', via: { one: 0.52 } },
    HOLD(0.4, 'Forearm plank'),
  ],
};

M.side_plank_dip = {
  start: 'up', reps: 10, sides: 'each', focus: ['torso', 'hip'], muscles: ['obliques:l', 'abductors:l', 'delts:l:0.5'], turn: 60,
  keys: {
    up: { x: 0, y: 0.35, z: -0.03, roll: -76, legs: pair(leg(0, -5, 0, 3, -8), leg(0, -1, 0, 3, -8)), arms: pair(HIPS, elbow(0, 0.5)), fit: { vary: ['y', 'z', 'roll'], goals: { low_l: 0, uarm_l: -85 } } },
    down: { x: 0, y: 0.2, z: 0, roll: -88, sp: [0, 26, 0], legs: pair(leg(0, -5, 0, 3, -8), leg(0, -1, 0, 3, -8)), arms: pair(HIPS, elbow(0, 0.5)), fit: { vary: ['y', 'z', 'roll', 'side'], goals: { low_l: 0, low_pelvis: 0.05, atz_foot_l: 0.757 } } },
  },
  seq: [
    { to: 'down', s: 1.2, label: 'Lower hips', cue: 'Just above the floor, do not rest', breath: 'ein' },
    { to: 'up', s: 1.2, label: 'Lift hips', cue: 'Push the floor away with the forearm', breath: 'aus' },
    HOLD(0.4, 'Top'),
  ],
};

/** Heels on the floor, legs long. */
const HEELS = (x, z = 0.08, p = 78) => lay(x, 0.08, z, { pitch: p, knee: [0.2, 1, 0.1] });
M.reverse_plank = {
  start: 'hold', holdS: 20, focus: ['torso', 'hip', 'upper'], muscles: ['glutes', 'hams', 'back', 'triceps:b:0.6'],
  keys: {
    sit: { x: 0, y: 0.1, tilt: -20, sp: [-4, 0, 0], legs: both(HEELS(0.81)), arms: both(palm(-0.34, 0.2, { elbow: [-1, 0, 0.3] })), look: 0, fit: { vary: ['x', 'y'], goals: { low_pelvis: 0, knee_r: 5 } } },
    hold: { x: 0.04, y: 0.34, tilt: -66, sp: [-4, 0, 0], legs: both(HEELS(0.81, 0.08, 52)), arms: both(palm(-0.34, 0.2, { elbow: [-1, 0, 0.3], scap: [0, -10] })), look: 40, fit: { vary: ['x', 'y', 'tilt'], goals: { hipflex_r: -2, knee_r: 3, elbow_r: 5 } } },
  },
  intro: { from: 'sit', seq: [{ to: 'hold', s: 2, label: 'Lift your hips' }] },
  seq: STILL('Hips high, body in one line'),
};

M.boat_hold = {
  start: 'hold', holdS: 20, focus: ['torso', 'thigh'], muscles: ['abs', 'hipflexors', 'quads:b:0.5'],
  keys: {
    sit: sit(10, { sp: [2, 0, 0], arms: both(arm(70, 4, 0, 14, 20, { flat: true })) }),
    hold: { x: 0, y: 0.12, tilt: -40, sp: [4, 0, 0], legs: both(leg(86, 2, 0, 8, -14)), arms: both(arm(88, 4, 0, 5, 20, { flat: true, world: true })), look: 6, fit: { vary: ['y'], goals: { low_pelvis: 0 } } },
  },
  intro: { from: 'sit', seq: [{ to: 'hold', s: 1.6, label: 'Lean back, lift your legs' }] },
  seq: STILL('Chest open, lower back long'),
};

/* ---------- Mobility and stretches ---------- */
/** Hands resting on the fronts of the thighs, `k` metres below the hips. */
const thighs = (k = 0.28, o = {}) => { const h = (s) => hold([0.085, -k, 0.0], { in: `thigh_${s}`, elbow: [-0.6, -0.2, 1], fingers: [0.1, -1, -0.1], palm: [-1, 0, 0], ...o }); return pair(h('r'), h('l')); };

M.hip_flexor_stretch = {
  start: 'stretch', holdS: 30, sides: 'each', focus: ['hip', 'thigh'], muscles: ['hipflexors:r', 'quads:r:0.5', 'glutes:r:0.5'],
  keys: {
    base: { x: -0.5, y: 0.5, tilt: 0, legs: pair(knee(-0.52, 0.09), foot(0, 0.1, { out: 3 })), arms: both(HIPS), look: 0, fit: { vary: ['y'], goals: {} } },
    stretch: { x: -0.34, y: 0.46, tilt: -4, sp: [2, 0, 0], legs: pair(knee(-0.52, 0.09), foot(0, 0.1, { out: 3 })), arms: both(HIPS), look: 0, fit: { vary: ['y'], goals: {} } },
  },
  intro: { from: 'base', seq: [{ to: 'stretch', s: 2.5, label: 'Push the hips forward', cue: 'Squeeze your glutes, no arched back' }] },
  seq: STILL('Pull at the front of the hip'),
};

M.hamstring_stretch = {
  start: 'stretch', holdS: 30, sides: 'each', focus: ['thigh'], muscles: ['hams:r', 'calves:r:0.5'],
  keys: {
    base: stand({ x: 0, legs: pair(foot(0.27, 0.09, { toes: 6 }), foot(0, 0.1, { out: 6 })), arms: both(HIPS), fit: { vary: ['x', 'y'], goals: { knee_l: 16, comx: 0.08 } } }),
    stretch: { x: -0.22, y: 0.74, tilt: 52, low: [-6, 0, 0], legs: pair(foot(0.27, 0.09, { toes: 28 }), foot(0, 0.1, { out: 6 })), arms: thighs(0.3), look: -28, fit: { vary: ['x', 'y'], goals: { knee_r: 5, comx: 0.07 } } },
  },
  intro: { from: 'base', seq: [{ to: 'stretch', s: 2, label: 'Hips back', cue: 'Lean forward with a straight back' }] },
  seq: STILL('Back long, do not round it'),
};

M.calf_stretch = {
  start: 'stretch', holdS: 30, sides: 'each', focus: ['shin'], muscles: ['calves:r'], gear: { wall: 0.5 }, turn: -38, free: true,
  keys: {
    base: { x: -0.2, y: 0.86, tilt: 4, legs: pair(foot(-0.46, 0.09, { out: 0 }), foot(0.08, 0.09, { out: 0 })), arms: both(palm(0.5, 0.2, { y: 1.26, wall: 1, elbow: [-0.2, -1, 0.4] })), look: 0, fit: { vary: ['x', 'y'], goals: { knee_r: 6, elbow_r: 10 } } },
    stretch: { x: -0.05, y: 0.8, tilt: 14, legs: pair(foot(-0.46, 0.09, { out: 0 }), foot(0.08, 0.09, { out: 0 })), arms: both(palm(0.5, 0.2, { y: 1.26, wall: 1, elbow: [-0.2, -1, 0.4] })), look: 0, fit: { vary: ['x', 'y'], goals: { knee_r: 3, shin_r: 31 } } },
  },
  intro: { from: 'base', seq: [{ to: 'stretch', s: 2, label: 'Hips forward', cue: 'Back heel stays on the floor' }] },
  seq: STILL('Back leg straight, heel down'),
};

M.quad_stretch = {
  start: 'hold', holdS: 30, sides: 'each', focus: ['thigh'], muscles: ['quads:r'],
  keys: {
    base: stand({ legs: pair(foot(0, 0.07, { out: 3 }), foot(0, 0.07, { out: 3 })) }),
    hold: stand({ z: -0.05, tilt: 0, legs: pair(leg(-8, 0, 0, 144, -52), foot(0, 0.07, { out: 3 })), arms: pair(hold([0.045, -0.03, 0.02], { in: 'foot_r', dirs: 'world', elbow: [-1, -0.5, 0.35], fingers: [0.1, -1, -0.5], palm: [0.4, 0.2, -1], fi: [0.8, 0.7, 0] }), arm(34, 46, 0, 14, 40)), fit: { vary: ['x', 'y', 'z'], goals: { knee_l: 5, comx: 0.05, comz: -0.06 } } }),
  },
  intro: { from: 'base', seq: [{ to: 'hold', s: 1.5, label: 'Heel to bum' }] },
  seq: STILL('Knee points down, hips forward'),
};

M.chest_opener = {
  start: 'open', holdS: 25, focus: ['torso', 'upper'], muscles: ['chest', 'delts:b:0.6'], close: true, turn: 24,
  keys: {
    base: stand(),
    open: stand({ sp: [-12, 0, 0], high: [-8, 0, 0], arms: both(hold([-0.235, 0.0, 0.03], { in: 'pelvis', elbow: [-1, 0, 0.35], fingers: [-0.35, -1, -0.3], palm: [0.3, 0, -1], scap: [-4, -18], fi: [0.5, 0.4, 0] })), look: 14 }),
  },
  intro: { from: 'base', seq: [{ to: 'open', s: 1.5, label: 'Clasp your hands behind your back' }] },
  seq: STILL('Breastbone up, shoulders down', 'calm'),
};

/** Shins on the floor, seat on the heels. */
const SHINS = knee(0, 0.13, { shin: -4 });
M.child_pose = {
  start: 'rest', holdS: 30, focus: ['torso'], muscles: ['back', 'lats:b:0.7'],
  keys: {
    kneel: { x: -0.3, y: 0.24, tilt: 6, legs: both(SHINS), arms: thighs(0.24), look: 0, fit: { vary: ['x', 'y'], goals: { knee_r: 146 } } },
    rest: { x: -0.3, y: 0.24, tilt: 84, sp: [34, 0, 0], legs: both(SHINS), arms: both(palm(0.52, 0.2, { elbow: [-0.2, -0.3, 1] })), head: [0, 0, 0], fit: { vary: ['x', 'y', 'nod'], goals: { knee_r: 145, low_head: 0.005 } } },
  },
  intro: { from: 'kneel', seq: [{ to: 'rest', s: 2.5, label: 'Fold forward' }] },
  seq: STILL('Forehead rests, breathe deep into the back'),
};

/** Arms out to the sides on the floor, palms up. */
const WIDE = arm(-3, 84, 0, 8, -70, { flat: true });
M.supine_twist = {
  start: 'twist', holdS: 30, sides: 'each', focus: ['torso'], muscles: ['obliques:l', 'glutes:l:0.7', 'back:l:0.6'], high: true,
  keys: {
    base: supine({ legs: both(foot(0.4, 0.07, { out: 0 })), arms: both(WIDE) }),
    twist: supine({ y: 0.14, spin: 72, sp: [0, 0, -72], legs: pair(leg(76, -4, 0, 84, -10), leg(78, -8, 0, 84, -10)), arms: both(WIDE), head: [4, 0, -40], fit: { vary: ['y', 'tilt'], goals: { low_chest: 0, low_thigh_r: 0 } } }),
  },
  intro: { from: 'base', seq: [{ to: 'twist', s: 2.5, label: 'Lower your knees to the side' }] },
  seq: STILL('Both shoulders stay on the floor'),
};

/** An ankle laid across the other thigh. */
const CROSSED = toe([0.105, -0.36, -0.05], { in: 'thigh_l', knee: [0.35, 0.1, 1], ank: 8 });
M.figure_four = {
  start: 'pull', holdS: 30, sides: 'each', focus: ['hip'], muscles: ['glutes:r'], turn: 24, shot: [60, 26, 1.04, 6],
  keys: {
    base: supine({ legs: pair(CROSSED, foot(0.42, 0.09, { out: 2 })) }),
    pull: supine({ legs: pair(CROSSED, leg(112, 2, 0, 96, 0)), head: [8, 0, 0], arms: pair(hold([-0.085, -0.26, 0.045], { in: 'thigh_l', elbow: [0, -0.3, 1], fingers: [-0.3, 0.1, -1], palm: [1, 0, 0] }), hold([-0.085, -0.3, 0.02], { in: 'thigh_l', elbow: [0, -0.3, 1], fingers: [-0.3, 0.1, -1], palm: [1, 0, 0] })) }),
  },
  intro: { from: 'base', seq: [{ to: 'pull', s: 2.5, label: 'Pull the lower leg in' }] },
  seq: STILL('Pull in the glutes, head stays down'),
};

M.butterfly_stretch = {
  start: 'hold', holdS: 30, focus: ['thigh'], muscles: ['adductors'], turn: 70,
  keys: { hold: { x: 0, y: 0.1, tilt: 4, sp: [4, 0, 0], legs: both(toe([0.36, 0.085, 0.035], { knee: [0.25, 0.32, 1], ank: -8, inv: 8 })), arms: both(hold([0.42, 0.11, 0.055], { elbow: [-0.3, -0.5, 0.9], fingers: [0.5, -0.4, -1], palm: [-0.4, -0.7, -0.3], fi: [0.7, 0.6, 0] })), look: 0, fit: { vary: ['y'], goals: { low_pelvis: 0 } } } },
  seq: STILL('Sit upright, do not bounce'),
};

/** The front shin across, the back leg long. */
const PIGEON = pair(toe([0.36, 0.06, -0.1], { knee: [1, 0.05, 1.1], kneeIn: 'world', ank: 5 }), knee(-0.4, 0.08));
M.pigeon_pose = {
  start: 'fold', holdS: 30, sides: 'each', focus: ['hip'], muscles: ['glutes:r', 'hipflexors:l:0.6'], turn: 20,
  keys: {
    up: { x: 0, y: 0.17, z: 0.02, tilt: 46, sp: [-40, 0, 0], legs: PIGEON, arms: both(palm(0.4, 0.22)), look: 0, fit: { vary: ['y', 'tilt'], goals: { elbow_r: 12 } } },
    fold: { x: 0, y: 0.17, z: 0.02, tilt: 44, sp: [56, 0, 0], legs: PIGEON, arms: both(palm(0.72, 0.2, { elbow: [-0.3, -0.2, 1] })), head: [6, 0, 0], fit: { vary: ['y', 'flex'], goals: { low_head: 0.07 } } },
  },
  intro: { from: 'up', seq: [{ to: 'fold', s: 2.5, label: 'Lower your upper body' }] },
  seq: STILL('Hips sink towards the floor'),
};

M.downward_dog = {
  start: 'dog', holdS: 30, focus: ['thigh', 'upper'], muscles: ['hams', 'calves', 'lats:b:0.7'],
  keys: {
    quad: quad({ x: -0.08, y: 0.45, tilt: 80, legs: both(foot(-0.62, 0.1, { heel: 74, out: 0 })), arms: both(palm(0.5, 0.18)), fit: { vary: ['x', 'y', 'tilt'], goals: { low_knee_r: 0, elbow_r: 7, hipflex_r: 78 } } }),
    dog: { x: -0.1, y: 0.84, tilt: 140, sp: [-6, 0, 0], legs: both(foot(-0.62, 0.1, { heel: 16, out: 0 })), arms: both(palm(0.5, 0.18, { elbow: [-0.3, 0, 1], scap: [4, 0] })), head: [2, 0, 0], fit: { vary: ['x', 'y', 'tilt'], goals: { knee_r: 6, elbow_r: 4, hipflex_r: 102 } } },
  },
  intro: { from: 'quad', seq: [{ to: 'dog', s: 2, label: 'Push your hips up' }] },
  seq: STILL('Heels towards the floor, back long'),
};

M.cobra = {
  start: 'down', reps: 6, focus: ['torso'], muscles: ['back', 'abs:b:0.4'],
  keys: {
    down: prone({ sp: [0, 0, 0], arms: both(palm(0.385, 0.25, { elbow: [-1, 0.4, 0.3] })), head: [-17, 0, 0] }),
    up: prone({ tilt: 82, sp: [-64, 0, 0], arms: both(palm(0.385, 0.25, { elbow: [-1, 0, 0.3], scap: [-6, -8] })), look: 10, fit: { vary: ['y', 'flex'], goals: { low_pelvis: 0, elbow_r: 58 } } }),
  },
  seq: [
    { to: 'up', s: 2, label: 'Lift chest', cue: 'Pelvis stays on the floor, shoulders down', breath: 'ein' },
    HOLD(3, 'Hold'),
    { to: 'down', s: 2, label: 'Lay down', breath: 'aus' },
    HOLD(0.5, 'Bottom'),
  ],
};

/** A long lunge with the hands inside the front foot. */
const RUNNER = (o = {}) => ({ x: -0.36, y: 0.42, tilt: 34, sp: [50, 0, 0], legs: pair(foot(0, 0.17, { out: 4 }), foot(-1.15, 0.09, { heel: 70, out: 0 })), arms: pair(palm(0.17, 0.02, { yaw: 0 }), palm(0.17, 0.2)), look: -30, fit: { vary: ['x', 'y', 'flex'], goals: { knee_l: 6, knee_r: 114, elbow_r: 10 } }, ...o });
M.worlds_greatest_stretch = {
  start: 'base', reps: 4, sides: 'alternate', focus: ['hip', 'torso'], muscles: ['hipflexors:l', 'glutes:r', 'obliques:b:0.6', 'chest:r:0.5'],
  keys: {
    base: plank({ x: -0.35, legs: both(foot(-1.15, 0.09, { heel: 70, out: 0 })), arms: both(palm(0.17, 0.2)) }),
    lunge: RUNNER(),
    elbow: RUNNER({ tilt: 46, sp: [60, 0, 0], arms: pair(hold([0.1, 0.03, -0.02], { elbow: [-0.6, -0.9, 0.2], fingers: [1, 0, 0.35], palm: [0, -1, 0], flat: true }), palm(0.17, 0.2, { elbow: [-1, -0.6, 0.4] })), look: -50, fit: { vary: ['x', 'y', 'flex'], goals: { knee_l: 6, knee_r: 116, aty_uarm_l: 0.4 } } }),
    open: RUNNER({ sp: [20, 0, 62], arms: pair(arm(0, 172, 0, 5, 0, { world: true, flat: true }), palm(0.17, 0.2)), look: [0.2, 0.9, 0.8] }),
  },
  seq: [
    { to: 'elbow', s: 1.5, label: 'Elbow to foot', cue: 'Back leg long', breath: 'aus', via: { lunge: 0.5 } },
    HOLD(1, 'Hold'),
    { to: 'lunge', s: 1, label: 'Hand back' },
    { to: 'open', s: 1.6, label: 'Turn arm to ceiling', cue: 'Eyes follow the hand', breath: 'ein' },
    HOLD(1.5, 'Open'),
    { to: 'base', s: 1.2, label: 'Back', via: { lunge: 0.45 } },
    HOLD(0.4, 'Lunge'),
  ],
};

M.leg_swings = {
  start: 'front', reps: 12, sides: 'each', focus: ['thigh', 'hip'], muscles: ['hipflexors:r', 'glutes:r', 'hams:r:0.6'],
  keys: {
    front: stand({ z: -0.04, tilt: -5, legs: pair(leg(66, 2, 2, 10, 4), foot(0, 0.06, { out: 3 })), arms: pair(arm(-26, 16, 6, 18, 16), arm(38, 22, 6, 18, 20)), fit: { vary: ['x', 'y', 'z'], goals: { knee_l: 9, comx: 0.05, comz: -0.055 } } }),
    back: stand({ z: -0.04, tilt: 12, low: [-8, 0, 0], legs: pair(leg(-26, 2, 2, 26, -24), foot(0, 0.06, { out: 3 })), arms: pair(arm(36, 14, 6, 18, 16), arm(-22, 22, 6, 18, 20)), fit: { vary: ['x', 'y', 'z'], goals: { knee_l: 9, comx: 0.05, comz: -0.055 } } }),
  },
  seq: [{ to: 'back', s: 0.55, label: 'Backwards', cue: 'Swing loosely, upper body still' }, { to: 'front', s: 0.55, label: 'Forwards' }],
};

M.arm_circles = {
  start: 'down', reps: 10, focus: ['upper'], muscles: ['delts', 'upperback:b:0.5'], turn: 24, close: true,
  keys: {
    down: stand({ arms: both(arm(4, 6, 0, 6, 10, { flat: true })) }),
    fwd: stand({ arms: both(arm(92, 8, 0, 6, 10, { flat: true })) }),
    up: stand({ sp: [-3, 0, 0], arms: both(arm(172, 8, 0, 6, 0, { flat: true, scap: [4, 0] })) }),
    back: stand({ sp: [-3, 0, 0], arms: both(arm(-16, 96, 0, 6, -20, { flat: true, scap: [0, -14] })) }),
  },
  seq: [
    { to: 'fwd', s: 0.4, label: 'Big circles', cue: 'Arms long, shoulders relaxed' },
    { to: 'up', s: 0.4, label: 'Big circles' },
    { to: 'back', s: 0.4, label: 'Big circles' },
    { to: 'down', s: 0.4, label: 'Big circles' },
  ],
};

/** Both hands on the front thigh, just above the knee. */
const ON_KNEE = pair(hold([0.085, -0.33, 0.03], { in: 'thigh_r', elbow: [-0.3, -0.6, 1], fingers: [0.1, -0.6, -0.8], palm: [-1, 0, 0], fi: [0.3, 0.25, 0] }), hold([0.09, -0.24, 0.0], { in: 'thigh_r', elbow: [-0.3, -0.6, 1], fingers: [0.1, -0.5, -0.85], palm: [-1, 0, 0], fi: [0.3, 0.25, 0] }));

M.ankle_rocks = {
  start: 'back', reps: 10, sides: 'each', focus: ['shin'], muscles: ['calves:r', 'shins:r:0.6'], gear: { wall: 0.32 }, turn: -20, free: true,
  keys: {
    back: { x: -0.4, y: 0.48, tilt: 6, legs: pair(foot(0, 0.09, { out: 0 }), knee(-0.42, 0.1, { tuck: true })), arms: ON_KNEE, look: -14, fit: { vary: ['x', 'y'], goals: { shin_r: 2 } } },
    fwd: { x: -0.18, y: 0.4, tilt: 14, legs: pair(foot(0, 0.09, { out: 0 }), knee(-0.42, 0.1, { tuck: true })), arms: ON_KNEE, look: -14, fit: { vary: ['x', 'y'], goals: { shin_r: 35 } } },
  },
  seq: [
    { to: 'fwd', s: 1.2, label: 'Knee towards wall', cue: 'Heel stays on the floor', breath: 'aus' },
    HOLD(0.8, 'Front'),
    { to: 'back', s: 1.2, label: 'Back', breath: 'ein' },
  ],
};

M.neck_stretch = {
  start: 'tilt', holdS: 20, sides: 'each', focus: [], muscles: ['neck:l'], turn: 90, close: true,
  keys: {
    base: stand(),
    tilt: stand({ look: null, head: [0, 32, 0], arms: pair(hold([0.0, 0.125, -0.055], { in: 'head', elbow: [0.1, 0.5, 1], fingers: [0.05, -0.55, -1], palm: [0, -1, 0.35], fi: [0.25, 0.2, 0.2], scap: [6, 0] }), arm(2, 10, 10, 10, 30, { scap: [-6, 0] })) }),
  },
  intro: { from: 'base', seq: [{ to: 'tilt', s: 2, label: 'Ear to shoulder' }] },
  seq: STILL('Opposite shoulder stays down, pull gently'),
};

M.side_bend_stretch = {
  start: 'base', reps: 4, sides: 'alternate', focus: ['torso'], muscles: ['obliques:r', 'lats:r'], turn: 90,
  keys: {
    base: stand({ legs: both(foot(0, 0.14, { out: 8 })) }),
    bend: stand({ legs: both(foot(0, 0.14, { out: 8 })), z: 0.05, sp: [0, -38, 0], arms: pair(arm(170, 2, 0, 14, 20, { flat: true, scap: [10, 0] }), HIPS), look: null, head: [0, -6, 0], fit: { vary: ['x', 'y', 'z'], goals: { knee_r: 5, comx: 0.045, comz: 0 } } }),
  },
  seq: [
    { to: 'bend', s: 1.6, label: 'Extend sideways', cue: 'Lengthen, do not tip forward', breath: 'aus' },
    HOLD(2, 'Hold'),
    { to: 'base', s: 1.4, label: 'Straighten up', breath: 'ein' },
    HOLD(0.3, 'Centre'),
  ],
};

/** Hands on the floor in front of the feet, hips high. */
const FOLDED = (x, o = {}) => ({ x: -0.04, y: 0.86, tilt: 112, sp: [62, 0, 0], legs: both(foot(0, 0.1, { out: 3 })), arms: both(palm(x, 0.17)), head: [6, 0, 0], fit: { vary: ['x', 'y'], goals: { knee_r: 20, elbow_r: 8 } }, ...o });
/** On the way there: each hand where it stands, the shoulders between them. */
const WALKING = (r, l, heel, o = {}) => ({ x: (r + l) / 2 - 0.28, y: 0.8, tilt: 110 - heel * 0.4, legs: both(foot(0, 0.09, { out: 0, heel })), arms: pair(palm(r, 0.19), palm(l, 0.19)), head: [4, 0, 0], fit: { vary: ['x', 'y', 'tilt'], goals: { knee_r: 10, atx_uarm_r: (r + l) / 2 - 0.04, aty_uarm_r: 0.47 } }, ...o });
M.inchworm = {
  start: 'stand', reps: 5, focus: ['thigh', 'torso'], muscles: ['hams', 'abs', 'delts:b:0.6'],
  keys: {
    stand: stand({ legs: both(foot(0, 0.1, { out: 3 })) }),
    fold: FOLDED(0.34),
    walk1: WALKING(0.6, 0.34, 24, { sp: [54, 0, 0] }),
    walk2: WALKING(0.6, 0.86, 36, { sp: [34, 0, 0] }),
    walk3: WALKING(1.12, 0.86, 50, { sp: [16, 0, 0] }),
    walk4: WALKING(1.12, 1.3, 64, { sp: [6, 0, 0] }),
    plank: plank({ x: 0.8, legs: both(foot(0, 0.075, { heel: 74, out: 0 })), arms: both(palm(1.3, 0.2)) }),
  },
  seq: [
    { to: 'fold', s: 1.5, label: 'Roll down forwards', breath: 'aus' },
    { to: 'plank', s: 2, label: 'Walk hands forward', cue: 'Keep legs as straight as possible', via: { walk1: 0.2, walk2: 0.4, walk3: 0.6, walk4: 0.8 } },
    HOLD(0.5, 'Plank'),
    { to: 'fold', s: 2, label: 'Walk hands back', via: { walk4: 0.2, walk3: 0.4, walk2: 0.6, walk1: 0.8 } },
    { to: 'stand', s: 1.5, label: 'Roll up', breath: 'ein' },
    HOLD(0.3, 'Standing'),
  ],
};

/** Deep down between the knees, heels on the floor. */
const DEEP = (o = {}) => sink(132, 30, { x: -0.2, y: 0.34, low: [6, 0, 0], sp: [14, 0, 0], legs: both(foot(0, 0.19, { out: 26 })), arms: clasp(0.24), look: 0, fit: { vary: ['x', 'y'], goals: { knee_r: 134, comx: 0.03 } }, ...o });
M.deep_squat_hold = {
  start: 'deep', holdS: 30, focus: ['hip', 'thigh'], muscles: ['adductors', 'glutes:b:0.7', 'calves:b:0.5'], turn: 30,
  keys: { base: stand({ legs: both(foot(0, 0.19, { out: 26 })), arms: clasp() }), deep: DEEP() },
  intro: { from: 'base', seq: [{ to: 'deep', s: 2, label: 'Sink into a deep squat' }] },
  seq: STILL('Heels on the floor, chest open'),
};

M.forward_fold = {
  start: 'fold', holdS: 30, focus: ['thigh', 'torso'], muscles: ['hams', 'back', 'calves:b:0.5'],
  keys: { base: stand(), fold: { x: -0.04, y: 0.86, tilt: 104, sp: [54, 0, 0], legs: both(foot(0, 0.1)), arms: both(arm(6, 4, 0, 12, 30, { world: true })), head: [8, 0, 0], fit: { vary: ['x', 'y'], goals: { knee_r: 14, comx: 0.045 } } } },
  intro: { from: 'base', seq: [{ to: 'fold', s: 2.5, label: 'Roll down vertebra by vertebra' }] },
  seq: STILL('Let the head hang, knees soft', 'calm'),
};

M.seated_forward_fold = {
  start: 'fold', holdS: 30, focus: ['thigh', 'torso'], muscles: ['hams', 'back', 'calves:b:0.5'],
  keys: {
    up: { x: 0, y: 0.1, tilt: -2, legs: both(HEELS(0.82, 0.07, 84)), arms: thighs(0.2), look: 0, fit: { vary: ['x', 'y'], goals: { low_pelvis: 0, knee_r: 6 } } },
    fold: { x: 0, y: 0.1, tilt: 34, sp: [50, 0, 0], legs: both(HEELS(0.82, 0.07, 84)), arms: pair(hold([0.055, -0.3, 0.01], { in: 'calf_r', elbow: [-0.2, -0.4, 1], fingers: [0.2, -1, 0], palm: [-1, 0, 0] }), hold([0.055, -0.3, 0.01], { in: 'calf_l', elbow: [-0.2, -0.4, 1], fingers: [0.2, -1, 0], palm: [-1, 0, 0] })), head: [2, 0, 0], fit: { vary: ['x', 'y'], goals: { low_pelvis: 0, knee_r: 6 } } },
  },
  intro: { from: 'up', seq: [{ to: 'fold', s: 2.5, label: 'Fold forward from the hips' }] },
  seq: STILL('Back long, reach towards the feet', 'calm'),
};

M.knee_hug = {
  start: 'hug', holdS: 25, sides: 'each', focus: ['hip'], muscles: ['glutes:r', 'back:b:0.5'],
  keys: {
    base: supine({ legs: both(leg(1, 3, 3, 3, -28)) }),
    hug: supine({ sp: [12, 0, 0], legs: pair(leg(122, 3, 2, 128, -8), leg(1, 3, 3, 3, -28)), arms: pair(hold([0.07, -0.08, 0.025], { in: 'calf_r', elbow: [-0.3, -0.4, 1], fingers: [0.35, 0, -1], palm: [-1, 0, 0], fi: [0.5, 0.4, 0] }), hold([0.085, -0.12, 0.02], { in: 'calf_r', elbow: [-0.3, -0.4, 1], fingers: [0.35, 0, -1], palm: [-1, 0, 0], fi: [0.5, 0.4, 0] })) }),
  },
  intro: { from: 'base', seq: [{ to: 'hug', s: 2, label: 'Pull one knee to the chest' }] },
  seq: STILL('Other leg long, lower back relaxed', 'calm'),
};

M.lying_hamstring_stretch = {
  start: 'stretch', holdS: 30, sides: 'each', focus: ['thigh'], muscles: ['hams:r', 'calves:r:0.5'],
  keys: {
    base: supine(),
    stretch: curl(18, { legs: pair(leg(86, 2, 0, 8, 4), foot(0.42, 0.11, { out: 4 })), arms: pair(hold([-0.03, -0.24, 0.085], { in: 'thigh_r', elbow: [0, -0.4, 1], fingers: [-1, 0.15, -0.3], palm: [-0.2, 0, -1], fi: [0.6, 0.5, 0] }), hold([-0.03, -0.24, 0.085], { in: 'thigh_r', elbow: [0, -0.4, 1], fingers: [-1, 0.15, -0.3], palm: [-0.2, 0, -1], fi: [0.6, 0.5, 0] })) }),
  },
  intro: { from: 'base', seq: [{ to: 'stretch', s: 2.5, label: 'Raise one leg, hold it behind the thigh' }] },
  seq: STILL('Leg as straight as it goes, hips stay down', 'calm'),
};

/** Hands on the toes. */
const TOES = (e) => { const h = (s) => hold([0.15, -0.035, -0.012], { in: `foot_${s}`, elbow: e, fingers: [0.35, -1, 0], palm: [-1, -0.2, 0], fi: [0.4, 0.35, 0] }); return pair(h('r'), h('l')); };
M.squat_to_stand = {
  start: 'stand', reps: 6, focus: ['thigh', 'hip'], muscles: ['hams', 'adductors', 'glutes'], turn: 14,
  keys: {
    stand: stand({ legs: both(foot(0, 0.17, { out: 18 })) }),
    fold: { x: -0.08, y: 0.84, tilt: 104, sp: [50, 0, 0], legs: both(foot(0, 0.17, { out: 18 })), arms: TOES([-0.3, -0.2, 0.6]), head: [8, 0, 0], fit: { vary: ['x', 'y'], goals: { knee_r: 24, comx: 0.05 } } },
    squat: DEEP({ tilt: 36, sp: [38, 0, 0], legs: both(foot(0, 0.17, { out: 18 })), arms: TOES([-0.3, -0.2, 0.6]), fit: { vary: ['x', 'y'], goals: { knee_r: 130, comx: 0.05 } } }),
  },
  seq: [
    { to: 'fold', s: 1.5, label: 'Fold down, hold your toes', breath: 'aus' },
    { to: 'squat', s: 1.5, label: 'Sink into a deep squat', cue: 'Chest up, elbows inside the knees', breath: 'ein' },
    HOLD(1, 'Deep squat'),
    { to: 'fold', s: 1.5, label: 'Hips up, legs long', breath: 'aus' },
    { to: 'stand', s: 1.5, label: 'Roll up', breath: 'ein' },
    HOLD(0.3, 'Standing'),
  ],
};

/* ---------- Pace: running, jumping, whole body ---------- */
/** Both feet under her, springy, arms like a runner's. */
const JOG = (o = {}) => stand({ tilt: 5, legs: both(foot(0, 0.075, { heel: 16, out: 2 })), arms: both(run(4)), fit: { vary: ['x', 'y'], goals: { knee_r: 18, comx: 0.09 } }, ...o });
/** On the left foot, the right knee up; the arms work against the legs. */
const KNEE = (up, bend, o = {}) => stand({ z: -0.025, tilt: 5, legs: pair(leg(up, 2, 2, bend, 4), foot(0, 0.055, { heel: 30, out: 2 })), arms: pair(run(-34), run(40)), fit: { vary: ['x', 'y', 'z'], goals: { knee_l: 6, comx: 0.1, comz: -0.045 } }, ...o });

M.running_drills = {
  start: 'base', holdS: 20, sides: 'alternate', focus: ['thigh', 'shin'], muscles: ['hipflexors:r', 'calves:l', 'quads:l:0.5'],
  keys: { base: JOG(), knee: KNEE(84, 104) },
  seq: [{ to: 'knee', s: 0.3, label: 'Knees up', cue: 'Upright, fast cadence' }, { to: 'base', s: 0.3, label: 'Switch' }],
};
M.fifa11 = {
  start: 'base', holdS: 30, sides: 'alternate', focus: ['thigh', 'hip'], muscles: ['hipflexors:r', 'glutes:l', 'quads:l:0.6'], turn: 26,
  keys: { base: JOG(), knee: KNEE(70, 88) },
  seq: [{ to: 'knee', s: 0.32, label: 'Jog with high knees', cue: 'Knees point forward, not inwards' }, { to: 'base', s: 0.32, label: 'Switch' }],
};
M.high_knees = {
  start: 'base', holdS: 20, sides: 'alternate', focus: ['thigh'], muscles: ['hipflexors:r', 'quads:l', 'calves:l'],
  keys: { base: JOG({ tilt: 2 }), knee: KNEE(98, 112, { tilt: 1 }) },
  seq: [{ to: 'knee', s: 0.3, label: 'Knees up', cue: 'Knees to hip height, quick steps' }, { to: 'base', s: 0.3, label: 'Switch' }],
};
M.butt_kicks = {
  start: 'base', holdS: 20, sides: 'alternate', focus: ['thigh'], muscles: ['hams:r', 'calves:l'],
  keys: { base: JOG(), kick: KNEE(6, 128, { legs: pair(leg(6, 2, 2, 128, -34), foot(0, 0.055, { heel: 30, out: 2 })) }) },
  seq: [{ to: 'kick', s: 0.31, label: 'Heel to bum', cue: 'Upper body upright, fast cadence' }, { to: 'base', s: 0.31, label: 'Switch' }],
};

M.burpee = {
  start: 'stand', reps: 8, focus: ['thigh', 'torso'], muscles: ['quads', 'chest:b:0.7', 'abs', 'calves:b:0.5'],
  keys: {
    stand: stand({ legs: both(foot(0, 0.12, { out: 6 })), arms: both(arm(6, 9, 12, 20, 20)) }),
    squat: { x: -0.1, y: 0.42, tilt: 48, sp: [44, 0, 0], legs: both(foot(0, 0.12, { out: 6, heel: 30 })), arms: both(palm(0.36, 0.2)), look: -40, fit: { vary: ['x', 'y', 'flex'], goals: { knee_r: 112, elbow_r: 8, comx: 0.18 } } },
    plank: plank({ x: -0.14, legs: both(foot(-0.94, 0.09, { heel: 74, out: 0 })), arms: both(palm(0.36, 0.2)) }),
    air: { x: 0.05, y: 1.14, sp: [-6, 0, 0], legs: both(leg(3, 5, 4, 10, -38, { toe: 14 })), arms: both(arm(168, 8, 0, 10, 10, { flat: true, scap: [6, 0] })), look: 12 },
    land: sink(52, 24, { legs: both(foot(0, 0.12, { out: 6 })), arms: both(arm(30, 14, 10, 40, 20)), look: 0 }),
  },
  seq: [
    { to: 'squat', s: 0.6, label: 'Squat, hands on the floor', breath: 'ein' },
    { to: 'plank', s: 0.45, label: 'Jump feet back', lift: 0.12 },
    HOLD(0.3, 'Plank', { cue: 'Body stays straight' }),
    { to: 'squat', s: 0.45, label: 'Jump feet in', lift: 0.14 },
    { to: 'air', s: 0.45, label: 'Extension jump', breath: 'aus', air: true },
    { to: 'land', s: 0.35, label: 'Land', cue: 'Land softly', air: true },
    HOLD(0.3, 'Standing', { to: 'stand' }),
  ],
};

M.mountain_climber = {
  start: 'plank', holdS: 30, sides: 'alternate', focus: ['torso', 'thigh'], muscles: ['abs', 'hipflexors:r', 'delts:b:0.5'],
  keys: { plank: plank({ sp: [4, 0, 0] }), drive: plank({ sp: [12, 0, 0], legs: pair(leg(104, 3, 0, 112, -8), foot(-0.8, 0.075, { heel: 74, out: 0 })), fit: { vary: ['x', 'y', 'tilt'], goals: { knee_l: 7, elbow_r: 7, hipflex_l: 14 } } }) },
  seq: [{ to: 'drive', s: 0.31, label: 'Knee to chest', cue: 'Hips stay low and steady' }, { to: 'plank', s: 0.31, label: 'Switch' }],
};

M.skater_jump = {
  start: 'air', holdS: 30, sides: 'alternate', focus: ['thigh', 'hip'], muscles: ['glutes:r', 'quads:r', 'abductors:r:0.7'], turn: 90, off: 0.86,
  keys: {
    air: { x: 0, y: 0.95, tilt: 14, legs: both(leg(18, 9, 2, 34, -24)), arms: both(arm(18, 22, 8, 40, 20)), look: 0 },
    land: { x: -0.14, y: 0.66, z: 0.5, tilt: 42, roll: 4, low: [-6, 0, 0], legs: pair(foot(0, 0.58, { out: 4 }), leg(-4, -24, 0, 62, -30)), arms: pair(arm(-38, 20, 0, 26, 20), arm(52, -12, 20, 38, 30)), look: 0, fit: { vary: ['x', 'y', 'z'], goals: { knee_r: 72, comx: 0.05, comz: 0.54 } } },
  },
  seq: [
    { to: 'land', s: 0.32, label: 'Jump sideways', cue: 'Land softly on one leg', air: true },
    HOLD(0.2, 'Land'),
    { to: 'air', s: 0.3, label: 'Take off', air: true },
  ],
};

M.bear_crawl = {
  start: 'base', holdS: 30, sides: 'alternate', focus: ['torso', 'thigh'], muscles: ['abs', 'delts', 'quads'],
  keys: {
    base: bear(0.05),
    step: bear(0.05, { z: 0, arms: pair(hold([0.6, 0.13, 0.17], { elbow: [-0.6, -0.3, 0.6], fingers: [1, 0.25, 0], palm: [0.2, -1, 0], flat: true }), palm(HANDS, 0.17)), legs: pair(foot(-0.55, 0.1, { heel: 74, out: 0 }), toe([-0.3, 0.2, 0.1], { knee: [1, -0.6, 0.1], ank: -24 })), fit: { vary: ['x', 'y', 'tilt'], goals: { low_knee_r: 0.05, elbow_l: 7, hipflex_r: 88 } } }),
  },
  seq: [{ to: 'step', s: 0.35, label: 'Hand and opposite foot forward', cue: 'Knees just above the floor' }, { to: 'base', s: 0.35, label: 'Set down' }],
};

M.star_jump = {
  start: 'closed', reps: 12, focus: ['thigh', 'shin'], muscles: ['quads', 'calves', 'delts', 'abductors:b:0.6'], turn: 90,
  keys: {
    closed: stand({ legs: both(foot(0, 0.07, { out: 6 })), arms: both(arm(4, 9, 8, 14, 20)), fit: { vary: ['x', 'y'], goals: { knee_r: 20, comx: 0.05 } } }),
    crouch: sink(82, 38, { legs: both(foot(0, 0.07, { out: 6 })), arms: both(arm(24, 6, 24, 50, 40)), look: 0 }),
    star: { x: 0.02, y: 1.16, sp: [-6, 0, 0], legs: both(leg(2, 34, 10, 3, -30)), arms: both(arm(0, 128, 0, 4, 0, { fi: [0, 0, 1], scap: [4, 0] })), look: 8 },
  },
  seq: [
    { to: 'crouch', s: 0.45, label: 'Crouch', breath: 'ein' },
    { to: 'star', s: 0.32, label: 'Jump into a star', cue: 'Arms and legs wide in the air', breath: 'aus', air: true },
    { to: 'closed', s: 0.34, label: 'Land', cue: 'Land softly with the feet together', air: true },
    HOLD(0.25, 'Standing'),
  ],
};

M.tuck_jump = {
  start: 'up', reps: 8, focus: ['thigh', 'hip'], muscles: ['quads', 'hipflexors', 'calves:b:0.6'],
  keys: {
    up: stand({ tilt: 5, legs: both(foot(0, 0.11, { out: 6 })), arms: both(arm(14, 10, 12, 46, 20)), fit: { vary: ['x', 'y'], goals: { knee_r: 26, comx: 0.05 } } }),
    dip: sink(78, 36, { legs: both(foot(0, 0.11, { out: 6 })), arms: both(arm(-40, 12, 6, 16, 20)), look: 2 }),
    tuck: { x: 0.04, y: 1.2, tilt: 12, sp: [12, 0, 0], legs: both(leg(108, 5, 3, 116, -18)), arms: both(arm(62, 10, 10, 50, 40)), look: 0 },
    land: sink(58, 28, { legs: both(foot(0, 0.11, { out: 6 })), arms: both(arm(24, 12, 10, 44, 20)), look: 0 }),
  },
  seq: [
    { to: 'dip', s: 0.6, label: 'Dip', breath: 'ein' },
    { to: 'tuck', s: 0.35, label: 'Jump, knees up', cue: 'Knees to the chest, stay upright', breath: 'aus', air: true },
    { to: 'land', s: 0.4, label: 'Land', cue: 'Land softly and quietly', air: true },
    HOLD(0.6, 'Standing', { to: 'up' }),
  ],
};

/** Hands beside the hips, the rope in the fists. */
const ROPE = arm(-8, 22, 0, 62, 70, { fist: true });
M.jump_rope = {
  start: 'ground', holdS: 30, focus: ['shin'], muscles: ['calves', 'forearms:b:0.6', 'delts:b:0.4'], turn: 24, off: 0.945, gear: { rope: [0.5, 2.05] },
  keys: {
    ground: stand({ legs: both(foot(0, 0.06, { heel: 14, out: 4 })), arms: both(ROPE), fit: { vary: ['x', 'y'], goals: { knee_r: 18, comx: 0.09 } } }),
    air: { x: 0.08, y: 1.0, legs: both(leg(5, 3, 4, 10, -30, { toe: 10 })), arms: both(arm(-8, 24, 0, 58, 62, { fist: true })), look: 0 },
  },
  seq: [
    { to: 'air', s: 0.22, label: 'Hop', cue: 'Small hops, wrists turn the rope', air: true },
    { to: 'ground', s: 0.22, label: 'Land', air: true },
  ],
};

M.split_jump = {
  start: 'air', reps: 8, sides: 'alternate', focus: ['thigh', 'hip'], muscles: ['quads:r', 'glutes:r', 'calves:b:0.6'], off: 0.88,
  keys: {
    air: { x: -0.32, y: 1.06, tilt: 3, legs: both(leg(4, 3, 3, 24, -36, { toe: 12 })), arms: both(arm(14, 12, 10, 70, 10, { fist: true })), look: 0 },
    down: { ...lunge(), x: -0.36, arms: pair(run(-30), run(44)), legs: pair(foot(0, 0.09, { out: 3 }), foot(-0.76, 0.09, { heel: 62, out: 0 })), fit: { vary: ['x', 'y'], goals: { knee_r: 88, low_knee_l: 0.07 } } },
  },
  seq: [
    { to: 'down', s: 0.4, label: 'Land in a lunge', cue: 'Land softly, front knee over the foot', breath: 'ein', air: true },
    HOLD(0.25, 'Bottom'),
    { to: 'air', s: 0.38, label: 'Jump and switch legs', breath: 'aus', air: true },
  ],
};

const BOX_H = 0.42;
M.box_jump = {
  start: 'up', reps: 8, focus: ['thigh', 'hip'], muscles: ['quads', 'glutes', 'calves:b:0.6'], gear: { box: [0.24, 0.86, BOX_H, 0.34] }, off: 0.96,
  keys: {
    up: stand({ x: -0.3, legs: both(foot(-0.3, 0.13, { out: 6 })), fit: { vary: ['x', 'y'], goals: { knee_r: 6, comx: -0.255 } } }),
    dip: sink(80, 42, { x: -0.5, legs: both(foot(-0.3, 0.13, { out: 6 })), arms: both(arm(-46, 12, 6, 14, 20)), look: 4, fit: { vary: ['x', 'y'], goals: { knee_r: 80, comx: -0.23 } } }),
    air: { x: 0.12, y: 1.3, tilt: 20, sp: [4, 0, 0], legs: both(leg(84, 7, 4, 92, -4)), arms: both(arm(82, 12, 6, 30, 20)), look: -8 },
    land: sink(84, 44, { x: 0.32, y: 1.0, legs: both(foot(0.47, 0.13, { y: BOX_H, out: 6 })), arms: both(arm(56, 12, 6, 34, 20)), look: 0, fit: { vary: ['x', 'y'], goals: { knee_r: 76, comx: 0.48 } } }),
    top: stand({ x: 0.53, y: 1.3, legs: both(foot(0.47, 0.13, { y: BOX_H, out: 6 })), fit: { vary: ['x', 'y'], goals: { knee_r: 6, comx: 0.515 } } }),
    back: { x: -0.06, y: 0.9, tilt: 20, legs: pair(foot(-0.3, 0.13, { out: 6, heel: 10 }), foot(0.47, 0.13, { y: BOX_H, out: 6 })), arms: pair(run(20), run(-16)), look: -10, fit: { vary: ['x', 'y'], goals: { knee_r: 16, comx: -0.08 } } },
  },
  seq: [
    { to: 'dip', s: 0.6, label: 'Swing back', breath: 'ein' },
    { to: 'air', s: 0.32, label: 'Jump', cue: 'Arms swing, knees come up', breath: 'aus', air: true },
    { to: 'land', s: 0.3, label: 'Land on the box', cue: 'Land softly on the whole foot', air: true },
    { to: 'top', s: 0.6, label: 'Stand tall' },
    HOLD(0.3, 'Top'),
    { to: 'back', s: 0.7, label: 'Step down' },
    { to: 'up', s: 0.6, label: 'Standing' },
    HOLD(0.3, 'Standing'),
  ],
};

export const MOTIONS = M;

/** Sequence of an exercise (or null if none is stored). */
export function motionFor(id) { return MOTIONS[id] || null; }

/* Phase texts: English above, other languages from the exercises area of the catalogs
   (exercises.<id>.phases.<i> and .intro.<i> with label / cue, numbered in the order of `seq`). A phase text
   missing there shows the English one. Breath values ('ein', 'aus', 'steady', 'calm') are
   translated where they are shown (motion.breath.*). */
for (const [id, m] of Object.entries(MOTIONS)) {
  for (const [part, seq] of [['phases', m.seq], ['intro', m.intro && m.intro.seq]]) (seq || []).forEach((p, i) => {
    for (const prop of ['label', 'cue']) {
      if (p[prop] == null) continue;
      const source = p[prop];
      const key = `exercises.${id}.${part}.${i}.${prop}`;
      Object.defineProperty(p, prop, { get: () => (hasOwnText(key) ? tr(key) : source), enumerable: true, configurable: true });
    }
  });
}

