// Every kind of card, at every size of screen, from a save far into the alphabet: the cards a new player's first
// minutes never reach (long words, seven letters to spell, the days in a row). Each is brought in turn and the page is
// asked of it: is it all on the screen, does anything run out of it, and does a finger reach every button on it?
// The strip of letters that stays up is checked in the same way, in every state a screen passes through: with the controls hint up, the
// listening caption, the low-fuel arrow, the clock wound (at a desk), and with each card: is it all on the screen, does it overlap
// anything, and how large are its letters on the glass (below 11 px they are not to be read).
// A picture of each kind is kept. It prints what fails; "all on screen" is the answer wanted.
//
//   npm run dev                                   (in another terminal)
//   node scripts/cards.mjs out-dir [size] [from]  size: land, upright, desk (or one name below); from: a letter's id (ts, v ...)
//                                                 to begin the new cards there, so that letters and words are shown as well
// After each kind, where its card stood: left, top, right, bottom.
import { chromium, webkit, firefox } from 'playwright-core';
import { mkdirSync } from 'node:fs';
const out = process.argv[2] || 'shots/cards';
mkdirSync(out, { recursive: true });
const url = process.env.LOOK_URL || 'http://localhost:5173/';
const IDS = 'a o k m t e i v n r s u kh b d h g z l p f y j zh sh ch shch ts ya yu ye yi soft'.split(' ');
const WORDS = 'мак так кіт вітер трактор ранок сова хмара трава небо дорога гора поле лелека коник гай жаба жайворонок сонце заєць перепілка Україна соняшник соняшники'.split(' ');
const FROM = process.argv[4];
const save = (next = 999) => { const now = Date.now() / 1000, k = {}; IDS.forEach((id, i) => (k[id] = { box: FROM ? 2 + (i % 3) : i % 6, due: now + (FROM || i % 3 ? 1e6 : -10) })); const d = new Date(Date.now() - 86400e3).toLocaleDateString('sv'); return JSON.stringify({ ...k, next, words: WORDS, days: { last: d, run: 4 } }); };
// What the strip stands on, and over: run in the page.
const STRIP = () => {
  const rib = document.querySelector('.sf-ribbon'), strip = document.querySelector('.sf-strip');
  if (!rib || +getComputedStyle(strip).opacity < 0.5) return { hidden: true };
  const R = rib.getBoundingClientRect();
  const shown = (e) => { const cs = getComputedStyle(e); return cs.display !== 'none' && cs.visibility !== 'hidden' && +cs.opacity > 0.05; };
  const content = (e) => { const g = document.createRange(); g.selectNodeContents(e); return g.getBoundingClientRect(); };
  const hit = (a, b) => a.width > 0 && b.width > 0 && a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
  const over = [];
  for (const [name, sel, how] of [['card', '.sf-abc.on', 'box'], ['stick', '.sf-stick', 'box'], ['buttons', '.sf-buttons', 'box'], ['pause', '.sf-pause', 'box'], ['fuel', '.sf-fuel.on', 'box'], ['hint', '#hint', 'content'], ['caption', '.sf-ear.on', 'content'], ['dial', '.sf-dial.afloat', 'box']]) {
    const e = document.querySelector(sel);
    if (e && shown(e) && hit(R, how === 'content' ? content(e) : e.getBoundingClientRect())) over.push(name);
  }
  const cell = rib.querySelector('b').getBoundingClientRect().width / 1.18;
  const rows = new Set([...rib.querySelectorAll('b')].map((b) => b.offsetTop)).size; // (offsetTop: a lit letter is scaled up, and would count as a row of its own)
  return { box: [R.left, R.top, R.right, R.bottom].map(Math.round), over, off: R.left < 0 || R.top < 0 || R.right > innerWidth || R.bottom > innerHeight, font: +cell.toFixed(1), rows };
};
const SIZES = { 'land-568': [568, 320, true], 'land-667': [667, 375, true], 'land-844': [844, 390, true], upright: [390, 844, true], 'desk-1280': [1280, 720, false], 'desk-2560': [2560, 1440, false] };
// (LOOK_ENGINE=webkit or firefox runs it in that engine instead of Chrome; Firefox at desk sizes only: the card is scaled with `zoom`, which the two need not treat alike)
const ENGINE = process.env.LOOK_ENGINE;
const browser = ENGINE === 'webkit' ? await webkit.launch({ headless: true }) : ENGINE === 'firefox' ? await firefox.launch({ headless: true }) : await chromium.launch({ channel: 'chrome', headless: true });
for (const [name, [w, h, touch]] of Object.entries(SIZES)) {
  if (process.argv[3] && !name.startsWith(process.argv[3])) continue;
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: touch ? 2 : 1, hasTouch: touch, ...(ENGINE === 'firefox' ? {} : { isMobile: touch }) });
  const page = await ctx.newPage();
  await page.goto(`${url}?q=0.35`);
  await page.waitForFunction(() => window.sunflower?.stats);
  const next = FROM ? await page.evaluate((id) => window.sunflower.alphabet.SEQUENCE.findIndex((x) => x.letter?.id === id), FROM) : 999;
  await page.evaluate((v) => localStorage.setItem('sf-abc', v), save(next));
  const errors = []; page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto(`${url}?q=0.35`);
  await page.waitForFunction(() => window.sunflower?.stats);
  await page.waitForTimeout(7000);
  await page.screenshot({ path: `${out}/${name}-title.png` });
  if (touch) await page.touchscreen.tap(w / 2, h / 2); else await page.mouse.click(w / 2, h / 2);
  await page.waitForTimeout(1200);
  const seen = {}, bad = [];
  let stripSeen = null;
  const checkStrip = async (state) => {
    const st = await page.evaluate(STRIP);
    if (st.hidden) { bad.push(`strip not up (${state})`); return; }
    stripSeen = st;
    if (st.off) bad.push(`STRIP OFF SCREEN (${state}) ${st.box}`);
    if (st.over.length) bad.push(`STRIP OVER ${st.over.join(', ')} (${state}) ${st.box}`);
    if (st.font < 11) bad.push(`STRIP LETTERS ${st.font} px, too small (${state})`);
  };
  await checkStrip('hint up');
  await page.evaluate(() => window.sunflower.notebook.say('Лелека білий · White stork', 0.4, 8));
  await page.waitForTimeout(600); await checkStrip('caption');
  await page.evaluate(() => { window.sunflower.tractor.state.fuel = 0.12; });
  await page.waitForTimeout(2500); await checkStrip('low fuel');
  await page.evaluate(() => { window.sunflower.tractor.state.fuel = 1; });
  if (!touch) { await page.keyboard.down('BracketRight'); await page.waitForTimeout(900); await checkStrip('clock wound'); await page.keyboard.up('BracketRight'); }
  for (let i = 0; i < (FROM ? 45 : 90); i++) {
    await page.evaluate(() => window.sunflower.alphabet.skip());
    await page.evaluate(() => new Promise((r) => { const s = window.sunflower.tractor.state; const t = setInterval(() => (s.speed = 3), 16); setTimeout(() => { clearInterval(t); r(); }, 450); }));
    const c = await page.evaluate(() => {
      const el = document.querySelector('.sf-abc.on'); if (!el) return null;
      const r = el.getBoundingClientRect(), zone = document.querySelector('.sf-stick-zone')?.getBoundingClientRect();
      const kind = el.querySelector('.slots') ? 'spell' + el.querySelectorAll('.slots b').length : el.querySelector('.hear') ? 'hear' : el.querySelector('.ask.word') ? 'match' : el.querySelector('[data-pick]') ? 'choice' : el.querySelector('table') ? 'word' + el.querySelectorAll('tr.w td').length : el.querySelector('.trap') ? 'trap' : 'letter';
      const blocked = [...el.querySelectorAll('button')].filter((b) => getComputedStyle(b).display !== 'none' && getComputedStyle(b).visibility !== 'hidden').filter((b) => { const q = b.getBoundingClientRect(); return !b.contains(document.elementFromPoint(q.x + q.width / 2, q.y + q.height / 2)); }).length;
      const spill = el.scrollWidth > el.clientWidth + 1 || [...el.children].filter((ch) => getComputedStyle(ch).position !== 'absolute').some((ch) => { const q = ch.getBoundingClientRect(); return q.left < r.left - 1 || q.right > r.right + 1; });
      const overStick = zone && getComputedStyle(document.querySelector('.sf-touch')).display !== 'none' && r.left < zone.right && r.bottom > zone.top && r.right > zone.left;
      return { kind, box: [r.left, r.top, r.right, r.bottom].map(Math.round), off: r.left < 0 || r.top < 0 || r.right > innerWidth || r.bottom > innerHeight, blocked, spill, overStick };
    });
    if (!c) continue;
    await checkStrip(`card ${c.kind}`);
    if (!seen[c.kind]) { seen[c.kind] = c; await page.waitForTimeout(3800); await page.screenshot({ path: `${out}/${name}-${c.kind}.png` }); }
    if (c.off || c.blocked || c.spill) bad.push(`${c.kind} box ${c.box}${c.off ? ' OFF SCREEN' : ''}${c.blocked ? ` ${c.blocked} BUTTONS BLOCKED` : ''}${c.spill ? ' SPILLS' : ''}${c.overStick ? ' over stick zone' : ''}`);
    // answer it, whatever it is, so the next can come
    for (let k = 0; k < 12; k++) await page.evaluate((k) => document.querySelectorAll('.sf-abc [data-pick]')[k % Math.max(1, document.querySelectorAll('.sf-abc [data-pick]').length)]?.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })), k);
    await page.waitForTimeout(150);
  }
  console.log(`${name}: strip ${stripSeen ? `[${stripSeen.box}] ${stripSeen.rows} row${stripSeen.rows > 1 ? 's' : ''}, letters ${stripSeen.font} px` : 'never seen'}; kinds ${Object.keys(seen).sort().map((k) => `${k}[${seen[k].box}]`).join(' ')}\n   ${[...new Set(bad)].join('\n   ') || 'all on screen, all buttons reached'}${errors.length ? '\n   errors ' + errors : ''}`);
  await ctx.close();
}
await browser.close();
