// The alphabet, learnt along the track.
//
// White boards on stakes stand in the verge, one Ukrainian letter each, in the order a reader of
// the Latin alphabet can best take them in (see GROUPS). Stop beside one and its card comes up:
// the letter, the Latin letter or letters that stand for its sound, and its recording. Between
// them stand word boards: a word spelt only with letters already passed, set out letter over
// letter, so that reading it is a matter of looking back at what was learnt and not of guessing.
// A word board first asks one thing about a letter met before; there is no way to fail it.
//
// What is true to the place and what is not: fields in Ukraine do carry boards on stakes (seed
// firms mark their trial plots so), but none carries the alphabet. These are the game's own.
//
// Every letter is kept as a pair (Ukrainian, Latin), so that the same boards can one day be
// turned round to teach the Latin letters to a reader of Ukrainian.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import clips from './data/letters.json';
import { TRACK_HALF, VERGE_HALF } from './world.js';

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
  L('a', 'Аа', 'a', 'same'), L('o', 'Оо', 'o', 'same'), L('k', 'Кк', 'k', 'same'), L('m', 'Мм', 'm', 'same'), L('t', 'Тт', 't', 'same'),
  L('e', 'Ее', 'e', 'same'), L('i', 'Іі', 'i', 'same'),
  L('v', 'Вв', 'v', 'false', 'b'), L('n', 'Нн', 'n', 'false', 'h'), L('r', 'Рр', 'r', 'false', 'p'),
  L('s', 'Сс', 's', 'false', 'c'), L('u', 'Уу', 'u', 'false', 'y'), L('kh', 'Хх', 'kh', 'false', 'x'),
  L('b', 'Бб', 'b', 'shape'), L('d', 'Дд', 'd', 'shape'), L('h', 'Гг', 'h', 'shape', 'r'), L('g', 'Ґґ', 'g', 'shape', 'r'),
  L('z', 'Зз', 'z', 'shape', '3'), L('l', 'Лл', 'l', 'shape'), L('p', 'Пп', 'p', 'shape', 'n'), L('f', 'Фф', 'f', 'shape'),
  L('y', 'Ии', 'y', 'shape', 'n'), L('j', 'Йй', 'y', 'shape', 'n'),
  L('zh', 'Жж', 'zh', 'sound'), L('sh', 'Шш', 'sh', 'sound', 'w'), L('ch', 'Чч', 'ch', 'sound', '4'), L('shch', 'Щщ', 'shch', 'sound', 'w'), L('ts', 'Цц', 'ts', 'sound', 'u'),
  L('ya', 'Яя', 'ya', 'sound', 'r'), L('yu', 'Юю', 'yu', 'sound'), L('ye', 'Єє', 'ye', 'sound', 'e'), L('yi', 'Її', 'yi', 'sound', 'i'),
  L('soft', 'Ьь', 'ʼ', 'sound', 'b'), // the soft sign: no sound of its own, it softens the letter before it
];
const byUpper = new Map(LETTERS.map((l) => [l.uk[0], l]));
const bySmall = new Map(LETTERS.map((l) => [l.uk[1], l]));

// Words, each standing after the letter named: by then every letter in it has been passed.
// Where one can be, it is something that is in this field (the poppy in the verge, the tractor,
// the stork, the hare), and the last of them is the name the game opens with.
const WORDS = [
  ['t', 'мак', '🌺'], ['t', 'так', '✅'], ['i', 'кіт', '🐈'],
  ['r', 'вітер', '🌬️'], ['r', 'трактор', '🚜'], ['r', 'ранок', '🌅'],
  ['kh', 'сова', '🦉'], ['kh', 'хмара', '☁️'], ['kh', 'трава', '🌿'],
  ['g', 'небо', '🌤️'], ['g', 'дорога', '🛣️'], ['g', 'гора', '⛰️'],
  ['f', 'поле', '🌾'], ['f', 'лелека', '🦢'],
  ['j', 'коник', '🦗'], ['j', 'гай', '🌳'],
  ['ts', 'жаба', '🐸'], ['ts', 'жайворонок', '🐦'], ['ts', 'сонце', '🌞'],
  ['soft', 'заєць', '🐇'], ['soft', 'перепілка', '🐤'], ['soft', 'Україна', '🇺🇦'], ['soft', 'соняшник', '🌻'], ['soft', 'соняшники', '🌻'],
];

// Where they stand: westward from where the drive begins, in one file, letters on the north side
// of the track and words on the south, each word after the last letter it needs. (The whole of
// it has to fit between the start and the west end of the track: 33 letters and 24 words in 380 m.)
const FIRST_X = 34, LETTER_STEP = 9, WORD_STEP = 5, SIDE = (TRACK_HALF + VERGE_HALF) / 2 + 0.15;
function layOut() {
  const posts = [];
  let x = FIRST_X;
  for (const letter of LETTERS) {
    posts.push({ kind: 'letter', letter, x, z: -SIDE });
    x -= LETTER_STEP;
    for (const w of WORDS.filter((w) => w[0] === letter.id)) {
      posts.push({ kind: 'word', word: w[1], picture: w[2], x: x + (LETTER_STEP - WORD_STEP), z: SIDE });
      x -= WORD_STEP;
    }
  }
  return posts;
}

// ---- the boards
const GLYPH = 128, WORD_W = 512, WORD_H = 64, SHEET_W = 2048, SHEET_H = 1024;
function paint(posts) {
  const cv = document.createElement('canvas');
  cv.width = SHEET_W;
  cv.height = SHEET_H;
  const c = cv.getContext('2d');
  c.fillStyle = '#ece7da';
  c.fillRect(0, 0, SHEET_W, SHEET_H);
  // paint a little weathered, as a board is that has stood out a summer
  for (let i = 0; i < 2600; i++) {
    c.fillStyle = `rgba(${i % 2 ? '120,110,90' : '255,255,250'},${0.02 + Math.random() * 0.05})`;
    c.fillRect(Math.random() * SHEET_W, Math.random() * SHEET_H, 2 + Math.random() * 26, 1 + Math.random() * 3);
  }
  c.fillStyle = '#1d1b18';
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  let li = 0, wi = 0;
  for (const p of posts) {
    if (p.kind === 'letter') {
      const x = (li % 8) * GLYPH, y = Math.floor(li / 8) * GLYPH;
      c.font = `700 ${GLYPH * 0.62}px "Helvetica Neue", Arial, sans-serif`;
      c.fillText(`${p.letter.uk[0]}${p.letter.uk[1]}`, x + GLYPH / 2, y + GLYPH * 0.54, GLYPH * 0.9);
      p.uv = [x / SHEET_W, y / SHEET_H, (x + GLYPH) / SHEET_W, (y + GLYPH) / SHEET_H];
      li++;
    } else {
      const x = 1024 + (wi % 2) * WORD_W, y = Math.floor(wi / 2) * WORD_H;
      c.font = `700 ${WORD_H * 0.74}px "Helvetica Neue", Arial, sans-serif`;
      c.fillText(p.word.toUpperCase(), x + WORD_W / 2, y + WORD_H * 0.55, WORD_W * 0.92);
      p.uv = [x / SHEET_W, y / SHEET_H, (x + WORD_W) / SHEET_W, (y + WORD_H) / SHEET_H];
      wi++;
    }
  }
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

function build(posts, heightAt) {
  const sheet = paint(posts); // (first: it says where on the sheet each board's lettering is)
  const faces = [], wood = [];
  for (const p of posts) {
    const w = p.kind === 'letter' ? 0.5 : 1.6, h = p.kind === 'letter' ? 0.5 : 0.2;
    const top = p.kind === 'letter' ? 1.35 : 1.0; // under the flower heads behind it, and clear of the grass
    const y = heightAt(p.x, p.z);
    // two faces back to back, square to the track, so the board reads from either way along it
    for (const s of [1, -1]) {
      const g = new THREE.PlaneGeometry(w, h);
      const [u0, v0, u1, v1] = p.uv;
      g.setAttribute('uv', new THREE.Float32BufferAttribute([u0, 1 - v0, u1, 1 - v0, u0, 1 - v1, u1, 1 - v1], 2));
      g.rotateY((s * Math.PI) / 2);
      g.translate(p.x + s * 0.012, y + top - h / 2, p.z);
      faces.push(g);
    }
    const legs = p.kind === 'letter' ? [0] : [-0.62, 0.62];
    for (const dz of legs) {
      const st = new THREE.BoxGeometry(0.02, top, 0.045);
      st.translate(p.x, y + top / 2 - 0.02, p.z + dz);
      wood.push(st);
    }
  }
  const group = new THREE.Group();
  group.name = 'alphabet';
  const boards = new THREE.Mesh(mergeGeometries(faces), new THREE.MeshLambertMaterial({ map: sheet }));
  const stakes = new THREE.Mesh(mergeGeometries(wood), new THREE.MeshLambertMaterial({ color: '#8a7a62' }));
  boards.castShadow = stakes.castShadow = boards.receiveShadow = stakes.receiveShadow = true;
  group.add(boards, stakes);
  return group;
}

// ---- the card
const SPEAKER = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9.500v5h3.500L12 18.500v-13L7.500 9.500zM15.500 9a4.200 4.200 0 0 1 0 6M18 6.500a7.800 7.800 0 0 1 0 11"/></svg>';
const CSS = `
.sf-abc { position: fixed; left: calc(1.4rem + env(safe-area-inset-left, 0px)); top: 50%; transform: translateY(-50%) rotate(-0.6deg); z-index: 1; box-sizing: border-box; min-width: 11rem; max-width: min(26rem, 92vw);
  padding: 0.9rem 1.2rem 0.8rem; border-radius: 3px; background: #f3ead2; color: #2c2a22; box-shadow: 0 0.8rem 2rem rgba(0, 0, 0, 0.4), inset 0 0 3rem rgba(140, 110, 50, 0.14);
  font-family: Georgia, 'Times New Roman', serif; text-align: center; opacity: 0; pointer-events: none; transition: opacity 0.35s ease; }
.sf-abc.on { opacity: 1; pointer-events: auto; }
.sf-abc .uk { font: 700 4.2rem/1 "Helvetica Neue", Arial, sans-serif; letter-spacing: 0.06em; }
.sf-abc .is { margin-top: 0.35rem; font: italic 2rem/1.1 Georgia, serif; color: #8a5d00; }
.sf-abc .is::before { content: '≈ '; font-style: normal; opacity: 0.45; }
.sf-abc .trap { margin-top: 0.3rem; font: 600 1rem/1 ui-rounded, system-ui, sans-serif; color: #a2371f; }
.sf-abc .trap s { text-decoration-thickness: 2px; }
.sf-abc .trap::before { content: '≠ '; }
.sf-abc .picture { font-size: 2.6rem; line-height: 1.1; }
.sf-abc table { margin: 0.3rem auto 0; border-collapse: collapse; }
.sf-abc td { padding: 0 0.22rem; text-align: center; }
.sf-abc tr.w td { font: 700 2rem/1.15 "Helvetica Neue", Arial, sans-serif; }
.sf-abc tr.l td { font: italic 1rem/1.2 Georgia, serif; color: #8a5d00; }
.sf-abc td.new { color: #a2371f; }
.sf-abc .ask { font: 700 4.2rem/1 "Helvetica Neue", Arial, sans-serif; }
.sf-abc .ask svg { width: 3.2rem; height: 3.2rem; }
.sf-abc .opts { display: flex; justify-content: center; gap: 0.6rem; margin-top: 0.7rem; }
.sf-abc button { font: inherit; color: inherit; background: rgba(120, 100, 60, 0.1); border: 1px solid rgba(60, 50, 30, 0.35); border-radius: 0.5rem; padding: 0.4rem 0.75rem; min-width: 3.4rem; min-height: 2.9rem; cursor: pointer;
  display: inline-flex; align-items: center; justify-content: center; gap: 0.45rem; touch-action: none; -webkit-tap-highlight-color: transparent; transition: background 0.2s, border-color 0.2s; }
.sf-abc button b { font: 700 1.5rem/1 "Helvetica Neue", Arial, sans-serif; }
.sf-abc button i { font: italic 1.5rem/1 Georgia, serif; }
.sf-abc kbd { box-sizing: border-box; min-width: 1.5em; height: 1.5em; padding: 0 0.3em; display: inline-grid; place-items: center; font: 600 0.72rem/1 ui-rounded, system-ui, sans-serif; border: 1px solid rgba(60, 50, 30, 0.5); border-bottom-width: 2px; border-radius: 0.3em; opacity: 0.7; }
.sf-abc button.right { background: rgba(110, 170, 70, 0.35); border-color: #5f9a3a; }
.sf-abc button.wrong { background: rgba(200, 80, 50, 0.22); border-color: #b3452b; opacity: 0.6; }
.sf-abc .say { position: absolute; right: 0.35rem; top: 0.35rem; min-width: 2.75rem; min-height: 2.75rem; padding: 0; border: 0; background: none; opacity: 0.75; }
.sf-abc .say svg, .sf-abc .ask svg { fill: none; stroke: currentColor; stroke-width: 1.6; stroke-linecap: round; stroke-linejoin: round; }
.sf-abc .say svg { width: 1.5rem; height: 1.5rem; }
.sf-abc .say.mute { display: none; }
.sf-abc .count { margin-top: 0.55rem; height: 3px; background: rgba(60, 50, 30, 0.14); border-radius: 2px; }
.sf-abc .count i { display: block; height: 100%; width: var(--p, 0%); background: #c49000; border-radius: 2px; }
@media (pointer: coarse) { .sf-abc kbd { display: none; } .sf-abc { left: 50%; top: calc(9.8rem + env(safe-area-inset-top, 0px)); transform: translateX(-50%) rotate(-0.6deg); padding: 0.6rem 1rem; } .sf-abc .uk, .sf-abc .ask { font-size: 3.2rem; } }
@media (pointer: coarse) and (orientation: landscape) { .sf-abc { top: calc(4.6rem + env(safe-area-inset-top, 0px)); } }
body:has(.sf-book.on) .sf-abc { visibility: hidden; }
@media (prefers-reduced-motion: reduce) { .sf-abc { transition: none; } }
`;

const REACH = 2.6; // metres along the track within which a board is the one stopped at
const SPEECH = -20; // LUFS the recordings are played at: 6 dB over the birds, and the tractor is turned down under them
const pickFrom = (arr) => arr[Math.floor(Math.random() * arr.length)];
const shuffle = (arr) => arr.map((v) => [Math.random(), v]).sort((a, b) => a[0] - b[0]).map((p) => p[1]);

export function createAlphabet(scene, { heightAt, store, getAudio }) {
  const posts = layOut();
  scene.add(build(posts, heightAt));

  const style = document.createElement('style');
  style.textContent = CSS;
  document.head.appendChild(style);
  const card = document.createElement('div');
  card.className = 'sf-abc';
  card.setAttribute('lang', 'uk');
  document.body.appendChild(card);

  // what has been met, and how well each letter is known (0 new .. 4 sure)
  let known = {};
  try { known = JSON.parse(store.get('sf-abc') || '{}') || {}; } catch { known = {}; }
  const save = () => store.set('sf-abc', JSON.stringify(known));
  const met = () => LETTERS.filter((l) => known[l.id]);

  // ---- the recordings: fetched when first wanted, played at one loudness, clear of the engine
  const clipOf = new Map(clips.map((c) => [c.id, c]));
  const buffers = new Map();
  const hasClip = (id) => clipOf.has(id);
  function say(id) {
    const audio = getAudio(), clip = clipOf.get(id);
    if (!audio || !clip) return;
    const { ctx } = audio, { master, tractor } = audio.soundscape;
    if (!buffers.has(id)) buffers.set(id, fetch(`${import.meta.env.BASE_URL}sounds/abc/${clip.file}`).then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(`HTTP ${r.status}`)))).then((b) => ctx.decodeAudioData(b)));
    buffers.get(id).then((buffer) => {
      if (ctx.state !== 'running') return;
      const src = ctx.createBufferSource(), g = ctx.createGain(), t = ctx.currentTime + 0.05;
      src.buffer = buffer;
      g.gain.value = Math.min(4, Math.pow(10, (SPEECH - (clip.lufs ?? -23)) / 20));
      src.connect(g).connect(master);
      // the engine is turned down while the letter is said, and comes back after
      tractor.gain.cancelScheduledValues(t);
      tractor.gain.setTargetAtTime(0.3, t, 0.08);
      tractor.gain.setTargetAtTime(1, t + buffer.duration + 0.1, 0.3);
      src.start(t);
    }, (e) => console.warn('letter recording not loaded:', e.message));
  }

  // ---- what the card shows
  let at = null, question = null, answered = 0;
  const speakerButton = (id) => `<button class="say${hasClip(id) ? '' : ' mute'}" data-say="${id}" aria-label="Hear it again">${SPEAKER}</button>`;
  const progress = () => `<div class="count" role="img" aria-label="${met().length} of ${LETTERS.length} letters met"><i style="--p:${Math.round((met().length / LETTERS.length) * 100)}%"></i></div>`;
  const showLetter = (letter) => {
    const first = !known[letter.id];
    if (first) { known[letter.id] = { box: 0 }; save(); }
    card.innerHTML = `${speakerButton(letter.id)}<div class="uk">${letter.uk[0]} ${letter.uk[1]}</div><div class="is" lang="en">${letter.lat}</div>${letter.trap && letter.group === 'false' ? `<div class="trap" lang="en"><s>${letter.trap}</s></div>` : ''}${progress()}`;
    say(letter.id);
  };
  const showWord = (post) => {
    const cells = [...post.word].map((ch) => {
      const l = bySmall.get(ch) || byUpper.get(ch);
      return { ch, lat: l ? l.lat : '', fresh: l && (known[l.id]?.box ?? 0) < 2 && l.group !== 'same' };
    });
    card.innerHTML = `<div class="picture" aria-hidden="true">${post.picture}</div><table><tr class="w">${cells.map((c) => `<td class="${c.fresh ? 'new' : ''}">${c.ch}</td>`).join('')}</tr><tr class="l" lang="en">${cells.map((c) => `<td>${c.lat}</td>`).join('')}</tr></table>${progress()}`;
  };
  // One question, about a letter already met: the least sure first, and the look-alikes before the rest.
  const ask = () => {
    const pool = met();
    if (pool.length < 3) return null;
    const weight = (l) => (known[l.id].box || 0) * 2 + (l.group === 'false' ? 0 : 1) + Math.random();
    const letter = pool.slice().sort((a, b) => weight(a) - weight(b))[0];
    const hear = hasClip(letter.id) && Math.random() < 0.5;
    let options;
    if (hear) {
      // hear it, pick the letter: among letters met, those that share its trap or its group first
      const others = shuffle(pool.filter((l) => l !== letter)).sort((a, b) => (b.group === letter.group) - (a.group === letter.group)).slice(0, 2);
      options = shuffle([letter, ...others]).map((l) => ({ text: `<b>${l.uk[0]}</b>`, right: l === letter }));
    } else {
      // see it, pick its sound: the Latin letter it is mistaken for is always among the choices
      const wrong = new Set(letter.trap && letter.trap !== letter.lat ? [letter.trap] : []);
      for (const l of shuffle(pool)) if (wrong.size < 2 && l.lat !== letter.lat) wrong.add(l.lat);
      options = shuffle([{ text: `<i lang="en">${letter.lat}</i>`, right: true }, ...[...wrong].slice(0, 2).map((w) => ({ text: `<i lang="en">${w}</i>`, right: false }))]);
    }
    return { letter, hear, options };
  };
  const showQuestion = () => {
    const q = question;
    card.innerHTML = `${q.hear ? speakerButton(q.letter.id) : ''}<div class="ask">${q.hear ? SPEAKER : q.letter.uk[0]}</div><div class="opts">${q.options.map((o, i) => `<button data-pick="${i}"><kbd>${i + 1}</kbd>${o.text}</button>`).join('')}</div>`;
    if (q.hear) say(q.letter.id);
  };
  const pick = (i) => {
    const q = question;
    if (!q || q.done || !q.options[i]) return;
    const right = q.options[i].right, k = known[q.letter.id];
    // (right the first time, it is surer; wrong, it comes back sooner. Nothing else happens.)
    if (!q.tried) k.box = right ? Math.min(4, (k.box || 0) + 1) : 0;
    q.tried = true;
    save();
    const buttons = card.querySelectorAll('[data-pick]');
    buttons[i].classList.add(right ? 'right' : 'wrong');
    if (!right) return;
    q.done = true;
    answered = 1.4; // seconds the answer stays up before the board's own card
    say(q.letter.id);
  };
  card.addEventListener('pointerdown', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    e.preventDefault();
    e.stopPropagation();
    if (b.dataset.pick) pick(+b.dataset.pick);
    if (b.dataset.say) say(b.dataset.say);
  });

  const open = (post) => {
    at = post;
    question = post.kind === 'word' ? ask() : null;
    if (question) showQuestion();
    else if (post.kind === 'letter') showLetter(post.letter);
    else showWord(post);
    card.classList.add('on');
  };
  const close = () => {
    at = question = null;
    card.classList.remove('on');
  };

  // Once a frame. state: the tractor's. still: nothing is to be shown (paused, or not begun).
  function update(dt, state, still) {
    if (still) return at && close();
    if (question?.done && (answered -= dt) <= 0) {
      question = null;
      showWord(at);
    }
    let near = null;
    if (Math.abs(state.speed) < 0.6 && Math.abs(state.z) < 4) {
      let best = REACH;
      for (const p of posts) {
        const d = Math.abs(p.x - state.x);
        if (d < best) { best = d; near = p; }
      }
    }
    if (near && near !== at) open(near);
    else if (!near && at && (Math.abs(state.speed) > 1.2 || Math.abs(at.x - state.x) > REACH + 1.5)) close();
  }

  // 1, 2, 3 answer a question; R says the letter again. Returns true if the key was taken.
  function key(code) {
    if (!at) return false;
    if (question && !question.done && /^(Digit|Numpad)[1-3]$/.test(code)) { pick(+code.slice(-1) - 1); return true; }
    if (code === 'KeyR') { const id = question ? (question.hear ? question.letter.id : null) : at.kind === 'letter' ? at.letter.id : null; if (id) say(id); return true; }
    return false;
  }

  return { update, key, close, posts, get open() { return !!at; }, known: () => known };
}
