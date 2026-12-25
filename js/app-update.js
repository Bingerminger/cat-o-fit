/* =========================================================================
   app-update.js — the server hands out a newer app than the one running here (since 4.3).
   An installed app that stays open for days keeps running its old code; over plain http (home
   network) there is no service worker either that would notice. The server names the version of its app
   files in `ping`; before a sync writes anything, the store asks here (event
   `catofit:server-version`, cancelable). An outdated app reloads – once per version, never into a
   workout, an open sheet or something being typed. Unsent changes wait in the queue.
   ========================================================================= */

import { APP_VERSION } from './version.js';
import { scopeKey } from './ui.js';

/** Nobody touched the app for this long: a reload disturbs nobody. */
const QUIET_MS = 20000;

const parts = (v) => { const m = /^(\d+)\.(\d+)\.(\d+)$/.exec(typeof v === 'string' ? v : ''); return m ? m.slice(1).map(Number) : null; };
/** Is version `a` strictly newer than `b`? Anything unreadable counts as "no". */
export function isNewer(a, b) {
  const x = parts(a); const y = parts(b);
  if (!x || !y) return false;
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] > y[i];
  return false;
}

/** Returns busy(): is something going on that a reload would destroy? */
export function createBusyCheck({ doc = document, win = window, clock = Date.now } = {}) {
  let touched = -Infinity;
  let typed = false;
  const touch = () => { touched = clock(); };
  for (const type of ['pointerdown', 'keydown', 'wheel']) doc.addEventListener(type, touch, { passive: true, capture: true });
  doc.addEventListener('input', () => { typed = true; touch(); }, { capture: true });
  win.addEventListener('hashchange', () => { typed = false; });   // not a touch: the app changes the view itself, too
  return () => {
    if (doc.querySelector('.show, .workout')) return true;                       // non-stop session, training mode
    if (doc.getElementById('modal-root')?.classList.contains('is-open')) return true;
    if (/^(INPUT|TEXTAREA|SELECT)$/.test(doc.activeElement?.tagName || '')) return true;
    return typed || clock() - touched < QUIET_MS;
  };
}

/**
 * Returns check(version): true = the app reloads now, the caller writes nothing any more.
 * If a reload for this version did not help (e.g. a proxy still hands out old files), it only says so.
 */
export function createUpdateCheck({ running = APP_VERSION, isBusy, readTried, writeTried, reload, hint }) {
  let hinted = null;
  return (version) => {
    if (!isNewer(version, running) || isBusy()) return false;
    if (readTried() !== version) {
      writeTried(version);
      // Only if the mark was kept: without a session store the app could not tell the second attempt from the first.
      if (readTried() === version) { reload(); return true; }
    }
    if (hinted !== version) { hinted = version; hint(version); }
    return false;
  };
}

/** Wires both to the running app; returns busy() for the service worker's reload. */
export function installUpdateCheck({ hint }) {
  const isBusy = createBusyCheck();
  const key = scopeKey('reloadedFor');
  const check = createUpdateCheck({
    isBusy, hint,
    readTried: () => { try { return sessionStorage.getItem(key); } catch { return null; } },
    writeTried: (v) => { try { sessionStorage.setItem(key, v); } catch { /* then only the hint */ } },
    reload: () => location.reload(),
  });
  window.addEventListener('catofit:server-version', (e) => { if (check(e.detail && e.detail.version)) e.preventDefault(); });
  return isBusy;
}
