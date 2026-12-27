/* "Export to calendar" window (3.21.3): the subscription link exists only with a
   calendar key, the instructions for it open the help article, and the hint no longer names an
   own (outdated) iOS route – the steps per calendar are maintained only in the help. */
import { test, beforeEach, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import * as store from '../js/storage.js';
import { openIcsSheet } from '../js/ics-export.js';

const realFetch = globalThis.fetch;
const wait = async (cond, ms = 2000) => { for (let t = 0; t < ms && !cond(); t += 10) await new Promise((r) => setTimeout(r, 10)); };
const EVENT = { id: 'e1', name: 'Stadtlauf', date: '2026-10-11' };
let root;

beforeEach(async () => {
  localStorage.clear();
  store.clearActiveUser();
  store.saveFamily({ members: [{ id: 'u-1', name: 'Alex', role: 'admin' }], settings: {}, pantry: [] });
  await store.login('u-1', '');
  const doc = globalThis.document;
  doc.body.childNodes = [];
  root = doc.createElement('div'); root.setAttribute('id', 'modal-root'); doc.body.appendChild(root);
  for (const id of ['header-title', 'header-subtitle', 'header-back', 'header-actions', 'view', 'toast-root']) {
    const e = doc.createElement('div'); e.setAttribute('id', id); doc.body.appendChild(e);
  }
});
afterEach(() => { globalThis.fetch = realFetch; });

/** Server that hands out the calendar key – or refuses. */
const serveToken = (ok) => {
  globalThis.fetch = async (url) => ({
    ok, status: ok ? 200 : 403,
    json: async () => (String(url).includes('action=ics-token')
      ? (ok ? { ok: true, token: 'a'.repeat(48) } : { ok: false, code: 'admin', error: 'Only an admin can create calendar links for other people.' })
      : { ok: true }),
  });
};

test('without a calendar key: only the files, no subscription link and no subscription instructions', async () => {
  serveToken(false);
  await openIcsSheet({ event: EVENT });
  assert.match(root.textContent, /In Kalender exportieren/);
  assert.match(root.textContent, /Kompletter Plan/);
  assert.doesNotMatch(root.textContent, /Abo-Link kopieren/);
  assert.doesNotMatch(root.textContent, /So richtest du das Abo ein/);
});

test('with a calendar key: subscription link, instructions from the help, no outdated iOS route in the hint', async () => {
  serveToken(true);
  await openIcsSheet({ event: EVENT });
  assert.match(root.textContent, /Abo-Link kopieren/);
  assert.match(root.textContent, /Als Abo bleibt der Plan von selbst aktuell/);
  assert.doesNotMatch(root.textContent, /Accounts → Account hinzufügen/, 'only the help names menu paths');
  root.querySelectorAll('button').find((b) => b.textContent.includes('So richtest du das Abo ein')).click();
  await wait(() => /Den Plan im Kalender abonnieren/.test(root.textContent));
  assert.match(root.textContent, /Den Plan im Kalender abonnieren/, 'the instructions open the help article');
  assert.match(root.textContent, /Vom Web abonnieren/);
  assert.match(root.textContent, /Kalenderabonnement hinzufügen/);
});

test('renewing the links: only after the question, then the window shows links with the new key (4.4)', async () => {
  // The server keeps one key per person; `rotate` replaces it (null: the server refuses).
  let key = 'b'.repeat(48); let next = 'c'.repeat(48);
  const rotations = [];
  globalThis.fetch = async (url, init = {}) => {
    let json = { ok: true };
    if (String(url).includes('action=ics-token')) {
      if (JSON.parse(init.body).rotate) { rotations.push(JSON.parse(init.body)); key = next; }
      json = key ? { ok: true, token: key } : { ok: false, code: 'session', error: 'Please sign in.' };
    }
    return { ok: json.ok, status: json.ok ? 200 : 401, json: async () => json };
  };
  await store.login('u-1', '');
  const links = () => root.querySelectorAll('a').map((a) => a.getAttribute('href')).filter((h) => h.includes('action=ics'));
  const press = (text) => root.querySelectorAll('button').filter((b) => b.textContent.includes(text)).at(-1).click();
  await openIcsSheet({ event: EVENT });
  const before = links();
  assert.equal(before.length, 2);

  press('Abo-Links erneuern');
  await wait(() => /funktionieren dann nicht mehr/.test(root.textContent));
  assert.deepEqual(rotations, [], 'nothing happens before the answer');
  press('Abbrechen');
  await wait(() => links().length === 2);
  assert.deepEqual([rotations, links()], [[], before], 'cancelled: the same links as before');

  press('Abo-Links erneuern');
  await wait(() => /funktionieren dann nicht mehr/.test(root.textContent));
  press('Abo-Links erneuern');
  await wait(() => links().some((h) => h.includes(next)));
  assert.deepEqual(rotations, [{ user: 'u-1', rotate: true }]);
  assert.ok(links().length === 2 && links().every((h) => h.endsWith(`&token=${next}`)), 'both links carry the new key');
  assert.match(globalThis.document.body.textContent, /die alten Links gelten nicht mehr/);

  next = null;
  press('Abo-Links erneuern');
  await wait(() => /funktionieren dann nicht mehr/.test(root.textContent));
  press('Abo-Links erneuern');
  await wait(() => rotations.length === 2 && links().length === 2);
  assert.ok(links().every((h) => h.includes('c'.repeat(48))), 'refused: the links stay as they were');
  assert.match(globalThis.document.body.textContent, /Verbindung zum Server/);

  key = 'd'.repeat(48);
  await openIcsSheet({ event: EVENT });
  assert.ok(links().every((h) => h.includes(key)), 'renewed on another device: this one shows the new links too');
});
