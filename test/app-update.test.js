/* The server hands out a newer app than the one running here: reload before anything is written – once per
   version, and never into a workout, an open sheet or something being typed. */
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { isNewer, createUpdateCheck, createBusyCheck } from '../js/app-update.js';
import * as store from '../js/storage.js';

test('only a readable, strictly newer version counts', () => {
  assert.equal(isNewer('4.3.0', '4.2.1'), true);
  assert.equal(isNewer('4.10.0', '4.9.9'), true, 'numbers, not text');
  assert.equal(isNewer('4.2.1', '4.2.1'), false);
  assert.equal(isNewer('4.2.0', '4.2.1'), false);
  for (const v of [null, undefined, '', 'dev', '4.3', '4.3.0-beta', {}]) assert.equal(isNewer(v, '4.2.1'), false, String(v));
  assert.equal(isNewer('4.3.0', 'dev'), false);
});

function fakeCheck({ busy = false, tried = null } = {}) {
  const log = [];
  const state = { busy, tried };
  const check = createUpdateCheck({
    running: '4.3.0',
    isBusy: () => state.busy,
    readTried: () => state.tried,
    writeTried: (v) => { state.tried = v; },
    reload: () => log.push('reload'),
    hint: (v) => log.push(`hint ${v}`),
  });
  return { check, log, state };
}

test('a newer version on the server: reloads once', () => {
  const f = fakeCheck();
  assert.equal(f.check('4.3.0'), false, 'the same version: nothing happens');
  assert.equal(f.check('4.4.0'), true, 'reloading – the caller writes nothing any more');
  assert.deepEqual(f.log, ['reload']);
  assert.equal(f.state.tried, '4.4.0');
});

test('reloading did not help: a hint, no loop', () => {
  const f = fakeCheck({ tried: '4.4.0' });
  assert.equal(f.check('4.4.0'), false);
  assert.equal(f.check('4.4.0'), false);
  assert.deepEqual(f.log, ['hint 4.4.0'], 'said once');
  assert.equal(f.check('4.4.1'), true, 'the next version may reload again');
});

test('without a session store there is no reload that could loop', () => {
  const log = [];
  const check = createUpdateCheck({ running: '4.3.0', isBusy: () => false, readTried: () => null, writeTried: () => {}, reload: () => log.push('reload'), hint: () => log.push('hint') });
  assert.equal(check('4.4.0'), false);
  assert.deepEqual(log, ['hint']);
});

test('never into something that is going on; later it catches up', () => {
  const f = fakeCheck({ busy: true });
  assert.equal(f.check('4.4.0'), false);
  assert.deepEqual(f.log, [], 'no reload and no message over a running workout');
  f.state.busy = false;
  assert.equal(f.check('4.4.0'), true);
});

test('busy: workout, sheet, focus in a field, typed text, a touch a moment ago', () => {
  let now = 100000;
  const dom = { found: null, open: false, active: null };
  const listeners = {};
  const doc = {
    querySelector: () => dom.found,
    getElementById: () => ({ classList: { contains: () => dom.open } }),
    get activeElement() { return dom.active; },
    addEventListener: (type, f) => { listeners[type] = f; },
  };
  const win = { addEventListener: (type, f) => { listeners[type] = f; } };
  const busy = createBusyCheck({ doc, win, clock: () => now });
  assert.equal(busy(), false, 'just opened: free');
  dom.found = {}; assert.equal(busy(), true, 'workout or session on screen'); dom.found = null;
  dom.open = true; assert.equal(busy(), true, 'sheet open'); dom.open = false;
  dom.active = { tagName: 'TEXTAREA' }; assert.equal(busy(), true, 'cursor in a field'); dom.active = { tagName: 'BUTTON' };
  listeners.pointerdown(); assert.equal(busy(), true, 'touched just now');
  now += 60000; assert.equal(busy(), false);
  listeners.input(); now += 60000; assert.equal(busy(), true, 'something typed stays until the page is left');
  listeners.hashchange(); now += 60000; assert.equal(busy(), false);
});

/* ---- The sync asks before it writes ---- */
const realFetch = globalThis.fetch;
const realDispatch = globalThis.window.dispatchEvent;
let srv;
beforeEach(async () => {
  localStorage.clear();
  srv = globalThis.__fakeServer.install();
  store.clearActiveUser();
  store.saveFamily({ members: [{ id: 'u-1', name: 'Robin', role: 'admin', createdAt: '2026-01-01T00:00:00Z' }], settings: {}, pantry: [], teams: [] });
  await store.login('u-1', '');
  await store.syncNow();
});
afterEach(() => { globalThis.fetch = realFetch; globalThis.window.dispatchEvent = realDispatch; });

test('an outdated app writes nothing before it reloads; the change waits in the queue', async () => {
  const seen = [];
  let reloading = true;
  globalThis.window.dispatchEvent = (e) => { if (e.type !== 'catofit:server-version') return true; seen.push(e.detail.version); return !reloading; };
  srv.opts.appVersion = '99.0.0';
  store.setSetting('accent', 'violet');
  await store.syncNow();
  assert.deepEqual(seen, ['99.0.0']);
  assert.equal(srv.store('profile', { user: 'u-1' }).records.profile?.settings?.accent, undefined, 'nothing written');
  reloading = false;               // busy or already tried: the sync goes on as usual
  await store.syncNow();
  assert.equal(srv.store('profile', { user: 'u-1' }).records.profile.settings.accent, 'violet', 'nothing lost');
});

test('a server that names no version changes nothing', async () => {
  let asked = 0;
  globalThis.window.dispatchEvent = (e) => { if (e.type === 'catofit:server-version') asked++; return true; };
  store.setSetting('accent', 'teal');
  await store.syncNow();
  assert.equal(asked, 0);
  assert.equal(srv.store('profile', { user: 'u-1' }).records.profile.settings.accent, 'teal');
});
