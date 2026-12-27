/* =========================================================================
   ics-export.js — UI for the .ics calendar export.
   The file is generated server-side (api/ics.php). On iOS the native
   calendar + VALARM is the most reliable way to get reminders.
   ========================================================================= */

import { icsUrl, icsToken } from './api-client.js';
import * as store from './storage.js';
import { el, icon, iconSvg, openSheet, closeSheet, confirmDialog, toast, localizeUnits, todayStr, fmtDateLong } from './ui.js';

import { t } from './i18n.js';

// Calendar links open outside the app (Safari/Calendar, without a session cookie) and
// therefore carry the person's calendar key (since v3.20.0). Asked for every time, because it can have been
// renewed on another device (v4.4); without an answer the last known one of this session.
const tokens = new Map();
async function tokenFor(user) {
  if (!user) return null;
  const token = await icsToken(user);
  if (token) tokens.set(user, token);
  return tokens.get(user) ?? null;
}

/** A new key for the person's calendar links: whoever has an old link no longer sees the plan (v4.4 – with a
    sign-in in front of the app, the key is what protects the link). `reopen` shows the new links. */
async function renewLinks(user, reopen) {
  const yes = await confirmDialog({ title: t('icsExport.renewQ'), message: t('icsExport.renewText'), confirmLabel: t('icsExport.renew'), danger: true });
  const token = yes ? await icsToken(user, { rotate: true }) : null;
  if (token) tokens.set(user, token);
  if (yes) toast(token ? t('icsExport.renewed') : t('icsExport.needsServer'), token ? 'good' : 'bad', 5000);
  reopen();
}

function optionRow(title, sub, url) {
  return el('a', {
    class: 'list-item', href: url, target: '_blank', rel: 'noopener',
    download: '', onclick: () => setTimeout(closeSheet, 400),
  }, [
    el('span', { class: 'type-icon type-icon--sm', style: { background: 'var(--accent-soft)', color: 'var(--accent-strong)' }, html: iconSvg('calendar') }),
    el('div', { class: 'list-item__body' }, [
      el('div', { class: 'list-item__title', text: title }),
      el('div', { class: 'list-item__sub', text: sub }),
    ]),
    el('span', { class: 'list-item__chev', html: iconSvg('download') }),
  ]);
}

/** Links without a key (before 3.20.0) end on this day (api/ics.php ICS_LEGACY_UNTIL); the dialog says so
    until LEGACY_HINT_UNTIL, so a subscription that went quiet can be set up again. */
export const ICS_LEGACY_UNTIL = '2026-11-30';
const LEGACY_HINT_UNTIL = '2027-05-31';

/** The note on old subscription links for a day (null once it is no longer needed). */
export function legacyLinkNote(today = todayStr()) {
  if (today > LEGACY_HINT_UNTIL) return null;
  const date = fmtDateLong(ICS_LEGACY_UNTIL);
  return today > ICS_LEGACY_UNTIL ? t('icsExport.legacyEnded', { date }) : t('icsExport.legacyUntil', { date });
}

export async function openIcsSheet({ scope = 'event', id, event = null, unit = null } = {}) {
  const list = el('div', { class: 'list' });

  const u = store.activeUserId();
  const token = await tokenFor(u);
  if (!token) toast(t('icsExport.needsServer'), 'bad', 5000);
  if (unit) list.appendChild(optionRow(t('icsExport.thisSession'), t('icsExport.thisSessionSub', { title: localizeUnits(unit.title) }), icsUrl('session', unit.id, u, token)));
  let subscribe = null;
  let guide = null;
  let renew = null;
  if (event) {
    const planUrl = icsUrl('event', event.id, u, token);
    list.appendChild(optionRow(t('icsExport.fullPlan'), t('icsExport.fullPlanSub'), planUrl));
    list.appendChild(optionRow(t('icsExport.raceOnly'), event.name, icsUrl('race', event.id, u, token)));
    // Subscription instead of a one-off file (DOC-29): the calendar then fetches changes itself.
    if (token) subscribe = el('button', { class: 'btn btn--soft btn--block mt-3', type: 'button', onclick: () => copySubscription(planUrl) }, [icon('link'), t('icsExport.copyLink')]);
    // The steps per calendar (iPhone, Mac, Google, Outlook, home network) are maintained only by the help.
    if (token) guide = el('button', { class: 'btn btn--ghost btn--block mt-2', type: 'button', onclick: () => import('./help.js').then((m) => m.openHelpArticle('kalender-abo')) }, [icon('info'), t('icsExport.howTo')]);
    if (token) renew = el('button', { class: 'btn btn--ghost btn--block mt-2', type: 'button', onclick: () => renewLinks(u, () => openIcsSheet({ scope, id, event, unit })) }, [icon('refresh'), t('icsExport.renew')]);
  }

  const hint = el('div', { class: 'card card--flat mt-4' }, [
    el('div', { class: 'row gap-2', style: { alignItems: 'flex-start' } }, [
      el('span', { html: iconSvg('info'), style: { color: 'var(--accent-text)', flex: '0 0 auto', width: '20px' } }),
      el('div', { class: 'muted', style: { fontSize: '0.84rem' } },
        t('icsExport.hint')),
    ]),
  ]);
  const legacy = subscribe ? legacyLinkNote() : null;
  if (legacy) hint.appendChild(el('div', { class: 'muted mt-2', style: { fontSize: '0.84rem', fontWeight: '600' }, text: legacy }));

  openSheet({ title: t('icsExport.title'), body: [list, subscribe, guide, hint, renew].filter(Boolean) });
}

/** Subscription link as a full address to the clipboard; without clipboard access, to copy by hand. */
async function copySubscription(url) {
  const abs = typeof location !== 'undefined' ? new URL(url, location.href).href : url;
  try {
    await navigator.clipboard.writeText(abs);
    toast(t('icsExport.linkCopied'), 'good', 4200);
  } catch {
    toast(t('icsExport.linkIs', { url: abs }), '', 12000);
  }
}
