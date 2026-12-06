// Plays the first minutes of the game in headless Chrome and saves a picture of each moment a new
// player meets: the title, the controls hint, the first letter, a question, a word, the pause, the notebook.
// It is what the polish passes look at before and after a change (see POLISH.md).
//
//   npm run dev                              (in another terminal)
//   node scripts/look.mjs out-dir [desktop|phone|upright] [query]
import { chromium } from 'playwright-core';
import { mkdirSync } from 'node:fs';

const [out = 'shots', device = 'desktop', extra = ''] = process.argv.slice(2);
const url = process.env.LOOK_URL || 'http://localhost:5173/';
const DEVICES = {
  desktop: { viewport: { width: 1440, height: 810 }, deviceScaleFactor: 1 },
  phone: { viewport: { width: 844, height: 390 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true },
  upright: { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true },
};
mkdirSync(out, { recursive: true });
const options = DEVICES[device];
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const page = await (await browser.newContext(options)).newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
let n = 0;
const shot = async (name) => { await page.screenshot({ path: `${out}/${device}-${String(++n).padStart(2, '0')}-${name}.png` }); console.log(name); };
const wait = (ms) => page.waitForTimeout(ms);
const { width, height } = options.viewport;
const tap = (x, y) => (options.hasTouch ? page.touchscreen.tap(x, y) : page.mouse.click(x, y));
const card = () => page.evaluate(() => window.sunflower.alphabet.skip());

await page.goto(`${url}${extra ? '?' + extra : ''}`);
await page.waitForFunction(() => window.sunflower?.stats, null, { timeout: 60000 });
await wait(2500);
await shot('title-early');
await wait(6000);
await shot('title');
await tap(width / 2, height / 2);
await wait(2500);
await shot('begun');
// drive: W on a keyboard, the left thumb pushed up on a phone (and it stays down while the right one answers)
let press = (x, y) => tap(x, y);
if (options.hasTouch) {
  const cdp = await page.context().newCDPSession(page);
  const touch = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts });
  const thumb = { x: 110, y: height - 110, id: 1 };
  await touch('touchStart', [thumb]);
  thumb.y -= 80;
  await touch('touchMove', [thumb]);
  press = async (x, y) => { await touch('touchStart', [thumb, { x, y, id: 2 }]); await touch('touchEnd', [thumb]); };
  page.drive = { stop: () => touch('touchEnd', []) };
} else {
  await page.keyboard.down('KeyW');
  page.drive = { stop: () => page.keyboard.up('KeyW') };
}
await wait(4000);
await shot('driving');
// (the first card comes with the metres driven, not the seconds: so it is waited for, not timed)
await page.waitForFunction(() => window.sunflower.alphabet.open, null, { timeout: 60000 });
await wait(600);
await shot('first-card');
// the cards that follow, each brought at once and answered with its first choice
for (let i = 0; i < 9; i++) {
  await card();
  await wait(1200);
  await shot(`card-${i + 2}`);
  if (await page.evaluate(() => !!document.querySelector('.sf-abc [data-pick]'))) {
    if (options.hasTouch) { const b = await page.locator('.sf-abc [data-pick]').first().boundingBox(); await press(b.x + b.width / 2, b.y + b.height / 2); }
    else await page.keyboard.press('Digit1');
    await wait(500);
    await shot(`card-${i + 2}-answered`);
    await wait(1500);
  }
}
await page.drive.stop();
if (!options.hasTouch) {
  await page.keyboard.press('KeyC');
  await wait(2500);
  await shot('cab');
  await page.keyboard.press('KeyC');
  await page.keyboard.press('KeyN');
  await wait(1500);
  await shot('notebook');
  await page.keyboard.press('KeyN');
  // (Esc pauses by letting the pointer go, which a headless browser does not do for a key: so it is let go here)
  await page.evaluate(() => document.exitPointerLock());
  await wait(2500);
  await shot('paused');
}
// and the title as it is on coming back another day, with letters already met
await page.reload();
await page.waitForFunction(() => window.sunflower?.stats, null, { timeout: 60000 });
await wait(8000);
await shot('title-return');
await browser.close();
if (errors.length) console.log('errors:\n  ' + errors.join('\n  '));
