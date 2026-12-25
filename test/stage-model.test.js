/* The trainers' models: a skeleton and a skin that belongs to it – at rest, in every posture of the library, and a face. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { parseModel, poseBody, skinOf, turnSkin, skinnedVertex, V, Q, FACE, VERTEX_BYTES } from '../js/skeleton.js';
import { createMovement } from '../js/movement.js';
import { MOTIONS } from '../js/exercise-motions.js';
import { TRAINERS } from '../js/trainers.js';

const load = (base) => { const dir = new URL(`../${base.replace('./', '')}`, import.meta.url); const doc = JSON.parse(readFileSync(new URL('trainer.json', dir), 'utf8')); const bin = readFileSync(new URL('trainer.bin', dir)); return { dir, doc, size: bin.byteLength, model: parseModel(doc, bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.byteLength)) }; };
const BODIES = Object.fromEntries(['blond', 'male'].map((who) => [who, load(TRAINERS[who].base)]));
const skinMesh = (model) => model.meshes.find((m) => m.kind === 'skin');

test('The files: weights that add up, indices that stay inside, every texture there, small enough to load quickly', () => {
  for (const [who, { model, dir, size }] of Object.entries(BODIES)) {
    let total = 0; assert.ok(size < 900_000, `${who}: ${size} bytes`);
    for (const m of model.meshes) {
      total += m.vertices; assert.ok(m.vertices > 0 && m.vertices <= 65535, `${who} ${m.name}: ${m.vertices} vertices`); const dv = new DataView(m.data.buffer, m.data.byteOffset, m.data.byteLength);
      for (let i = 0; i < m.vertices; i++) { let w = 0; for (let k = 0; k < 4; k++) { w += dv.getUint8(i * VERTEX_BYTES + 24 + k); if (dv.getUint8(i * VERTEX_BYTES + 20 + k) >= model.rig.names.length) assert.fail(`${who} ${m.name}: a joint that does not exist`); } if (w !== 255) assert.fail(`${who} ${m.name}: the weights of vertex ${i} add up to ${w}`); }
      for (const k of m.indices) if (k >= m.vertices) assert.fail(`${who} ${m.name}: an index outside the mesh`); if (m.texture) assert.ok(existsSync(new URL(m.texture, dir)), `${who}: ${m.texture}`);
    }
    assert.ok(total < 30000, `${who}: ${total} vertices`); for (const kind of ['skin', 'hair', 'shoe']) assert.ok(model.meshes.some((m) => m.kind === kind), `${who}: no ${kind}`);
    assert.ok(existsSync(new URL('CREDITS.md', dir)), `${who}: where the parts come from`);
  }
});

test('Standing: soles on the floor, head on top, his measures are his own', () => {
  const tall = {};
  for (const [who, { model }] of Object.entries(BODIES)) {
    const { rig } = model; const dq = skinOf(rig, poseBody(rig, createMovement(rig, MOTIONS.squat).at(0).S)); let lo = Infinity; let hi = -Infinity;
    for (const mesh of model.meshes.filter((m) => m.kind === 'skin' || m.kind === 'shoe')) for (let i = 0; i < mesh.vertices; i += 5) { const [, y] = skinnedVertex(model, mesh, dq, i); lo = Math.min(lo, y); hi = Math.max(hi, y); }
    assert.ok(lo > -0.02 && lo < 0.02, `${who}: the soles are at ${lo.toFixed(3)} m`); assert.ok(hi > 1.5 && hi < 2, `${who}: the head is at ${hi.toFixed(2)} m`); tall[who] = { shoulders: rig.shoulderW / rig.shoulderH, kit: model.kit };
  }
  assert.ok(tall.male.shoulders > tall.blond.shoulders * 1.04, 'nothing in the pipeline may assume her measures'); assert.notEqual(tall.male.kit, tall.blond.kit);
});

test('The skin follows the bones in every posture: no limb is torn apart or squashed', () => {
  for (const [who, { model }] of Object.entries(BODIES)) {
    const { rig } = model; const skin = skinMesh(model); const rest = new Float32Array(rig.names.length * 8); for (let j = 0; j < rig.names.length; j++) rest[j * 8 + 3] = 1;
    // Edges of the surface that are long enough to judge, spread over the whole body.
    const edges = []; for (let k = 0; k < skin.indices.length; k += 3 * 23) { const a = skin.indices[k]; const b = skin.indices[k + 1]; const d = V.dist(skinnedVertex(model, skin, rest, a), skinnedVertex(model, skin, rest, b)); if (d > 0.012) edges.push([a, b, d]); } assert.ok(edges.length > 60, `${edges.length} edges`);
    for (const [id, m] of Object.entries(MOTIONS)) {
      const mv = createMovement(rig, m);
      for (const key of Object.keys(m.keys)) {
        const dq = skinOf(rig, poseBody(rig, mv.node(key, 'a').S)); let torn = 0;
        for (const [a, b, d] of edges) { const now = V.dist(skinnedVertex(model, skin, dq, a), skinnedVertex(model, skin, dq, b)) / d; if (!Number.isFinite(now)) assert.fail(`${who} ${id}: not a number`); if (now > 2.6 || now < 0.2) torn += 1; }
        assert.ok(torn <= edges.length * 0.03, `${who} ${id}/${key}: ${torn} of ${edges.length} edges out of shape`);
      }
    }
  }
});

test('Turning the skin is turning her: the same place as a body that faces the other way', () => {
  const { model } = BODIES.blond; const { rig } = model; const b = poseBody(rig, createMovement(rig, MOTIONS.lunge).at(1).S); const plain = skinOf(rig, b); const turned = turnSkin(skinOf(rig, b), 70, [0.3, 0, -0.2]); const skin = skinMesh(model);
  for (let i = 0; i < skin.vertices; i += 997) { const p = V.add(Q.rot(Q.y(70), skinnedVertex(model, skin, plain, i)), [0.3, 0, -0.2]); assert.ok(V.dist(p, skinnedVertex(model, skin, turned, i)) < 1e-4); }
});

test('The face: eyelids that close and a smile, as small offsets of the skin and of the lashes on it', () => {
  const far = (shape) => { let most = 0; let moved = 0; for (let i = 0; i < shape.length; i += 3) { const d = Math.hypot(shape[i], shape[i + 1], shape[i + 2]); if (d > 0) moved += 1; most = Math.max(most, d); } return { most, moved }; };
  for (const [who, { model }] of Object.entries(BODIES)) {
    const skin = skinMesh(model); const lashes = model.meshes.find((m) => m.name.startsWith('eyelash'));
    for (const name of FACE) { const shape = skin.morphs[name]; assert.ok(shape && shape.length === skin.vertices * 3, `${who} ${name}: one offset per vertex`); const { most, moved } = far(shape); assert.ok(moved > 100 && moved < skin.vertices / 5, `${who} ${name}: ${moved} vertices move`); assert.ok(most > 0.003 && most < 0.025, `${who} ${name}: moves up to ${(most * 1000).toFixed(1)} mm`); }
    assert.ok(lashes.morphs.blink && far(lashes.morphs.blink).most > 0.003, `${who}: the lashes follow the lids`);
    for (const m of model.meshes) if (['hair', 'shoe', 'eye'].includes(m.kind)) assert.deepEqual(Object.keys(m.morphs), [], `${who}: ${m.name} has no face`);
  }
});
