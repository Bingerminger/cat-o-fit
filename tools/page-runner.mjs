/* page-runner.mjs — runs a module of this repository in a real Chrome (WebGL 2) and hands back what it returns.
   For the tools that need the 3D figure: the still pictures (render-exercise-art.mjs) and the check sheets
   (motion-sheet.mjs). The server only listens on this machine and only serves js/, assets/, tools/ and scratch/.

   Needs Playwright: PLAYWRIGHT_MODULE=<…>/node_modules/playwright/index.mjs, or installed where Node finds it. */

import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { dirname, extname, normalize, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const TYPES = { '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.jpg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp' };

/** Opens an empty page; `use(page)` works on it: `page.run('/tools/x.page.js', 'name', ...args)` calls an export of that module. */
export async function withPage(use) {
  const server = http.createServer(async (req, res) => {
    let path = '';
    try { path = normalize(decodeURIComponent(req.url.split('?')[0])); } catch { /* not a valid address: 404 below */ }
    if (path === '/') { res.setHeader('content-type', 'text/html'); res.end('<!doctype html><meta charset="utf-8"><body></body>'); return; }
    if (!/^\/(js|assets|locales|tools|scratch)\//.test(path)) { res.statusCode = 404; res.end(); return; }
    const file = resolve(ROOT, `.${path}`);
    if (!file.startsWith(ROOT + sep)) { res.statusCode = 404; res.end(); return; }
    try { const body = await readFile(file); res.setHeader('content-type', TYPES[extname(path)] || 'application/octet-stream'); res.end(body); } catch { res.statusCode = 404; res.end(); }
  });
  await new Promise((ok) => { server.listen(0, '127.0.0.1', ok); });
  const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
  // With the graphics chip where there is one: the software renderer needs many times as long.
  const browser = await chromium.launch({ channel: process.env.PLAYWRIGHT_CHANNEL || 'chrome', args: ['--enable-gpu', '--ignore-gpu-blocklist', ...(process.platform === 'darwin' ? ['--use-angle=metal'] : [])] });
  try {
    const page = await browser.newPage(); page.on('pageerror', (e) => console.error('page:', e.message)); await page.goto(`http://127.0.0.1:${server.address().port}/`);
    page.run = (module, name, ...args) => page.evaluate(async ([m, n, a]) => (await import(m))[n](...a), [module, name, args]);
    return await use(page);
  } finally { await browser.close(); server.close(); }
}
