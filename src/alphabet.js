// The alphabet, learnt on the drive.
//
// Nothing of it stands in the field: the place is left as it is. The lesson is a card laid over
// the picture, and it is the driving that turns its pages. Every so many metres driven the next
// one comes up: a Ukrainian letter with the Latin letter or letters that stand for its sound
// and its recording, in the order a reader of the Latin alphabet can best take them in (see
// LETTERS); and between the letters, words spelt only with letters already met, set out letter
// over letter, so that reading one is a matter of looking back at what was learnt and not of
// guessing. Stopped, nothing new comes: the field can be listened to in peace.
//
// How it is made to stick (each of these is a finding about memory, not a matter of taste):
//   asked, not shown again   a letter is shown once; after that it is asked for. Bringing a thing
//                            back to mind is what fixes it, far more than seeing it again.
//   spaced                   each letter comes back after 40 seconds, then 3 minutes, a quarter of
//                            an hour, a day, three, a week... (STEPS), the gap growing each time it
//                            is got right and starting over when it is not. The times are kept, so
//                            a new visit begins with what has fallen due.
//   old before new           what is due is asked before anything new is brought, and no new letter
//                            comes while four are still at their first two steps.
//   the Latin habit, head on the letters that look Latin and sound otherwise are always asked with
//                            the letter they are mistaken for among the choices: it is the habit of
//                            reading В as b that has to be worn down, and only meeting it does that.
//   the crutch taken away    the Latin letters under a word are shown only for letters not yet sure,
//                            and once a letter is past its first step it is asked by its sound (hear
//                            it, pick it) where there is a recording, and words are asked by their
//                            picture: letter to sound and word to meaning, with no Latin in between.
//   try first                a word comes up bare; its Latin letters and its English follow a few seconds
//                            later, so it is read before it is told.
//   made, not only picked    a word already read is also asked for the other way: its picture is shown
//                            and it is spelt from loose letters, one at a time. Making a word is
//                            harder than knowing it when seen, and holds better for it.
//   a little every day       the days in a row on which something was answered are counted and shown.
// There is no way to fail: a wrong choice greys out, the right one is shown, and the letter comes back sooner.
//
// Every letter is kept as a pair (Ukrainian, Latin), so that the same cards can one day be
// turned round to teach the Latin letters to a reader of Ukrainian.
import clips from './data/letters.json';

// The order of teaching, by what a reader of Latin letters has to do with each:
//   same    looks like a Latin letter and sounds like it: nothing to learn, and a first word within a minute
//   false   looks like a Latin letter and sounds like another: the ones that trip the reader up, so they
//           come early, few at a time, and come back oftenest in the questions
//   shape   a new shape for a sound the reader already has
//   sound   a new shape for a sound, or a pair of sounds, written with several letters in Latin
// uk: capital and small. lat: how the sound is written in Latin letters (the national transliteration,
// as at the start of a word). trap: the Latin letter it is mistaken for.
const L = (id, uk, lat, group, trap = '') => ({ id, uk, lat, group, trap });
export const LETTERS = [
  L('kh', 'Хх', 'kh', 'false', 'x'), L('r', 'Рр', 'r', 'false', 'p'), L('s', 'Сс', 's', 'false', 'c'),
  L('v', 'Вв', 'v', 'false', 'b'), L('n', 'Нн', 'n', 'false', 'h'), L('u', 'Уу', 'u', 'false', 'y'),
  L('b', 'Бб', 'b', 'shape'), L('d', 'Дд', 'd', 'shape'), L('h', 'Гг', 'h', 'shape', 'r'), L('g', 'Ґґ', 'g', 'shape', 'r'),
  L('z', 'Зз', 'z', 'shape', '3'), L('l', 'Лл', 'l', 'shape'), L('p', 'Пп', 'p', 'shape', 'n'), L('f', 'Фф', 'f', 'shape'),
  L('y', 'Ии', 'y', 'shape', 'n'), L('j', 'Йй', 'y', 'shape', 'n'),
  L('zh', 'Жж', 'zh', 'sound'), L('sh', 'Шш', 'sh', 'sound', 'w'), L('ch', 'Чч', 'ch', 'sound', '4'), L('shch', 'Щщ', 'shch', 'sound', 'w'), L('ts', 'Цц', 'ts', 'sound', 'u'),
  L('ya', 'Яя', 'ya', 'sound', 'r'), L('yu', 'Юю', 'yu', 'sound'), L('ye', 'Єє', 'ye', 'sound', 'e'), L('yi', 'Її', 'yi', 'sound', 'i'),
  L('soft', 'Ьь', 'ʼ', 'sound', 'b'), // the soft sign: no sound of its own, it softens the letter before it
  L('a', 'Аа', 'a', 'same'), L('o', 'Оо', 'o', 'same'), L('k', 'Кк', 'k', 'same'), L('m', 'Мм', 'm', 'same'), L('t', 'Тт', 't', 'same'),
  L('e', 'Ее', 'e', 'same'), L('i', 'Іі', 'i', 'same'),
];
const byUpper = new Map(LETTERS.map((l) => [l.uk[0], l]));
const bySmall = new Map(LETTERS.map((l) => [l.uk[1], l]));

// Words, each standing after the letter named: by then every letter in it has been passed.
// Where one can be, it is something that is in this field (the poppy in the verge, the tractor,
// the stork, the hare), and the last of them is the name the game opens with.
const WORDS = [
  ['t', 'мак', 'poppy'], ['t', 'так', 'yes'], ['i', 'кіт', 'cat'],
  ['r', 'вітер', 'wind'], ['r', 'трактор', 'tractor'], ['r', 'ранок', 'morning'],
  ['kh', 'сова', 'owl'], ['kh', 'хмара', 'cloud'], ['kh', 'трава', 'grass'],
  ['g', 'небо', 'sky'], ['g', 'дорога', 'road'], ['g', 'гора', 'mountain'],
  ['f', 'поле', 'field'], ['f', 'лелека', 'stork'],
  ['j', 'коник', 'grasshopper'], ['j', 'гай', 'grove'],
  ['ts', 'жаба', 'frog'], ['ts', 'жайворонок', 'skylark'], ['ts', 'сонце', 'sun'],
  ['soft', 'заєць', 'hare'], ['soft', 'перепілка', 'quail'], ['soft', 'Україна', 'Ukraine'], ['soft', 'соняшник', 'sunflower'], ['soft', 'соняшники', 'sunflowers'],
];

// The order the cards come in: each letter, and after it the words it completes.
// The cards, in order: a letter, then the words that letter has made readable. The letters that look and sound as in English
// ('same') are not taught: a learner who reads English has them (they begin as met, and are asked for once a day). A word comes
// as soon as the last of its letters has been taught; the few made only of letters already known are spread over the first cards.
const TAUGHT = LETTERS.filter((l) => l.group !== 'same');
const lastOf = (word) => Math.max(-1, ...[...word].map((ch) => TAUGHT.indexOf(byUpper.get(ch.toUpperCase()))));
const FREE = WORDS.filter((w) => lastOf(w[1]) < 0);
const placeOf = (w) => (lastOf(w[1]) < 0 ? 2 + FREE.indexOf(w) : lastOf(w[1]));
const SEQUENCE = TAUGHT.flatMap((letter, at) => [{ kind: 'letter', letter }, ...WORDS.filter((w) => placeOf(w) === at).map((w) => ({ kind: 'word', word: w[1], picture: w[2] }))]);
const FIRST = 25; // metres driven before the first card of a visit
const GAP = 45; // metres driven between one card going and the next coming
const STAY = 30; // metres a card stays up for, and never less than HOLD seconds
const HOLD = 6;
const SOON = 20; // metres to the next card after a question got right
const UNVEIL = 3.5; // seconds a word stands bare before its Latin letters and its English
// Seconds until a letter is asked again, by how many times running it has been got right.
const STEPS = [40, 180, 900, 86400, 3 * 86400, 7 * 86400, 16 * 86400, 35 * 86400];
const LOAD = 4; // letters still at their first two steps, at which no new letter is brought
const SURE = 3; // steps past which a letter needs no Latin under it

// ---- the card
const SPEAKER = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9.500v5h3.500L12 18.500v-13L7.500 9.500zM15.500 9a4.200 4.200 0 0 1 0 6M18 6.500a7.800 7.800 0 0 1 0 11"/></svg>';
const CSS = `
.sf-abc { zoom: var(--card, 1); position: fixed; left: calc(1.4rem + env(safe-area-inset-left, 0px)); top: 50%; transform: translateY(-50%) rotate(-0.6deg); z-index: 2; box-sizing: border-box; min-width: 11rem; max-width: min(26rem, 92vw);
  padding: 0.9rem 1.2rem 0.8rem; border-radius: 3px; background: #f3ead2; color: #2c2a22; box-shadow: 0 0.8rem 2rem rgba(0, 0, 0, 0.4), inset 0 0 3rem rgba(140, 110, 50, 0.14);
  font-family: Georgia, 'Times New Roman', serif; text-align: center; opacity: 0; pointer-events: none; translate: 0 0.7rem; transition: opacity 0.35s ease, translate 0.35s cubic-bezier(0.2, 0.7, 0.2, 1); }
.sf-abc.on { opacity: 1; pointer-events: auto; translate: 0 0; }
.sf-abc .uk { font: 700 4.2rem/1 "Helvetica Neue", Arial, sans-serif; letter-spacing: 0.06em; }
.sf-abc .is { margin-top: 0.35rem; font: italic 2rem/1.1 Georgia, serif; color: #8a5d00; }
.sf-abc .is::before { content: '≈ '; font-style: normal; opacity: 0.45; }
/* what it is not: the Latin letter it looks like. This is the line that has most to teach, so it is set as large as the line above it,
   in the same hand, and struck through thinly enough for the letter under the stroke still to be read */
.sf-abc .trap { margin-top: 0.25rem; font: italic 1.7rem/1.1 Georgia, serif; color: #a2371f; }
.sf-abc .trap s { text-decoration-thickness: 0.06em; text-decoration-color: rgba(162, 55, 31, 0.75); }
.sf-abc .trap::before { content: '≠ '; font-style: normal; opacity: 0.6; }
.sf-abc .picture { font: italic 1.55rem/1.2 Georgia, 'Times New Roman', serif; letter-spacing: 0.02em; }
.sf-abc table { margin: 0.3rem auto 0; border-collapse: collapse; }
.sf-abc td { padding: 0 0.22rem; text-align: center; }
.sf-abc tr.w td { font: 700 2rem/1.15 "Helvetica Neue", Arial, sans-serif; }
.sf-abc tr.l td { font: italic 1rem/1.2 Georgia, serif; color: #8a5d00; }
.sf-abc td.new { color: #a2371f; }
.sf-abc .ask { font: 700 4.2rem/1 "Helvetica Neue", Arial, sans-serif; }
.sf-abc .ask svg { width: 3.2rem; height: 3.2rem; }
.sf-abc button.hear { padding: 0.5rem 1.1rem; gap: 0.6rem; border-radius: 0.8rem; }
.sf-abc .opts { display: flex; justify-content: center; gap: 0.6rem; margin-top: 0.7rem; }
.sf-abc button { font: inherit; color: inherit; background: rgba(120, 100, 60, 0.1); border: 1px solid rgba(60, 50, 30, 0.35); border-radius: 0.5rem; padding: 0.4rem 0.75rem; min-width: 3.4rem; min-height: 2.9rem; cursor: pointer;
  display: inline-flex; align-items: center; justify-content: center; gap: 0.45rem; touch-action: none; -webkit-tap-highlight-color: transparent; transition: background 0.2s, border-color 0.2s; }
.sf-abc button b { font: 700 1.5rem/1 "Helvetica Neue", Arial, sans-serif; }
.sf-abc button i { font: italic 1.5rem/1 Georgia, serif; }
.sf-abc kbd { box-sizing: border-box; min-width: 1.5em; height: 1.5em; padding: 0 0.3em; display: inline-grid; place-items: center; font: 600 0.72rem/1 ui-rounded, system-ui, sans-serif; border: 1px solid rgba(60, 50, 30, 0.5); border-bottom-width: 2px; border-radius: 0.3em; opacity: 0.7; }
.sf-abc button.right { background: rgba(110, 170, 70, 0.35); border-color: #5f9a3a; }
.sf-abc button.wrong { background: rgba(200, 80, 50, 0.22); border-color: #b3452b; opacity: 0.6; animation: sf-no 0.3s ease; }
/* a press is answered at once: the right one swells and settles, a wrong one shakes its head, a letter set in its place drops in */
.sf-abc button.right { animation: sf-yes 0.4s cubic-bezier(0.3, 1.6, 0.5, 1); }
@keyframes sf-yes { 40% { scale: 1.14; } }
@keyframes sf-no { 25% { translate: -0.22rem 0; } 75% { translate: 0.22rem 0; } }
@keyframes sf-in { from { translate: 0 -0.5rem; opacity: 0; } }
.sf-abc .say { position: absolute; right: 0.35rem; top: 0.35rem; min-width: 2.75rem; min-height: 2.75rem; padding: 0; border: 0; background: none; opacity: 0.75; gap: 0.2rem; }
.sf-abc .say svg, .sf-abc .ask svg { fill: none; stroke: currentColor; stroke-width: 1.6; stroke-linecap: round; stroke-linejoin: round; }
.sf-abc .say svg { width: 1.5rem; height: 1.5rem; }
.sf-abc .count { margin-top: 0.55rem; height: 3px; background: rgba(60, 50, 30, 0.14); border-radius: 2px; }
.sf-abc .count { position: relative; }
.sf-abc .count i { position: absolute; left: 0; top: 0; height: 100%; width: var(--p, 0%); background: rgba(196, 144, 0, 0.45); border-radius: 2px; }
.sf-abc .count i.sure { background: #5f9a3a; }
/* how well the letter just answered is now held: a seed for each time running it has been got right (the waits between grow with them).
   It is shown when the answer is right the first time, the newest seed swelling as the choice did; its room is kept from the start, so the card does not jump. */
.sf-abc .steps { display: flex; justify-content: center; gap: 0.32rem; margin-top: 0.6rem; height: 0.5rem; }
.sf-abc .steps i { box-sizing: border-box; width: 0.5rem; height: 0.5rem; border-radius: 50%; border: 1px solid rgba(60, 50, 30, 0.38); }
.sf-abc .steps i.on { background: #c49000; border-color: #c49000; }
.sf-abc .steps i.now { animation: sf-yes 0.5s cubic-bezier(0.3, 1.6, 0.5, 1) 0.15s; }
.sf-abc .veil { visibility: hidden; }
.sf-abc .slots { display: flex; justify-content: center; gap: 0.3rem; margin: 0.2rem 0 0.1rem; }
.sf-abc .slots b { box-sizing: border-box; width: 2rem; height: 2.5rem; border-bottom: 2px solid rgba(60, 50, 30, 0.45); font: 700 1.9rem/2.3rem "Helvetica Neue", Arial, sans-serif; }
.sf-abc .slots b.in { border-color: #5f9a3a; }
.sf-abc .slots b.now { animation: sf-in 0.25s ease; }
.sf-abc .tiles { flex-wrap: wrap; gap: 0.4rem; }
.sf-abc .tiles button { min-width: 2.9rem; padding: 0.35rem 0.5rem; }
.sf-abc button.used { visibility: hidden; }
.sf-abc .days { position: absolute; left: 0.6rem; top: 0.45rem; font: 600 0.8rem/1 ui-rounded, system-ui, sans-serif; opacity: 0.75; }
.sf-abc .ask.word { font-size: 2.6rem; letter-spacing: 0.04em; }
.sf-abc .pic { font: italic 1.15rem/1.2 Georgia, 'Times New Roman', serif; }
@media (pointer: coarse) { .sf-abc kbd { display: none; } .sf-abc { left: 50%; top: calc(9.8rem + env(safe-area-inset-top, 0px)); transform: translateX(-50%) rotate(-0.6deg); padding: 0.6rem 1rem; } .sf-abc .uk, .sf-abc .ask { font-size: 3.2rem; } }
/* a phone held sideways: the left thumb is driving, so the card goes under the right one, in the sky beside the pause,
   clear of the tractor, the road and the part of the screen the stick answers to (touch.js: the left 45%)
   (and it is drawn smaller on a smaller phone, --card from main.js, so that the longest word and nine loose letters still fit beside the stick:
   its place and its greatest width are divided by that, to stay where they are on the glass) */
@media (pointer: coarse) and (orientation: landscape) { .sf-abc { left: auto; right: calc((5.6rem + env(safe-area-inset-right, 0px)) / var(--card, 1)); top: calc((0.6rem + env(safe-area-inset-top, 0px)) / var(--card, 1)); transform: rotate(-0.6deg); max-width: calc((55vw - 6rem) / var(--card, 1)); }
  .sf-abc .picture { font-size: 1.3rem; } .sf-abc .tiles { gap: 0.3rem; } }
/* The letters, always up: every letter of the alphabet in its order, dim until it is met, lit once it is, yellow once it is sure, and the one on the
   card now brightest. A thin line along its foot fills from the left as the metres are driven toward the next card, so that it can be seen that it is
   the driving that brings it (full while a card is up; empty, and filling again, when it goes). It stands where each screen is free: at a desk,
   at the top; on a phone held sideways, along the foot between the stick and the buttons; held upright, under the controls hint, where the card
   then stands lower. Dark behind, as the controls' ground is: left clear, the faint letters were lost over the flowers. */
.sf-strip { zoom: var(--hud, 1); position: fixed; left: 0; right: 0; top: calc((0.9rem + env(safe-area-inset-top, 0px)) / var(--hud, 1)); z-index: 1; display: flex; justify-content: center; pointer-events: none; opacity: 0; transition: opacity 0.5s ease; }
.sf-strip.on { opacity: 1; }
.sf-ribbon { --cols: 33; position: relative; box-sizing: border-box; max-width: 100%; padding: 0.32rem 0.85rem 0.6rem; border-radius: 1.2rem; background: rgba(20, 18, 10, 0.46); backdrop-filter: blur(4px); -webkit-backdrop-filter: blur(4px);
  color: #f7f0dc; font: 600 0.95rem/1.5 "Helvetica Neue", Arial, sans-serif; text-shadow: none; }
.sf-ribbon .letters { display: grid; grid-template-columns: repeat(var(--cols), 1.18em); justify-content: center; text-align: center; }
.sf-ribbon b { font-weight: inherit; opacity: 0.36; transition: opacity 0.5s ease, color 0.5s ease, text-shadow 0.5s ease, transform 0.5s ease; }
.sf-ribbon b.met { opacity: 1; }
.sf-ribbon b.sure { opacity: 1; color: #f6c20a; }
.sf-ribbon b.now { opacity: 1; color: #fff; text-shadow: 0 0 0.7em rgba(246, 194, 10, 0.95); transform: scale(1.22); }
.sf-ribbon b.lit { animation: sf-lit 0.9s ease-out; }
.sf-ribbon .bar { position: absolute; left: 0.85rem; right: 0.85rem; bottom: 0.28rem; height: 2px; border-radius: 1px; background: rgba(247, 240, 220, 0.16); overflow: hidden; }
.sf-ribbon .bar u { position: absolute; inset: 0; background: #f3ead2; transform-origin: left center; transform: scaleX(var(--p, 0)); transition: transform 0.25s linear; }
@keyframes sf-lit { 0% { transform: scale(1); } 35% { transform: scale(1.6); text-shadow: 0 0 0.9em rgba(246, 194, 10, 1); } 100% { transform: scale(1); } }
@media (max-width: 900px) { .sf-ribbon { --cols: 17; } }
@media (pointer: coarse) { .sf-strip { top: calc(9.8rem + env(safe-area-inset-top, 0px)); } .sf-ribbon { --cols: 17; font-size: 0.9rem; } }
@media (pointer: coarse) and (orientation: portrait) { .sf-abc { top: calc(13.9rem + env(safe-area-inset-top, 0px)); } }
@media (pointer: coarse) and (orientation: landscape) { .sf-strip { top: auto; bottom: calc(0.7rem + env(safe-area-inset-bottom, 0px)); left: calc(9rem + env(safe-area-inset-left, 0px)); right: calc(5.4rem + env(safe-area-inset-right, 0px)); } .sf-ribbon { --cols: 33; font-size: 0.82rem; } }
@media (pointer: coarse) and (orientation: landscape) and (max-width: 800px) { .sf-ribbon { --cols: 17; font-size: 0.9rem; } }
body:has(.sf-book.on) .sf-strip { visibility: hidden; }
body:has(.sf-book.on) .sf-abc { visibility: hidden; }
@media (prefers-reduced-motion: reduce) { .sf-strip, .sf-ribbon b, .sf-ribbon .bar u { transition: none; } .sf-ribbon b.lit { animation: none; } .sf-abc { transition: none; translate: none; } .sf-abc button.right, .sf-abc button.wrong, .sf-abc .slots b.now, .sf-abc .steps i.now { animation: none; } }
`;

// What is said goes round the master limiter (audio.js), so these are what is heard. SPEECH: the loudness every clip is
// played at (LUFS); its loud part comes out where the limiter used to leave it, 11-15 dB over the drive, and no peak is bent.
// UNDER: how much of everything else is let through while something is said: the 6 dB the limiter used to take.
const SPEECH = -21, UNDER = 0.5;
// How much of the tractor is let through (1 is the engine as it was recorded). Driving, it took the whole of the hearing and a
// letter could not be made out over it: so it is kept under the lesson always, lower while a card is up, and nearly gone while a voice speaks.
const ENGINE = { driving: 0.5, card: 0.28, spoken: 0.08 };
// ...and below 90 Hz (the engine's firing note and its body, which a voice does not need and a speaker can give), where it is turned down far less
// (the tractor's bus is split there: audio.js). The same three states.
const BASS = { driving: 1.4, card: 1.1, spoken: 0.8 };
const pickFrom = (arr) => arr[Math.floor(Math.random() * arr.length)];
const shuffle = (arr) => arr.map((v) => [Math.random(), v]).sort((a, b) => a[0] - b[0]).map((p) => p[1]);

// traced(letter): true for a letter that is learnt by mowing it (tracing.js) and so is not brought by card.
export function createAlphabet({ store, getAudio, traced = () => false, gated = false }) {
  const style = document.createElement('style');
  style.textContent = CSS;
  document.head.appendChild(style);
  const card = document.createElement('div');
  card.className = 'sf-abc';
  card.setAttribute('lang', 'uk');
  card.setAttribute('aria-live', 'polite'); // (a card coming up is read out, where the screen is read and not seen)
  document.body.appendChild(card);
  // The letters, always up (see the styles above). `litId`: the letter on the card now. `dirty`: something known has changed since they were drawn.
  const strip = document.createElement('div');
  strip.className = 'sf-strip';
  strip.innerHTML = '<div class="sf-ribbon" lang="uk" role="img"><div class="letters"></div><i class="bar"><u></u></i></div>';
  document.body.appendChild(strip);
  const ribbon = strip.firstChild, cells = ribbon.querySelector('.letters');
  let litId = null, dirty = true, stripOn = false, barAt = -1;
  // (the bar is written to the page only when it has moved a two-hundredth: it moves that much in a tenth of a second at a walking pace)
  const fill = (share) => {
    const p = Math.round(Math.min(1, Math.max(0, share)) * 200) / 200;
    if (p !== barAt) ribbon.style.setProperty('--p', (barAt = p));
  };
  const showStrip = (on) => { if (on !== stripOn) strip.classList.toggle('on', (stripOn = on)); };

  // what has been met, and how well each letter is known (0 new .. 4 sure)
  // (and `next`: how far along SEQUENCE the cards have come)
  let known = {};
  try { known = JSON.parse(store.get('sf-abc') || '{}') || {}; } catch { known = {}; }
  const seenWords = Array.isArray(known.words) ? known.words.filter((w) => WORDS.some((x) => x[1] === w)) : [];
  // the letters that are English already begin as known well, and come back for a day later, not a quarter of an hour
  for (const l of LETTERS) if (l.group === 'same' && !known[l.id]) known[l.id] = { box: SURE, due: Date.now() / 1000 + STEPS[SURE] };
  // (how far the cards have come is read from what is known, so that progress made in an older order is not lost)
  let next = SEQUENCE.findIndex((item) => (item.kind === 'letter' ? !known[item.letter.id] : !seenWords.includes(item.word)));
  if (next < 0) next = SEQUENCE.length;
  // the days in a row on which something was answered: { last: 'YYYY-MM-DD', run }
  const days = known.days && typeof known.days.run === 'number' ? known.days : { last: '', run: 0 };
  delete known.next;
  delete known.words;
  delete known.days;
  const save = () => { dirty = true; store.set('sf-abc', JSON.stringify({ ...known, next, words: seenWords, days })); };
  const dayOf = (ms) => new Date(ms).toLocaleDateString('sv'); // (the local date, as 2026-07-20)
  const countDay = () => {
    const today = dayOf(Date.now());
    if (days.last === today) return;
    days.run = days.last === dayOf(Date.now() - 86400e3) ? days.run + 1 : 1;
    days.last = today;
  };
  // (the run as it stands today: it holds if something was answered today or yesterday, and is over if not,
  // though the count kept is not put back to nothing until the next answer)
  const streak = () => (days.last === dayOf(Date.now()) || days.last === dayOf(Date.now() - 86400e3) ? days.run : 0);
  const met = () => LETTERS.filter((l) => known[l.id]);
  const now = () => Date.now() / 1000;
  const box = (l) => known[l.id]?.box || 0;
  // those fallen due, the longest overdue first (and of two, the look-alike)
  const due = () => met().filter((l) => (known[l.id].due || 0) <= now()).sort((a, b) => (known[a.id].due || 0) - (known[b.id].due || 0) || (b.group === 'false') - (a.group === 'false'));
  const learning = () => met().filter((l) => box(l) < 2).length;

  // ---- the recordings: fetched when first wanted, played at one loudness, clear of the engine
  // One voice says everything (scripts/speak-letters.py): every letter's name and every word has its clip.
  const clipOf = new Map(clips.map((c) => [c.id, c]));
  const buffers = new Map();
  const wordId = (word) => `w-${word.toLowerCase()}`;
  // under: how much of the tractor is let through just now, a voice apart. Set once a frame (update); sent only when it changes.
  // (spokenUntil: a voice is speaking till then, and the change waits for it to finish)
  let under = null, spokenUntil = 0, speaking = null;
  // state: 'driving', 'card' or 'spoken': how far the tractor is turned down, in each of its two bands
  const keepUnder = (state) => {
    const audio = getAudio();
    if (!audio || state === under) return;
    under = state;
    const t = audio.ctx.currentTime, { tractorMid, tractorBass } = audio.soundscape;
    for (const [g, table] of [[tractorMid.gain, ENGINE], [tractorBass.gain, BASS]]) {
      g.cancelScheduledValues(t);
      if (t < spokenUntil) { g.setTargetAtTime(table.spoken, t, 0.03); g.setTargetAtTime(table[state], spokenUntil, 0.3); }
      else g.setTargetAtTime(table[state], t, 0.25);
    }
  };
  // (after: seconds to wait first, so that it does not speak over the pencil)
  function say(what, after = 0) {
    const audio = getAudio(), clip = clipOf.get(what), id = what;
    if (!audio || !clip) return;
    const { ctx } = audio, { speech, under: rest, tractorMid, tractorBass } = audio.soundscape;
    if (!buffers.has(id)) buffers.set(id, fetch(`${import.meta.env.BASE_URL}sounds/abc/${clip.file}`).then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(`HTTP ${r.status}`)))).then((b) => ctx.decodeAudioData(b)));
    buffers.get(id).then((buffer) => {
      if (ctx.state !== 'running') return;
      const src = ctx.createBufferSource(), g = ctx.createGain(), t = ctx.currentTime + 0.05 + after;
      src.buffer = buffer;
      g.gain.value = Math.min(4, Math.pow(10, (SPEECH - (clip.lufs ?? -21)) / 20));
      src.connect(g).connect(speech);
      // one voice at a time: what was being said, or was about to be, gives way over 20 ms as this begins
      // (the speaker pressed twice, or a quick right answer while the question is still sounding: nothing holds two at once)
      if (speaking) {
        speaking.g.gain.setValueAtTime(speaking.g.gain.value, t - 0.02);
        speaking.g.gain.linearRampToValueAtTime(0, t);
        speaking.src.stop(t + 0.01);
      }
      speaking = { src, g };
      src.onended = () => { if (speaking?.src === src) speaking = null; };
      // the engine all but goes while it is said, and comes back after to where the card has it; the rest steps back a little
      spokenUntil = t + buffer.duration + 0.1;
      for (const [p, down, back] of [[tractorMid.gain, ENGINE.spoken, ENGINE[under || 'card']], [tractorBass.gain, BASS.spoken, BASS[under || 'card']], [rest.gain, UNDER, 1]]) {
        p.cancelScheduledValues(t);
        p.setTargetAtTime(down, t - 0.04, 0.03);
        p.setTargetAtTime(back, spokenUntil, 0.3);
      }
      src.start(t);
    }, (e) => console.warn('letter recording not loaded:', e.message));
  }

  // ---- what the card shows
  let at = null, question = null, answered = 0;
  const speakerButton = (id) => `<button class="say" data-say="${id}" aria-label="Hear it again">${SPEAKER}<kbd>R</kbd></button>`;
  const share = (n) => `${Math.round((n / LETTERS.length) * 100)}%`;
  const progress = () => `${streak() > 1 ? `<div class="days" role="img" aria-label="${streak()} days in a row">${streak()} days</div>` : ''}<div class="count" role="img" aria-label="${met().length} of ${LETTERS.length} letters met, ${met().filter((l) => box(l) >= SURE).length} sure"><i style="--p:${share(met().length)}"></i><i class="sure" style="--p:${share(met().filter((l) => box(l) >= SURE).length)}"></i></div>`;
  const showLetter = (letter) => {
    const first = !known[letter.id];
    // (a letter that looks and sounds as in Latin starts a step on: there is less of it to learn)
    if (first) { const b = letter.group === 'same' ? 1 : 0; known[letter.id] = { box: b, due: now() + STEPS[b] }; save(); }
    card.innerHTML = `${speakerButton(letter.id)}<div class="uk">${letter.uk[0]} ${letter.uk[1]}</div><div class="is" lang="en">${letter.lat}</div>${letter.trap && letter.group === 'false' ? `<div class="trap" lang="en"><s>${letter.trap}</s></div>` : ''}${progress()}`;
    say(letter.id);
  };
  // A word: bare at first, to be read; then (unveil) the Latin letters under those not yet sure, and the picture.
  const showWord = (item, bare = true) => {
    const cells = [...item.word].map((ch) => {
      const l = bySmall.get(ch) || byUpper.get(ch);
      return { ch, lat: l && box(l) < SURE ? l.lat : '', fresh: l && box(l) < 2 && l.group !== 'same' };
    });
    card.innerHTML = `<div class="picture${bare ? ' veil' : ''}" lang="en">${item.picture}</div><table><tr class="w">${cells.map((c) => `<td class="${c.fresh ? 'new' : ''}">${c.ch}</td>`).join('')}</tr><tr class="l${bare ? ' veil' : ''}" lang="en">${cells.map((c) => `<td>${c.lat || '&nbsp;'}</td>`).join('')}</tr></table>${progress()}`;
  };
  // (and it is said as it is unveiled: read first, then heard)
  const unveil = () => {
    const veiled = card.querySelectorAll('.veil');
    if (!veiled.length) return false;
    veiled.forEach((el) => el.classList.remove('veil'));
    if (at?.kind === 'word') say(wordId(at.word));
    return true;
  };

  // ---- the questions
  // About a letter. New to it: see it, pick its sound in Latin letters (the letter it is mistaken for
  // always among them). Past its first step, and where there is a recording: hear it, pick it.
  const askLetter = (letter) => {
    const pool = met();
    if (pool.length < 3) return null;
    const hear = box(letter) >= 1 && Math.random() < 0.65;
    let options;
    if (hear) {
      const others = shuffle(pool.filter((l) => l !== letter)).sort((a, b) => (b.group === letter.group) - (a.group === letter.group)).slice(0, 2);
      options = shuffle([letter, ...others]).map((l) => ({ text: `<b>${l.uk[0]}</b>`, right: l === letter }));
    } else {
      const wrong = new Set(letter.trap && letter.trap !== letter.lat ? [letter.trap] : []);
      for (const l of shuffle(pool)) if (wrong.size < 2 && l.lat !== letter.lat) wrong.add(l.lat);
      options = shuffle([{ text: `<i lang="en">${letter.lat}</i>`, right: true }, ...[...wrong].slice(0, 2).map((w) => ({ text: `<i lang="en">${w}</i>`, right: false }))]);
    }
    return { letter, hear, options };
  };
  // About a word already read: which of three English words is it? (Word to meaning, and no Latin anywhere.)
  const askWord = () => {
    const seen = WORDS.filter((w) => seenWords.includes(w[1]));
    const [, word, picture] = pickFrom(seen);
    const others = [...new Set(shuffle(seen).map((w) => w[2]).filter((p) => p !== picture))].slice(0, 2);
    if (others.length < 2) return null;
    return { word, picture, options: shuffle([{ text: `<span class="pic" lang="en">${picture}</span>`, right: true }, ...others.map((p) => ({ text: `<span class="pic" lang="en">${p}</span>`, right: false }))]) };
  };
  // About a word already read, the other way: here is its English, spell it from these letters.
  // (A couple of letters that do not belong are among them. Words of up to seven letters: there are nine keys.)
  const askSpell = () => {
    const seen = WORDS.filter((w) => seenWords.includes(w[1]) && [...w[1]].length <= 7);
    if (!seen.length) return null;
    const [, word, picture] = pickFrom(seen);
    const letters = [...word.toLowerCase()];
    const extra = shuffle(met().map((l) => l.uk[1]).filter((ch) => !letters.includes(ch))).slice(0, Math.min(2, 9 - letters.length));
    return { spell: true, word, picture, letters, filled: 0, tiles: shuffle([...letters, ...extra]).map((ch) => ({ ch, used: false })) };
  };
  const showSpell = () => {
    const q = question;
    card.innerHTML = `<div class="picture" lang="en">${q.picture}</div><div class="slots">${q.letters.map((ch, i) => `<b class="${i < q.filled ? 'in' : ''}${i === q.filled - 1 ? ' now' : ''}">${i < q.filled ? ch : '&nbsp;'}</b>`).join('')}</div><div class="opts tiles">${q.tiles.map((t, i) => `<button data-pick="${i}" class="${t.used ? 'used' : ''}"><kbd>${i + 1}</kbd><b>${t.ch}</b></button>`).join('')}</div>`;
  };
  const pickTile = (i) => {
    const q = question, tile = q.tiles[i];
    if (!tile || tile.used) return;
    if (tile.ch !== q.letters[q.filled]) {
      // not the next letter: it says so and nothing more
      const b = card.querySelectorAll('[data-pick]')[i];
      b.classList.add('wrong');
      setTimeout(() => b.classList.remove('wrong'), 450);
      getAudio()?.chime('rub');
      return;
    }
    tile.used = true;
    q.filled++;
    showSpell();
    getAudio()?.chime('pencil');
    if (q.filled < q.letters.length) return;
    q.done = true;
    answered = 0.9;
    countDay();
    save();
    say(wordId(q.word), 0.3); // spelt: it is said
  };
  const showQuestion = () => {
    const q = question;
    if (q.spell) return showSpell();
    // (a letter asked by its sound: the speaker is the question, so it is the thing to press to hear it again, and the only one)
    const prompt = q.word ? `<div class="ask word">${q.word}</div>` : q.hear ? `<button class="ask hear" data-say="${q.letter.id}" aria-label="Hear it again">${SPEAKER}<kbd>R</kbd></button>` : `<div class="ask">${q.letter.uk[0]}</div>`;
    card.innerHTML = `${prompt}<div class="opts">${q.options.map((o, i) => `<button data-pick="${i}"><kbd>${i + 1}</kbd>${o.text}</button>`).join('')}</div>${q.letter ? `<div class="steps veil" aria-hidden="true">${'<i></i>'.repeat(STEPS.length - 1)}</div>` : ''}`;
    if (q.hear) say(q.letter.id);
  };
  let again = 0;
  const pick = (i) => {
    const q = question;
    if (!q || q.done) return;
    if (q.spell) return pickTile(i);
    if (!q.options[i]) return;
    const right = q.options[i].right;
    if (q.letter && !q.tried) {
      // right the first time: a step on, and a longer wait. Wrong: back to the first step, and soon.
      const k = known[q.letter.id];
      k.box = right ? Math.min(STEPS.length - 1, (k.box || 0) + 1) : 0;
      k.due = now() + STEPS[k.box];
      q.missed = !right;
      save();
    }
    q.tried = true;
    card.querySelectorAll('[data-pick]')[i].classList.add(right ? 'right' : 'wrong');
    if (!right) {
      getAudio()?.chime('rub');
      // (asked by its sound and missed: it is said again after the rubber, for the next try is a guess without it)
      if (q.hear) { clearTimeout(again); again = setTimeout(() => question === q && !q.done && say(q.letter.id), 450); }
      return;
    }
    q.done = true;
    answered = 1.2; // seconds the answer stays up
    countDay();
    save();
    if (q.letter && !q.missed) {
      const row = card.querySelector('.steps'), n = known[q.letter.id].box;
      [...row.children].forEach((dot, i) => { dot.classList.toggle('on', i < n); dot.classList.toggle('now', i === n - 1); });
      row.classList.remove('veil');
    }
    // An answer has two sounds and no others: the pencil for right, the rubber for wrong. Then what was asked about is said.
    getAudio()?.chime('pencil');
    say(q.letter ? q.letter.id : wordId(q.word), 0.3);
  };
  card.addEventListener('pointerdown', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    e.preventDefault();
    e.stopPropagation();
    if (b.dataset.pick) pick(+b.dataset.pick);
    if (b.dataset.say) say(b.dataset.say);
  });

  // ---- the pages turning
  // at: the card now up. gone: metres driven since it came (or, with none up, since the last went).
  let gone = GAP - FIRST, held = 0, shown = false, lastAsked = null, lastPractice = false;
  // With `gated`, a new letter is not brought by the road but gone to: places.js calls arrive(n) at a place, and n letters (and the words
  // they make readable) follow one on another, a few metres apart; between places only what is known is asked.
  let credit = 0, lesson = false;
  const gap = () => (lesson ? 8 : GAP), stay = () => (lesson ? 8 : STAY);
  const show = (on) => { shown = on; card.classList.toggle('on', on); };
  const open = (item) => {
    at = item;
    gone = held = 0;
    question = item.kind === 'ask' ? item.q : null;
    if (question) showQuestion();
    else if (item.kind === 'letter') showLetter(item.letter);
    else showWord(item);
    show(true);
  };
  const close = (soon = 0) => {
    at = question = null;
    gone = soon ? GAP - soon : 0;
    show(false);
  };
  // What comes next: what is due; else something new, if there is room for it; else practice.
  const bring = (item) => {
    next++;
    if (item.kind === 'letter') credit--;
    else if (!seenWords.includes(item.word)) seenWords.push(item.word);
    save();
    // (the lesson ends with the last thing it brought: the letters it came for, and the words that follow them)
    if (credit <= 0 && SEQUENCE[next]?.kind !== 'word') lesson = false;
    return item;
  };
  const following = () => {
    if (lesson) {
      const item = SEQUENCE[next];
      if (item && (item.kind === 'word' || credit > 0)) return bring(item);
      lesson = false;
    }
    const d = due();
    // (not the letter just asked, if another is due: one that keeps being missed should not be all there is)
    if (d.length) { const q = askLetter((lastAsked = d.find((l) => l !== lastAsked) || d[0])); if (q) return { kind: 'ask', q }; }
    const item = SEQUENCE[next];
    // (now and then, with nothing due, a word already read is practised before anything new: three kinds of card in turn)
    if (seenWords.length >= 2 && !lastPractice && Math.random() < 0.4) { const q = Math.random() < 0.5 ? askSpell() : seenWords.length >= 3 ? askWord() : askSpell(); if (q) { lastPractice = true; return { kind: 'ask', q }; } }
    lastPractice = false;
    if (item && item.kind === 'letter' && traced(item.letter)) {
      // this one is waiting in the meadow to be mown: nothing new comes by card until it is, only practice
    } else if (item && (item.kind === 'word' || (!gated && (learning() < LOAD || met().length < 3)))) {
      next++;
      if (item.kind === 'word' && !seenWords.includes(item.word)) seenWords.push(item.word);
      save();
      return item;
    }
    const practice = () => { const q = seenWords.length >= 3 && Math.random() < 0.5 ? askWord() : askSpell() || (seenWords.length >= 3 ? askWord() : null); return q ? { kind: 'ask', q } : null; };
    if (Math.random() < 0.7) { const p = practice(); if (p) return p; }
    // nothing due and no room for a new letter: the least sure one, ahead of its time
    const least = met().sort((a, b) => box(a) - box(b) || (known[a.id].due || 0) - (known[b.id].due || 0))[0];
    const q = least && askLetter(least);
    return q ? { kind: 'ask', q } : null;
  };

  // Once a frame. state: the tractor's. still: nothing is to be shown (paused, or not begun).
  function update(dt, state, still) {
    if (still) { if (shown) show(false); showStrip(false); return; }
    showStrip(true);
    keepUnder(at ? 'card' : 'driving');
    if (at && !shown) show(true); // back from a pause: the card that was up is up again
    gone += Math.abs(state.speed) * dt;
    // the letter on the card is lit, and the letters are drawn again when one has been met or has grown surer
    const lit = at && (at.kind === 'letter' ? at.letter : at.kind === 'ask' ? at.q.letter : null);
    if (dirty || (lit ? lit.id : null) !== litId) { litId = lit ? lit.id : null; dirty = false; paintStrip(); }
    // the bar: full while a card is up; empty while nothing can come (the next letter is one to be mown, and there are not yet three met to ask about)
    fill(at ? 1 : pending() && met().length < 3 ? 0 : gone / gap());
    if (!at) {
      if (gone >= gap()) { const item = following(); if (item) open(item); else gone = 0; }
      return;
    }
    held += dt;
    if (question) {
      // a question waits to be answered, however far is driven
      if (!question.done || (answered -= dt) > 0) return;
      const q = question;
      question = null;
      gone = held = 0;
      if (q.missed) { at = { kind: 'letter', letter: q.letter }; showLetter(q.letter); } // missed: it is shown again, as at first
      else if (q.word) { at = { kind: 'word', word: q.word, picture: q.picture }; showWord(at, false); }
      else close(SOON);
      return;
    }
    if (at.kind === 'word' && held >= UNVEIL) unveil();
    if (gone >= stay() && held >= HOLD) close();
  }

  // 1, 2, 3 answer a question; R says the letter again. Returns true if the key was taken.
  function key(code) {
    if (!at || !shown) return false;
    if (question && !question.done && /^(Digit|Numpad)[1-9]$/.test(code)) { pick(+code.slice(-1) - 1); return true; }
    if (code === 'KeyR') {
      const id = question ? (question.hear ? question.letter.id : null) : at.kind === 'letter' ? at.letter.id : null;
      if (id) say(id);
      if (at.kind === 'word' && !unveil()) say(wordId(at.word)); // (already unveiled: R says it again)
      return true;
    }
    return false;
  }

  // For tracing.js. pending: the letter next to be learnt, if it is one that is mown. learn: it has been.
  const pending = () => { const item = SEQUENCE[next]; return item && item.kind === 'letter' && traced(item.letter) && !known[item.letter.id] ? item.letter : null; };
  const learn = (letter) => {
    if (SEQUENCE[next]?.letter === letter) next++;
    open({ kind: 'letter', letter });
  };
  // For the title and pause screen: the whole alphabet in its own order, and how far each letter has come
  // ('' not yet met, 'met', 'sure': past the step at which it needs no Latin under it).
  const ORDER = 'АБВГҐДЕЄЖЗИІЇЙКЛМНОПРСТУФХЦЧШЩЬЮЯ';
  const overview = () => [...ORDER].map((ch) => { const l = byUpper.get(ch); return { uk: ch, small: l.uk[1], id: l.id, lat: l.lat, trap: l.group === 'false' ? l.trap : '', spoken: true, state: !known[l.id] ? '' : box(l) >= SURE ? 'sure' : 'met' }; });
  // The letters as markup, for the strip and for the row on the title and pause screen alike (main.js): a letter's state is its class.
  const markup = () => overview().map((l) => `<b class="${l.state}">${l.uk}</b>`).join('');
  const RANK = { '': 0, met: 1, sure: 2 };
  const paintStrip = () => {
    const rows = overview();
    if (!cells.children.length) cells.innerHTML = markup();
    rows.forEach((l, i) => {
      const b = cells.children[i], was = b.dataset.s;
      const gained = was !== undefined && RANK[l.state] > RANK[was];
      b.dataset.s = l.state;
      b.className = `${l.state}${l.id === litId ? ' now' : ''}${gained ? ' lit' : ''}`.trim();
    });
    const met = rows.filter((l) => l.state).length;
    ribbon.setAttribute('aria-label', `${met} of ${rows.length} letters met`);
  };
  // (and for the notebook: the words read so far, each with its picture)
  const words = () => WORDS.filter((w) => seenWords.includes(w[1])).map(([, word, picture]) => ({ word, picture }));
  // (skip: for trying it out from the console, the next card at once)
  paintStrip();
  // At a place: n new letters are earned, and the first is shown now, whatever was on the card.
  const arrive = (n) => {
    credit = n;
    lesson = true;
    at = question = null;
    const item = following();
    if (item) open(item); else show(false);
  };
  const taught = () => TAUGHT.filter((l) => known[l.id]).length;
  return { arrive, taught, get lessoning() { return lesson; }, overview, markup, words, say, streak, pending, learn, update, key, close, skip: () => { close(); gone = GAP; }, SEQUENCE, STEPS, due, get open() { return !!at; }, get next() { return next; }, known: () => known };
}
