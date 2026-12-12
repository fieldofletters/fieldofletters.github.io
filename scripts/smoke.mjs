// Opens the built game (dist/, served by `vite preview`) in headless Chrome and makes sure it
// starts: the scene comes up, frames are drawn, the drive begins on a click, a key is taken,
// and nothing throws. `npm run build && npm run smoke`. Exits non-zero if any of that fails.
import { chromium } from 'playwright-core';
import { preview } from 'vite';

const server = await preview({ preview: { port: 4173, strictPort: false } });
const url = server.resolvedUrls.local[0];
// (a CI machine has no GPU: Chrome is told it may draw WebGL in software)
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: process.env.CI ? ['--enable-unsafe-swiftshader', '--use-angle=swiftshader'] : [] });
const page = await browser.newPage({ viewport: { width: 960, height: 540 } });
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
const said = []; // (kept for a failure's report only: a driver's warnings are not errors)
page.on('console', (m) => (m.type() === 'error' ? errors : said).push(m.text()));
page.on('requestfailed', (r) => errors.push(`request failed: ${r.url()}`));
let failed = null;
try {
  await page.goto(url);
  await page.waitForFunction(() => window.sunflower?.stats, null, { timeout: 240000 }); // (a shared runner drawing in software has taken over two minutes to start, now and then)
  await page.waitForTimeout(3000);
  await page.mouse.click(480, 270);
  await page.waitForTimeout(1000);
  await page.keyboard.down('KeyW');
  // (without a GPU it draws only a few frames a second: so wait for frames and movement, however long they take)
  const before = await page.evaluate(() => window.sunflower.bench.drawn);
  const t0 = Date.now();
  await page.waitForFunction((n) => window.sunflower.bench.drawn - n >= 8 && window.sunflower.tractor.state.speed > 0.2, before, { timeout: 120000 });
  await page.keyboard.up('KeyW');
  const state = await page.evaluate(() => ({ drawn: window.sunflower.bench.drawn, speed: window.sunflower.tractor.state.speed, lost: window.sunflower.renderer.getContext().isContextLost() }));
  if (state.lost) failed = 'the WebGL context was lost';
  else console.log(`ok: ${state.drawn - before} frames in ${((Date.now() - t0) / 1000).toFixed(1)} s, tractor at ${state.speed.toFixed(1)} m/s`);
} catch (e) {
  failed = String(e) + (errors.length || said.length ? `\n  what the page said:\n  ${[...errors, ...said].slice(0, 12).join('\n  ')}` : '');
}
if (!failed && errors.length) failed = `errors on the page:\n  ${errors.join('\n  ')}`;
await Promise.race([browser.close(), new Promise((r) => setTimeout(r, 5000))]);
await new Promise((r) => server.httpServer.close(r));
if (failed) console.error(`smoke test failed: ${failed}`);
process.exit(failed ? 1 : 0);
