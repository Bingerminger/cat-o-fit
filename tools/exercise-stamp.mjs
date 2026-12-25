/* The checksum of a movement: what its still picture is made from. Labels, hints and breathing do not show in it. */
import { createHash } from 'node:crypto';

const SILENT = new Set(['cue', 'label', 'breath', 'focus', 'reps', 'holdS', 'sideLabels']);
export const stampOf = (m) => createHash('sha256').update(JSON.stringify(m, (k, v) => (SILENT.has(k) ? undefined : typeof v === 'function' ? String(v) : v))).digest('hex').slice(0, 12);
