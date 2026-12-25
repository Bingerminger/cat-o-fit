/* test-old-client.mjs — an older app against the current server: does it damage a person's profile?
   Real case (v4.1): a device that signs in for the first time saves what it knows as the whole profile – almost
   nothing. The server has to keep everything such a write does not name (api/storage.php, apply_ops).

     PLAYWRIGHT_MODULE=… node tools/test-old-client.mjs [client tag | current] [server tag | current]

   Needs the git tags, PHP and Playwright with Chrome; not part of CI. Works in a temporary folder with made-up
   data. Exit code 0 = nothing lost. Before a release: `v4.1.1 current`, `current current` (here nothing may
   be overwritten either); `v4.1.1 v4.2.1` shows the damage. */
import { execFileSync, spawn } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createHash } from 'node:crypto';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const [client = 'v4.1.1', server = 'current'] = process.argv.slice(2);
const PORT = 8000 + Math.floor(Math.random() * 900);
const BASE = `http://127.0.0.1:${PORT}`;
const PIN = '2468';
const dir = mkdtempSync(join(tmpdir(), 'catofit-old-client-'));

/** Files of a tag into the temporary folder. */
function fromTag(tag, paths) {
  const tar = execFileSync('git', ['archive', tag, ...paths], { cwd: ROOT, maxBuffer: 1 << 29 });
  execFileSync('tar', ['-x', '-C', dir], { input: tar });
}
const APP = ['index.html', 'manifest.webmanifest', 'service-worker.js', 'css', 'js', 'locales', 'assets', 'icons'];
if (client === 'current') for (const p of APP) { if (existsSync(join(ROOT, p))) cpSync(join(ROOT, p), join(dir, p), { recursive: true }); }
else fromTag(client, APP.filter((p) => {
  try { execFileSync('git', ['cat-file', '-e', `${client}:${p}`], { cwd: ROOT, stdio: 'ignore' }); return true; } catch { return false; }
}));
if (server === 'current') cpSync(join(ROOT, 'api'), join(dir, 'api'), { recursive: true });
else fromTag(server, ['api']);
mkdirSync(join(dir, 'data'));
mkdirSync(join(dir, 'tools'));
cpSync(join(ROOT, 'tools/dev-router.php'), join(dir, 'tools/dev-router.php'));

const PROFILE = {
  id: 'profile', name: 'Robin', heightCm: 179, weightKg: 72, birthYear: 1990, sex: 'f', maxHr: 188, restHr: 52,
  healthToken: 'ab'.repeat(24), location: { name: 'Bremen', lat: 53.08, lon: 8.8 },
  settings: { language: 'en', accent: 'teal', distanceUnit: 'mi', weightUnit: 'lb', weeklyGoals: { activeMinutes: 150, trainingDays: 4 }, exerciseUsage: { squat: 4 } },
};
let cookie = '';
async function api(query, body) {
  const res = await fetch(`${BASE}/api/api.php?${query}`, body
    ? { method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: cookie }, body: JSON.stringify(body) } : { headers: { Cookie: cookie } });
  const set = res.headers.get('set-cookie');
  if (set) cookie = set.split(';')[0];
  return res.json();
}
const stored = () => JSON.parse(readFileSync(join(dir, 'data/users/u-1/profile.json'), 'utf8')).records.profile;

const php = spawn('php', ['-S', `127.0.0.1:${PORT}`, '-t', dir, join(dir, 'tools/dev-router.php')], { stdio: 'ignore' });
let browser;
let lost = [];
try {
  for (let i = 0; i < 50; i++) { try { await fetch(`${BASE}/api/api.php?action=ping`); break; } catch { await new Promise((r) => setTimeout(r, 100)); } }
  const pinHash = createHash('sha256').update(`catofit:u-1:${PIN}`).digest('hex');
  await api('action=ops&area=family&scope=family', { ops: [{ op: 'upsert', record: { id: 'u-1', _kind: 'member', name: 'Robin', role: 'admin', createdAt: '2026-01-01T00:00:00Z', pinHash } }] });
  await api('action=login', { user: 'u-1', pin: PIN });
  await api('action=ops&area=profile&user=u-1', { ops: [{ op: 'replace', records: [PROFILE] }] });
  const before = stored();
  if (before.heightCm !== PROFILE.heightCm) throw new Error('the test data did not arrive');

  const { chromium } = await import(pathToFileURL(process.env.PLAYWRIGHT_MODULE || 'playwright').href);
  browser = await chromium.launch({ channel: 'chrome' });
  // A device that has never seen this family, in another region.
  const page = await (await browser.newContext({ locale: 'de-DE', timezoneId: 'Europe/Berlin', viewport: { width: 390, height: 844 }, serviceWorkers: 'block' })).newPage();
  await page.goto(`${BASE}/`);
  await page.locator('.member-card', { hasText: 'Robin' }).first().click({ timeout: 20000 });
  await page.fill('.pin-input', PIN);
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => !document.querySelector('.pin-dialog') && !!document.querySelector('#view'), null, { timeout: 20000 });
  // One setting changed right away, before anything has come from the server: the worst case.
  await page.evaluate(async () => { (await import('./js/storage.js')).setSetting('showMusic', 'calm'); });
  for (const hash of ['#/settings', '#/', '#/calendar']) { await page.evaluate((h) => { location.hash = h; }, hash); await page.waitForTimeout(1800); }
  await page.waitForTimeout(2500);

  const after = stored();
  const missing = (a, b, path = '') => Object.keys(a).filter((k) => !['rev', 'updatedAt'].includes(k)).flatMap((k) => (b == null || b[k] == null ? [path + k]
    : a[k] && typeof a[k] === 'object' && !Array.isArray(a[k]) ? missing(a[k], b[k], `${path}${k}.`) : []));
  lost = missing(before, after);
  const other = ['distanceUnit', 'weightUnit', 'language', 'accent'].filter((k) => after.settings && after.settings[k] !== before.settings[k]);
  console.log(`app ${client} → server ${server}: ${lost.length ? `LOST ${lost.join(', ')}` : 'nothing lost'}`
    + `${other.length ? `; overwritten with the device's own value: ${other.join(', ')}` : ''}; the change itself ${after.settings?.showMusic === 'calm' ? 'arrived' : 'is MISSING'}`);
  if (after.settings?.showMusic !== 'calm') lost.push('showMusic');
  if (client === 'current') lost.push(...other);
} finally {
  await browser?.close();
  php.kill();
  rmSync(dir, { recursive: true, force: true });
}
process.exit(lost.length ? 1 : 0);
