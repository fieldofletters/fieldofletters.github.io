// The field notebook.
//
// With the engine off, turn toward a voice and keep still: after a few seconds its page is
// written. Animals are entered when they are watched for a moment, engine or no engine. One
// page per species, whether it was heard, seen or both; pages are kept between visits.
import clips from './data/sounds.json';
import { ICON, sign, SIGN_CSS } from './icons.js';

// Ukrainian names are the titles of the species' articles in Ukrainian Wikipedia.
// (The meadow grasshopper has no article there, so it carries only the family word.)
const PAGES = [
  { id: 'skylark', kind: 'bird', en: 'Skylark', uk: 'Жайворонок польовий', latin: 'Alauda arvensis', sound: 'skylark', spots: ['skylark'] },
  { id: 'quail', kind: 'bird', en: 'Common quail', uk: 'Перепілка звичайна', latin: 'Coturnix coturnix', sound: 'quail' },
  { id: 'yellowhammer', kind: 'bird', en: 'Yellowhammer', uk: 'Вівсянка звичайна', latin: 'Emberiza citrinella', sound: 'yellowhammer' },
  { id: 'bunting', kind: 'bird', en: 'Corn bunting', uk: 'Просянка', latin: 'Emberiza calandra', sound: 'songbird' },
  { id: 'oriole', kind: 'bird', en: 'Golden oriole', uk: 'Вивільга звичайна', latin: 'Oriolus oriolus', sound: 'oriole' },
  { id: 'stork', kind: 'bird', en: 'White stork', uk: 'Лелека білий', latin: 'Ciconia ciconia', sound: 'stork', spots: ['stork-meadow', 'stork-soaring'] },
  { id: 'swallow', kind: 'bird', en: 'Barn swallow', uk: 'Ластівка сільська', latin: 'Hirundo rustica', spots: ['swallow'] },
  { id: 'corncrake', kind: 'bird', en: 'Corncrake', uk: 'Деркач лучний', latin: 'Crex crex', sound: 'corncrake' },
  { id: 'hare', kind: 'mammal', en: 'Brown hare', uk: 'Заєць сірий', latin: 'Lepus europaeus', spots: ['hare'] },
  { id: 'deer', kind: 'mammal', en: 'Roe deer', uk: 'Сарна європейська', latin: 'Capreolus capreolus', spots: ['roe-deer'] },
  { id: 'frog', kind: 'frog', en: 'Edible frog', uk: 'Жаба їстівна', latin: 'Pelophylax kl. esculentus', sound: 'frogs' },
  { id: 'grasshopper', kind: 'insect', en: 'Meadow grasshopper', uk: 'Коник', latin: 'Chorthippus parallelus', sound: 'grasshoppers' },
  { id: 'bushcricket', kind: 'insect', en: 'Great green bush-cricket', uk: 'Коник зелений', latin: 'Tettigonia viridissima', sound: 'bushcricket' },
  { id: 'bumblebee', kind: 'bee', en: 'Buff-tailed bumblebee', uk: 'Джміль земляний', latin: 'Bombus terrestris', spots: ['bumblebee'] },
  { id: 'honeybee', kind: 'bee', en: 'Honeybee', uk: 'Бджола медоносна', latin: 'Apis mellifera', spots: ['honeybee'] },
  { id: 'swallowtail', kind: 'butterfly', en: 'Swallowtail', uk: 'Махаон', latin: 'Papilio machaon', spots: ['swallowtail'] },
  { id: 'peacock', kind: 'butterfly', en: 'Peacock butterfly', uk: 'Павичеве око денне', latin: 'Aglais io', spots: ['peacock'] },
  { id: 'white', kind: 'butterfly', en: 'Small white', uk: 'Білан ріпаковий', latin: 'Pieris rapae', spots: ['small-white'] },
];
const available = new Set(clips.map((c) => c.id));
const bySound = new Map(PAGES.filter((p) => p.sound && available.has(p.sound)).map((p) => [p.sound, p]));
const bySpot = new Map(PAGES.flatMap((p) => (p.spots || []).map((s) => [s, p])));
const author = new Map(clips.map((c) => [c.id, c.author]));

// Small pen drawings, one per kind of animal.
const INK = {
  bird: '<path d="M4 15c4-1 7-3 9-7 1-2 3-3 5-2l4-1-3 3c0 4-3 8-8 9l-2 3M11 19l-1 3M13 8l-6-4" />',
  mammal: '<path d="M5 19c0-5 3-8 7-8 2 0 3 1 5 1l1-7 2 6c2 1 2 4 0 5l-2 1M9 19v3M15 18v4M12 11c-3-1-5 0-7 2" />',
  frog: '<path d="M3 17c2-5 6-8 10-8 4 0 7 2 8 5l-3 4H8l-3 2M9 9c0-2 3-2 3 0M14 9c0-2 3-2 3 0M8 18l-2 3h4" />',
  insect: '<path d="M4 16c4-4 9-5 14-4l3-3M18 12l3 2M7 16l-3 5M11 15l-1 6M14 14l5-8 2 9M4 16l-2-2" />',
  bee: '<path d="M8 14c0-3 2-5 5-5s5 2 5 5-2 5-5 5-5-2-5-5zM11 9v10M15 9v10M10 9C8 5 5 5 4 8M15 9c2-4 5-4 6-1M8 13l-4-1" />',
  butterfly: '<path d="M12 7v12M12 9C9 3 3 4 3 9c0 3 3 5 9 3M12 9c3-6 9-5 9 0 0 3-3 5-9 3M12 13c-4 0-6 3-5 6 2 2 4 0 5-3M12 13c4 0 6 3 5 6-2 2-4 0-5-3M12 7l-2-3M12 7l2-3" />',
};
const ink = (kind) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.15" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${INK[kind]}</svg>`;

const CSS = `
.sf-ear { zoom: var(--hud, 1); position: fixed; left: 0; right: 0; bottom: calc(3.4rem + env(safe-area-inset-bottom, 0px)); text-align: center; pointer-events: none; z-index: 1;
  color: #f7f0dc; font: italic 1rem/1.4 Georgia, 'Times New Roman', serif; text-shadow: 0 1px 8px rgba(0, 0, 0, 0.75); opacity: 0; transition: opacity 0.8s ease; padding: 0 1rem; }
.sf-ear.on { opacity: 1; }
.sf-ear .sf-sign { margin-right: 0.5rem; }
${SIGN_CSS}.sf-ear b { font-style: normal; font-weight: normal; letter-spacing: 0.02em; }
.sf-ear i { display: block; width: 7rem; height: 1px; margin: 0.45rem auto 0; background: rgba(247, 240, 220, 0.25); }
.sf-ear i::after { content: ''; display: block; height: 1px; width: var(--p, 0%); background: #f6c20a; }
@media (pointer: coarse) { .sf-ear { bottom: auto; top: calc(3.9rem + env(safe-area-inset-top, 0px)); } } /* (clear of the controls hint above it, which ends at 3.5rem) */
.sf-book { position: fixed; inset: 0; display: grid; place-items: center; z-index: 3; background: rgba(5, 7, 12, 0.45); opacity: 0; pointer-events: none; transition: opacity 0.35s ease; }
.sf-book.on { opacity: 1; pointer-events: auto; }
.sf-book .paper { box-sizing: border-box; width: min(64rem, 94vw); max-height: 92dvh; overflow: auto; padding: clamp(1rem, 3vh, 2rem) clamp(1rem, 3vw, 2.4rem);
  background: #f3ead2 linear-gradient(rgba(120, 100, 60, 0.07) 1px, transparent 1px) 0 2.1rem / 100% 1.55rem; color: #2c2a22; border-radius: 3px;
  box-shadow: 0 1.2rem 3rem rgba(0, 0, 0, 0.5), inset 0 0 4rem rgba(140, 110, 50, 0.16); font-family: Georgia, 'Times New Roman', serif; transform: rotate(-0.4deg); }
.sf-book h2 { margin: 0; font-weight: normal; font-size: 1.25rem; letter-spacing: 0.04em; display: flex; justify-content: space-between; align-items: baseline; gap: 1rem; }
.sf-book h2 small { font: 0.72rem ui-rounded, system-ui, sans-serif; letter-spacing: 0.12em; text-transform: uppercase; opacity: 0.6; }
.sf-book .lead { margin: 0.2rem 0 0.9rem; font-size: 0.86rem; font-style: italic; opacity: 0.75; }
.sf-book ul { list-style: none; margin: 0; padding: 0; display: grid; grid-template-columns: repeat(auto-fill, minmax(17rem, 1fr)); gap: 0.15rem 1.6rem; }
.sf-book li { display: grid; grid-template-columns: 2.1rem 1fr; gap: 0.6rem; align-items: start; min-height: 3.1rem; }
.sf-book li svg { width: 2rem; height: 2rem; color: #4a4332; margin-top: 0.1rem; }
.sf-book li .uk { font-size: 1.02rem; line-height: 1.25; }
.sf-book li .en { font: 0.72rem/1.3 ui-rounded, system-ui, sans-serif; opacity: 0.7; }
.sf-book li .en em { font-family: Georgia, serif; }
.sf-book li .note { font-size: 0.78rem; line-height: 1.3; font-style: italic; color: #5b4a22; }
.sf-book li.blank { opacity: 0.32; }
.sf-book li.blank .uk { letter-spacing: 0.3em; }
.sf-book li.new .uk { animation: sf-written 2.2s ease both; }
@keyframes sf-written { from { color: #b07d00; letter-spacing: 0.08em; } }
/* the alphabet's own pages come first: every letter in its order with its Latin under it once met (and what it is not, for the look-alikes),
   then the words read so far. On a phone a letter that is met, or a word, says itself when touched. */
.sf-book h3 { margin: 1.1rem 0 0; font-weight: normal; font-size: 1.25rem; letter-spacing: 0.04em; display: flex; justify-content: space-between; align-items: baseline; gap: 1rem; }
.sf-book h3 small { font: 0.72rem ui-rounded, system-ui, sans-serif; letter-spacing: 0.12em; text-transform: uppercase; opacity: 0.6; }
.sf-book .abc { display: grid; grid-template-columns: repeat(auto-fill, minmax(3.1rem, 1fr)); gap: 0.3rem; margin: 0.6rem 0 0; }
.sf-book .abc button { font: inherit; color: inherit; background: none; border: 1px solid rgba(60, 50, 30, 0.16); border-radius: 0.4rem; padding: 0.25rem 0.1rem 0.2rem; min-height: 3.1rem; display: grid; align-content: center; justify-items: center; gap: 0.05rem; -webkit-tap-highlight-color: transparent; }
.sf-book .abc b { font: 700 1.25rem/1.1 "Helvetica Neue", Arial, sans-serif; }
.sf-book .abc i { font: italic 0.86rem/1.1 Georgia, serif; color: #8a5d00; min-height: 0.95rem; }
.sf-book .abc i s { color: #a2371f; margin-left: 0.3em; text-decoration-thickness: 0.06em; }
.sf-book .abc button:not(.met) { opacity: 0.32; border-style: dashed; }
.sf-book .abc button.sure { background: rgba(246, 194, 10, 0.2); border-color: rgba(176, 125, 0, 0.5); }
.sf-book .abc button.met:active { background: rgba(246, 194, 10, 0.4); }
.sf-book .words { display: flex; flex-wrap: wrap; gap: 0.25rem 1.1rem; margin: 0.7rem 0 0; font-size: 1.02rem; line-height: 1.5; }
.sf-book .words span { white-space: nowrap; }
.sf-book .words i { opacity: 0.65; margin-left: 0.2em; }
.sf-book .paper.more { -webkit-mask-image: linear-gradient(#000 calc(100% - 4.5rem), transparent); mask-image: linear-gradient(#000 calc(100% - 4.5rem), transparent); }
.sf-book .shut { display: none; }
body:has(.sf-book.on) .sf-touch { visibility: hidden; } /* the driving controls would show through the foot of the page */
@media (pointer: coarse) {
  .sf-book h2 { position: sticky; top: calc(-1 * clamp(1rem, 3vh, 2rem)); margin: calc(-1 * clamp(1rem, 3vh, 2rem)) 0 0; padding: clamp(1rem, 3vh, 2rem) 2.6rem 0.3rem 0; background: #f3ead2; z-index: 1; }
  .sf-book .shut { display: grid; place-items: center; position: absolute; right: -0.7rem; top: 50%; width: 2.75rem; height: 2.75rem; margin-top: -1rem; font: 1.5rem/1 Georgia, serif; opacity: 0.6; }
}
.sf-book .close { margin: 0.9rem 0 0; font: 600 0.8rem/1 ui-rounded, system-ui, sans-serif; opacity: 0.6; text-align: right; }
.sf-book .close kbd { box-sizing: border-box; min-width: 1.75em; height: 1.75em; padding: 0 0.42em; display: inline-grid; place-items: center; font: inherit; border: 1px solid rgba(60, 50, 30, 0.5); border-bottom-width: 2px; border-radius: 0.36em; margin-right: 0.3em; }
.sf-book li.blank { min-height: 2.2rem; }
`;

const COMPASS = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'];
const HOLD_HEAR = 3.5; // seconds facing a voice before it is written down
const HOLD_SEE = 3.0;
const CONE = 0.42; // radians either side of where the camera looks, on the compass only

// letters, words, onSay: the alphabet's side of it (alphabet.js), asked for each time the book is opened.
export function createNotebook({ store, clockText, onWrite, letters = () => [], words = () => [], onSay }) {
  const style = document.createElement('style');
  style.textContent = CSS;
  document.head.appendChild(style);
  const ear = document.createElement('div');
  ear.className = 'sf-ear';
  const book = document.createElement('div');
  book.className = 'sf-book';
  book.innerHTML = '<div class="paper"></div>';
  document.body.append(ear, book);
  const paper = book.firstChild;

  let pages = {};
  try {
    pages = JSON.parse(store.get('sf-notebook') || '{}') || {};
  } catch {
    pages = {};
  }
  const save = () => store.set('sf-notebook', JSON.stringify(pages));
  let fresh = null;

  const render = () => {
    const total = PAGES.filter((p) => p.spots || bySound.has(p.sound)).length;
    const done = PAGES.filter((p) => pages[p.id]).length;
    const abc = letters(), read = words(), met = abc.filter((l) => l.state).length;
    paper.innerHTML = `<h2><span lang="uk">Абетка</span><small aria-label="${met} of ${abc.length} letters met">${met} / ${abc.length}</small><span class="shut" aria-hidden="true">×</span></h2>
      <div class="abc" lang="uk">${abc.map((l) => `<button class="${l.state ? 'met ' + l.state : ''}"${l.state && l.spoken ? ` data-say="${l.id}"` : ''}${l.state ? '' : ' disabled'}><b>${l.uk}${l.state ? ' ' + l.small : ''}</b><i lang="en">${l.state ? l.lat + (l.trap ? `<s>${l.trap}</s>` : '') : ''}</i></button>`).join('')}</div>
      ${read.length ? `<div class="words" lang="uk">${read.map((w) => `<span data-say="w-${w.word.toLowerCase()}">${w.word} <i lang="en">${w.picture}</i></span>`).join('')}</div>` : ''}
      <h3><span lang="uk">Польовий записник</span><small aria-label="${done} of ${total} written">${done} / ${total}</small></h3>
      <p class="lead">Field notebook. Switch the engine off, face a voice and keep still, and it is written here.</p>
      <ul>${PAGES.filter((p) => p.spots || bySound.has(p.sound)).map((p) => {
        const e = pages[p.id];
        if (!e) return `<li class="blank">${ink(p.kind)}<div><div class="uk" role="img" aria-label="Not yet met">· · ·</div></div></li>`;
        const notes = [];
        if (e.heard) notes.push(`heard ${e.heard.at}, ${e.heard.where}`);
        if (e.seen) notes.push(`seen ${e.seen.at}`);
        const credit = e.heard && author.get(p.sound) ? ` Recording: ${author.get(p.sound)}.` : '';
        return `<li class="${fresh === p.id ? 'new' : ''}">${ink(p.kind)}<div><div class="uk" lang="uk">${p.uk}</div><div class="en">${p.en} · <em>${p.latin}</em></div><div class="note">${notes.join('; ')}.${credit}</div></div></li>`;
      }).join('')}</ul>
      ${matchMedia('(pointer: coarse)').matches ? '' : '<p class="close" role="img" aria-label="N closes the notebook"><kbd>N</kbd> ×</p>'}`;
  };

  let open = false, openedAt = 0;
  const setOpen = (v) => {
    open = v;
    if (v) openedAt = performance.now();
    if (v) render();
    book.classList.toggle('on', v);
    if (v) {
      paper.scrollTop = 0;
      more();
    }
    if (!v) fresh = null;
  };
  // more pages below the fold: the foot of the paper fades out until the last of them is in view
  const more = () => paper.classList.toggle('more', paper.scrollTop + paper.clientHeight < paper.scrollHeight - 12);
  paper.addEventListener('scroll', more, { passive: true });
  book.addEventListener('click', (e) => {
    e.stopPropagation();
    if (performance.now() - openedAt < 500) return; // the tap that opened it also lands here
    const said = e.target.closest?.('[data-say]');
    if (said) return void onSay?.(said.dataset.say); // a letter touched says itself, and the book stays open
    if (e.target.closest?.('.abc, .words')) return; // (nor does a touch on a letter with nothing to say, or between two of them, shut it: that is a letter missed, not a wish to leave)
    setOpen(false);
  });

  // ---- the line at the foot of the screen
  let earText = '', earUntil = 0, wallNow = 0;
  const say = (html, progress = null, seconds = 0) => {
    if (html !== earText) {
      ear.innerHTML = html + (progress == null ? '' : '<i></i>');
      earText = html;
    }
    if (progress != null) ear.style.setProperty('--p', `${Math.round(progress * 100)}%`);
    ear.classList.toggle('on', !!html);
    if (seconds) earUntil = wallNow + seconds;
  };

  const write = (page, how, entry) => {
    const first = !pages[page.id];
    pages[page.id] = { ...(pages[page.id] || {}), [how]: entry };
    save();
    fresh = page.id;
    say(`${sign(`${how === 'heard' ? 'Heard' : 'Seen'}, and written in the notebook`, how === 'heard' ? ICON.ear : ICON.eye, ICON.then, ICON.book)} <b lang="uk">${page.uk}</b> · ${page.en}`, null, 6);
    onWrite?.(page, how, first);
    if (open) render();
  };

  const whereOf = (v, from) => {
    const dir = COMPASS[Math.round((((Math.atan2(v.x - from.x, -(v.z - from.z)) * 4) / Math.PI) + 8)) % 8];
    const m = v.distance < 30 ? 'close by' : `${Math.round(v.distance / 10) * 10} m off`;
    const place = { air: 'overhead', crop: 'in the crop', verge: 'in the grass', edge: 'at the wood edge', wood: 'in the wood', stream: 'by the stream' }[v.place] || '';
    return v.place === 'air' && v.distance < 120 ? `overhead, to the ${dir}` : `${place} to the ${dir}, ${m}`;
  };

  let target = null, held = 0, watch = null, watched = 0;
  const bearingOff = (camera, yaw, x, z) => {
    const a = Math.atan2(-(x - camera.position.x), -(z - camera.position.z)); // the yaw that would face it
    return Math.abs(Math.atan2(Math.sin(a - yaw), Math.cos(a - yaw)));
  };

  // listening: engine off and at rest. sounding: from fieldSound. yaw: where the camera looks.
  function update(dt, { camera, yaw, focus, listening, sounding, spots, hour, quietFor, speed = 0 }) {
    wallNow += dt;
    // ---- seen: anything watched for a moment, inside its own sighting distance
    let best = null;
    for (const s of spots) {
      const page = bySpot.get(s.id);
      if (!page || pages[page.id]?.seen || speed > 1.5) continue; // watching needs the tractor near enough still
      const d = camera.position.distanceTo(s.position);
      if (d > s.radius || bearingOff(camera, yaw, s.position.x, s.position.z) > CONE) continue;
      if (!best || d < best.d) best = { page, d };
    }
    if (best && watch === best.page) watched += dt;
    else {
      watch = best?.page || null;
      watched = 0;
    }
    if (watch && watched >= HOLD_SEE) {
      write(watch, 'seen', { at: clockText(hour) });
      watch = null;
    }

    // ---- heard: the loudest unwritten voice the camera is turned toward
    let pick = null;
    if (listening) {
      for (const v of sounding) {
        const page = bySound.get(v.id);
        if (!page || pages[page.id]?.heard || v.loud < 0.012) continue;
        // only a voice steeply overhead has no bearing to speak of; everything else must be faced
        const flat = Math.hypot(v.x - camera.position.x, v.z - camera.position.z);
        if (v.y - camera.position.y < flat && bearingOff(camera, yaw, v.x, v.z) > CONE) continue;
        if (!pick || v.loud > pick.v.loud) pick = { page, v };
      }
    }
    if (pick && target === pick.page) held += dt;
    else if (pick) {
      target = pick.page;
      held = 0;
    } else {
      held = Math.max(0, held - dt * 2); // a pause between phrases does not lose the place
      if (held === 0) target = null;
    }
    if (pick && held >= HOLD_HEAR) {
      write(pick.page, 'heard', { at: clockText(hour), where: whereOf(pick.v, focus) });
      target = null;
      held = 0;
    }

    if (wallNow < earUntil) return;
    if (listening && target) say(sign('Listening', ICON.ear), held / HOLD_HEAR);
    else if (listening && quietFor > 4 && quietFor < 14) say(sign('Turn toward a sound and keep still', ICON.look, ICON.then, ICON.ear));
    else say('');
  }

  // Left running with nobody at the wheel (see "Leaving it on" in main.js), the notebook still
  // takes down a voice now and then, without being turned toward it: the loudest one not yet
  // written, and no more than one a minute. Returns the page written, if one was.
  let since = 0;
  function overhear(sounding, { hour, focus, dt }) {
    since += dt;
    if (since < 60) return null;
    let pick = null;
    for (const v of sounding) {
      const page = bySound.get(v.id);
      if (!page || pages[page.id]?.heard || v.loud < 0.03) continue;
      if (!pick || v.loud > pick.v.loud) pick = { page, v };
    }
    if (!pick) return null;
    since = 0;
    write(pick.page, 'heard', { at: clockText(hour), where: whereOf(pick.v, focus) });
    return pick.page;
  }

  return { overhear, update, toggle: () => setOpen(!open), close: () => setOpen(false), get open() { return open; }, say, pages: () => pages, PAGES };
}
