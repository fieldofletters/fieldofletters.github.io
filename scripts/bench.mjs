// Runs the built-in benchmark (src/bench.js, the page's ?bench) in headless Chrome and keeps the score.
//
//   npm run dev                       (in another terminal)
//   npm run bench -- "what changed"   desktop and phone-sized runs, appended to scripts/bench-history.jsonl
//   npm run bench -- "trial" cut=0    any extra query goes to the page: here, with one feature off
//
// Each run is compared with the last one of the same kind in the history, so a change that
// costs frame time shows as such at once. Numbers move with whatever else the machine is doing:
// believe a difference only when it is well clear of the spread between two runs of the same code.
// (On a real phone, open the page with ?bench and read the table it shows.)
import { chromium } from 'playwright-core';
import { appendFileSync, existsSync, readFileSync } from 'node:fs';
import { execSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const [label = 'run', extra = ''] = process.argv.slice(2);
const url = process.env.BENCH_URL || 'http://localhost:5173/';
const HISTORY = fileURLToPath(new URL('./bench-history.jsonl', import.meta.url));
const DEVICES = {
  desktop: { viewport: { width: 1500, height: 800 }, deviceScaleFactor: 1 },
  phone: { viewport: { width: 844, height: 390 }, deviceScaleFactor: 3, hasTouch: true, isMobile: true },
};
const git = (cmd) => { try { return execSync(`git ${cmd}`, { encoding: 'utf8' }).trim(); } catch { return ''; } };
const history = existsSync(HISTORY) ? readFileSync(HISTORY, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)) : [];

const browser = await chromium.launch({ channel: 'chrome', headless: true });
for (const [device, options] of Object.entries(DEVICES)) {
  const page = await (await browser.newContext(options)).newPage();
  let result = null;
  page.on('console', (m) => { const t = m.text(); if (t.startsWith('SUNFLOWER_BENCH ')) result = JSON.parse(t.slice(16)); });
  await page.goto(`${url}?bench&time=10${extra ? '&' + extra : ''}`);
  await page.waitForFunction(() => window.sunflower?.stats, null, { timeout: 60000 });
  await page.waitForTimeout(4000);
  if (options.hasTouch) await page.touchscreen.tap(400, 200);
  else await page.mouse.click(600, 300);
  for (let i = 0; i < 300 && !result; i++) await page.waitForTimeout(500);
  await page.close();
  if (!result) { console.log(`${device}: no result`); continue; }
  const entry = { when: new Date().toISOString(), label, extra, device, commit: git('rev-parse --short HEAD'), dirty: !!git('status --porcelain'), ...result };
  const before = history.filter((h) => h.device === device && h.extra === extra).pop();
  const change = (now, was) => (was ? ` (${now >= was ? '+' : ''}${(((now - was) / was) * 100).toFixed(0)}%)` : '');
  console.log(`${device}: gpu ${entry.score.gpu ?? '-'} ms${change(entry.score.gpu, before?.score.gpu)} · ${(entry.score.triangles / 1e6).toFixed(2)}M triangles${change(entry.score.triangles, before?.score.triangles)}${before ? `   against "${before.label}"` : ''}`);
  for (const r of entry.rows) console.log(`   ${r.place.padEnd(20)} ${String(r.triangles).padStart(8)} tris ${String(r.calls).padStart(4)} calls   frame ${r.frame} (95th ${r.frame95})   gpu ${r.gpu ?? '-'} ms`);
  appendFileSync(HISTORY, JSON.stringify(entry) + '\n');
}
await browser.close();
