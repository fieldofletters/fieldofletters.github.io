"""Speaks the alphabet and its words in one voice, with HolosTTS (MIT), as the repair-kit project does.

Writes public/sounds/abc/<id>.mp3 for every letter (its name, as the alphabet is recited: а, бе, ве ...)
and every word of src/alphabet.js, with CREDITS.md, and src/data/letters.json, which the game reads.
Needs an Apple-silicon Mac, ffmpeg, and a Python environment with:

    pip install holos-tts-mlx soundfile \
        git+https://github.com/patriotyk/ukrainian-word-stress.git \
        git+https://github.com/patriotyk/ipa-uk.git

and voices.npz from https://huggingface.co/datasets/Morkon/holos-voices-uk-cc0 (per its documentation,
CC0-1.0 voices cloned from Mozilla Common Voice recordings). HolosTTS's own preset voices are not used:
its author says they were taken without their owners' consent.

The voice in the game is a contributor's own, modelled from his recording with his consent and kept
outside this repository:

    python scripts/speak-letters.py --voices voices.npz --own his-voice.npz --voice "My voice" \
        --filter "equalizer=f=3200:t=q:w=0.9:g=3"

Without --own the clips are made in a male voice from the pack. --out DIR writes the clips and the list
there instead, to look at a trial without touching the game's.

Said alone, a letter's name comes out of the model blurred: one short low vowel, with the consonant gone
(ес, ша and ща were all but the same sound). The model was taught on sentences. So each name, and each
word, is said as the last thing in a phrase, after a word and a pause ("Літера: ша!"), and cut out of it.
The cut is made where the audio is in fact quietest: the model's own timing of its symbols is up to
150 ms away from the sound. Then the cut is checked against what was asked for: a name that opens with a
hiss has to open with one, and with nothing voiced before it (after some pauses the model murmurs); one
that ends on a voiceless consonant has to end on it. If it fails, the next lead-in word is tried; if all
fail, nothing is written for it. Two names fail them all, це and ща, and are taken from the end of a word
(BORROWED). Spoken slower than its natural pace the model dulls ш and murmurs more, so it is not slowed.
Stress is pinned by hand below (+ after the stressed vowel), not left to the stress marker.
"""
import argparse
import json
import os
import re
import subprocess
import sys
import tempfile
from unicodedata import normalize

import numpy as np
import soundfile as sf
from holos_mlx import HolosTTS
from ipa_uk import ipa
from ukrainian_word_stress import Stressifier

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
VOICE = "Чоловічий баритон · молодий · дзвінкий"  # (from the pack, if no voice of one's own is given)
# The phrasings a thing is said at the end of, in the order they are tried: each lead-in word with a colon,
# which makes the cleanest pause, then each with three dots, which make a deeper one (before щ the hiss
# starts at once) at the risk of a murmur in it. What the model does after a pause differs from word to
# word, so there are several: the first whose cut passes describe() is kept.
LEADS = ["Лі+тера", "Сло+во", "Бу+ква", "Да+лі", "О+тже", "Тепе+р"]
PHRASES = [lead + ": {}!" for lead in LEADS] + [lead + "… {}!" for lead in LEADS]
# After a pause the model will not open on ц or щ: the hiss is missing, or voiced (ща came out a жа in every
# phrasing). Inside a word it says both properly. So those two names are the last syllable of a word that
# ends in them, cut where the vowel before ends.
BORROWED = {"це+": ["лице+", "яйце+"], "ща+": ["пло+ща", "плаща+"]}
PAD_BEFORE, PAD_AFTER = 0.02, 0.08
LOUDNESS, PEAK = -19.0, -3.0  # every clip at one loudness (LUFS), and none nearer full scale than this (dB)
DEEP = 30.0  # a pause has to be this far under the loudest of what follows it (dB) for a cut to be made in it
VOICELESS, HISSING = set("пткфсшщчцх"), set("сшщчц")

# id (as in src/alphabet.js), the letter, and its name as it is said (+ after the stressed vowel: left to the stress marker,
# ґе and є came out unmarked, and were said weak and short)
LETTERS = [
    ("a", "Аа", "а+"), ("b", "Бб", "бе+"), ("v", "Вв", "ве+"), ("h", "Гг", "ге+"), ("g", "Ґґ", "ґе+"), ("d", "Дд", "де+"),
    ("e", "Ее", "е+"), ("ye", "Єє", "є+"), ("zh", "Жж", "же+"), ("z", "Зз", "зе+"), ("y", "Ии", "и+"), ("i", "Іі", "і+"),
    ("yi", "Її", "ї+"), ("j", "Йй", "йо+т"), ("k", "Кк", "ка+"), ("l", "Лл", "е+л"), ("m", "Мм", "е+м"), ("n", "Нн", "е+н"),
    ("o", "Оо", "о+"), ("p", "Пп", "пе+"), ("r", "Рр", "е+р"), ("s", "Сс", "е+с"), ("t", "Тт", "те+"), ("u", "Уу", "у+"),
    ("f", "Фф", "е+ф"), ("kh", "Хх", "ха+"), ("ts", "Цц", "це+"), ("ch", "Чч", "че+"), ("sh", "Шш", "ша+"), ("shch", "Щщ", "ща+"),
    ("soft", "Ьь", "м'яки+й зна+к"), ("yu", "Юю", "ю+"), ("ya", "Яя", "я+"),
]
# the words of src/alphabet.js, stress pinned
WORDS = ["ма+к", "та+к", "кі+т", "ві+тер", "тра+ктор", "ра+нок", "сова+", "хма+ра", "трава+", "не+бо", "доро+га", "гора+",
         "по+ле", "леле+ка", "ко+ник", "га+й", "жа+ба", "жа+йворонок", "со+нце", "за+єць", "перепі+лка", "Украї+на",
         "со+няшник", "со+няшники"]

HOP, WIN = 0.010, 0.040  # the audio is looked at 10 ms at a time, through a 40 ms window


def frames(audio, sr):
    """Per 10 ms: level in dB under the loudest; the share of the energy above 1.8 kHz (a hiss) and of
    that under 1 kHz (the voice); and how periodic it is (0 to 1: the voice is periodic, a hiss is not)."""
    x, hop, win = audio.astype(np.float64), int(HOP * sr), int(WIN * sr)
    n = max(0, (len(x) - win) // hop + 1)
    w, fr = np.hanning(win), np.fft.rfftfreq(win, 1 / sr)
    lo, hi = int(sr / 300), int(sr / 65)
    lev, hiss, low, per = np.zeros(n), np.zeros(n), np.zeros(n), np.zeros(n)
    for i in range(n):
        s = x[i * hop:i * hop + win]
        lev[i] = 10 * np.log10((s[win // 2 - hop:win // 2 + hop] ** 2).mean() + 1e-12)  # (the middle 20 ms)
        spec = np.abs(np.fft.rfft(s * w)) ** 2
        hiss[i], low[i] = spec[fr > 1800].sum() / (spec.sum() + 1e-20), spec[fr < 1000].sum() / (spec.sum() + 1e-20)
        # (each lag's two stretches are weighed by their own energy, so a hiss scores near nothing at any lag)
        c = np.correlate(s, s, "full")[win - 1:]
        e = np.concatenate([[0.0], np.cumsum(s ** 2)])
        k = np.arange(lo, hi)
        per[i] = (c[k] / np.sqrt((e[win - k] - e[0]) * (e[win] - e[k]) + 1e-20)).max()
    return lev - (lev.max() if n else 0), hiss, low, per


def cut_last(audio, sr, after):
    """The last thing said: from the quietest of the pause that follows the lead-in word to the end of the
    sound. after: seconds into the audio from which the pause is looked for.
    Returns (start, end, depth): depth is how far the pause is under the loudest of the cut, in dB."""
    lev = frames(audio, sr)[0]
    hop, win = int(HOP * sr), int(WIN * sr)
    smooth = np.convolve(lev, np.ones(3) / 3, "same")
    a = int(after / HOP)
    last = len(lev) - 1 - int(np.argmax(lev[::-1] > -50.0))
    # the pause: from where the lead-in word has died away to where the sound comes back up
    # (a name that opens with a stop has its closure in it: the cut is at the quietest point either way)
    f1 = a + int(np.argmax(smooth[a:last] < -28.0))
    f2 = f1
    while f2 < last and smooth[f2] < -22.0:
        f2 += 1
    q = f1 + int(np.argmin(smooth[f1:max(f1 + 1, f2)]))
    # (it begins with the first 10 ms within 32 dB of its loudest: a stir just over the floor of a deep
    #  pause is not yet the sound, and a cut begun there waits 150 ms before a т is heard)
    rise = q + int(np.argmax(lev[q:last + 1] > max(smooth[q] + 10.0, lev[q:last + 1].max() - 32.0)))
    start = max(q * hop, rise * hop + win // 2 - int(0.035 * sr))
    end = min(len(audio), last * hop + win // 2 + int(0.070 * sr))
    return start, end, float(lev[rise:last + 1].max() - smooth[q])


def cut_syllable(audio, sr):
    """The last syllable said, from where the vowel before its consonant ends: (start, end), or None."""
    lev, hiss, low, per = frames(audio, sr)
    hop, win = int(HOP * sr), int(WIN * sr)
    voiced = (per >= 0.55) & (low >= 0.25) & (lev > -32.0)
    last = len(lev) - 1 - int(np.argmax(lev[::-1] > -50.0))
    ends = [j for j in range(last, 6, -1) if voiced[j - 5:j + 1].all()]  # (its vowel: the last 60 ms that are all voiced)
    if not ends:
        return None
    k = ends[0]
    while k > 0 and voiced[k - 1]:
        k -= 1
    k -= 1  # (the last 10 ms of its consonant)
    while k > 2 and not voiced[k - 2:k + 1].all():  # (back to the vowel before: 30 ms voiced, since a щ has a т in it)
        k -= 1
    start = (k + 1) * hop + win // 2 - int(0.012 * sr)
    end = min(len(audio), last * hop + win // 2 + int(0.070 * sr))
    return start, end


def describe(cut, sr, said, borrowed=False):
    """What is in a cut, 10 ms at a time: V voiced, h hiss, x neither, . quiet. And what is wrong with it,
    given what was to be said."""
    lev, hiss, low, per = frames(cut, sr)
    pic = "".join("." if l < -32 else "V" if p >= 0.55 and lo >= 0.25 else "h" if h >= 0.5 else "x" for l, h, lo, p in zip(lev, hiss, low, per))
    letters = [c for c in said.lower() if c.isalpha()]
    body = pic.strip(".")
    wrong = []
    if len(body) < 20:
        wrong.append("too short to be it")
    if borrowed and "V" in body[:3]:
        wrong.append("the vowel before it is still in it")
    elif not borrowed and lev[0] > -15:
        wrong.append("starts in the middle of a sound")
    # a sound and then a silence in its first 120 ms: the end of the lead-in word, or a murmur, before the thing itself
    if re.search(r"\.{5,}", body[:17]):
        wrong.append("a sound and a silence before it")
    if letters[0] in "птк" and body[:1] == "V":
        wrong.append("something voiced before its first consonant")
    elif letters[0] in "сшщчцхф":
        if body[:6].count("V") > 1:
            wrong.append("something voiced before its first consonant")
        elif letters[0] in HISSING and body[:25].count("h") < 4:
            wrong.append("no hiss where it opens")
    # one consonant and a vowel: nothing voiced for 30 ms or more inside the consonant (a ща with a жа in it)
    if len(letters) == 2 and letters[0] in VOICELESS and "VVV" in re.sub(r"V+[^V]*$", "", body):
        wrong.append("voiced in the middle of its consonant")
    if letters[-1] in VOICELESS or said.endswith("ць"):
        if sum(c in "xh" for c in body[-15:]) < 3:
            wrong.append("its last consonant is not there")
        elif (letters[-1] in HISSING or said.endswith("ць")) and body[-30:].count("h") < 4:
            wrong.append("no hiss where it closes")
    return pic, wrong


def loudness(path):
    """Integrated loudness (LUFS). A clip is far shorter than the standard's 3 s: it is measured said over
    and over, which gives the loudness of its sound and not of the silence round it."""
    report = subprocess.run(["ffmpeg", "-hide_banner", "-nostats", "-stream_loop", "11", "-i", path, "-af", "ebur128", "-f", "null", "-"],
                            capture_output=True, text=True).stderr
    return float(re.findall(r"I:\s+(-?[\d.]+) LUFS", report)[-1])


p = argparse.ArgumentParser()
p.add_argument("--voices", required=True, help="path to the CC0 voices.npz")
p.add_argument("--own", help="a separate voice file holding the voice to use")
p.add_argument("--voice", default=VOICE, help="the voice's name in its file")
p.add_argument("--speed", type=float, default=1.0, help="below one is slower, and the model's consonants are the worse for it")
p.add_argument("--filter", default="", help="an ffmpeg filter for the clips, such as a presence boost")
p.add_argument("--phrases", default="", help="phrasings to try in place of the usual, separated by |, each with {} where the thing is said")
p.add_argument("--show", default="", help="say these phrases (separated by |), print what is in each 10 ms by 10 ms, and stop")
p.add_argument("--only", default="", help="ids to make, comma-separated, in place of all (the list is not written)")
p.add_argument("--out", default="", help="write the clips and the list to this directory, not into the game")
p.add_argument("--model-cache", default=None)
a = p.parse_args()

pack = np.load(a.voices, allow_pickle=False)
vectors = dict(zip(map(str, pack["names"]), pack["values"]))
if a.own:
    own = np.load(a.own, allow_pickle=False)
    vectors.update(zip(map(str, own["names"]), own["values"]))
model = HolosTTS(cache_dir=a.model_cache)
stressify = Stressifier()
sr = model.sample_rate


def speak(text):
    phonemes = ipa(stressify(normalize("NFKC", text.replace("+", chr(0x301)))))
    return np.asarray(model.generate(phonemes, voice=vectors[a.voice], speed=a.speed)).squeeze()


def lead_ends(lead, memo={}):
    """Where to start looking for the pause: a little before the lead-in word, said by itself, is over."""
    if lead not in memo:
        lev = frames(speak(lead + "."), sr)[0]
        memo[lead] = (len(lev) - int(np.argmax(lev[::-1] > -25.0))) * HOP - 0.12
    return memo[lead]


for text in filter(None, a.show.split("|")):
    print("%s\n  %s" % (text, describe(speak(text), sr, "а")[0]))
if a.show:
    sys.exit(0)

out_dir = a.out or os.path.join(ROOT, "public", "sounds", "abc")
list_path = os.path.join(a.out, "letters.json") if a.out else os.path.join(ROOT, "src", "data", "letters.json")
items = [(lid, name) for lid, _, name in LETTERS] + [("w-" + w.replace("+", "").lower(), w) for w in WORDS]
only = set(filter(None, a.only.split(",")))
phrases = list(filter(None, a.phrases.split("|"))) or PHRASES
manifest, refused = [], []
os.makedirs(out_dir, exist_ok=True)
print("%-13s %5s %5s %5s %5s  %s" % ("id", "s", "pause", "LUFS", "peak", "10 ms each: V voiced, h hiss, x neither, . quiet"))
for cid, said in items:
    if only and cid not in only:
        continue
    tried = []
    ways = [(phrase, phrase.format(said), False) for phrase in phrases]
    ways += [("%s: %s!" % (lead, word),) * 2 + (True,) for word in BORROWED.get(said, []) for lead in LEADS]
    for phrase, text, borrowed in ways:
        audio = speak(text)
        if borrowed:
            span, depth = cut_syllable(audio, sr), DEEP
            if span is None:
                continue
            start, end = span
        else:
            start, end, depth = cut_last(audio, sr, lead_ends(re.split(r"[:…]", phrase)[0]))
        cut = audio[start:end].astype(np.float64)
        pic, wrong = describe(cut, sr, said, borrowed)
        if depth < DEEP:
            wrong.append("no clean pause before it (%.0f dB)" % depth)
        if not wrong:
            break
        tried.append("%s  %s  %s" % (phrase, pic, "; ".join(wrong)))
    if wrong:
        refused.append("%s (%s):\n    %s" % (cid, said, "\n    ".join(tried)))
        print("%-13s REFUSED" % cid)
        continue
    # (it starts 30 ms before its first sound: a stop's closure, or a stir in a deep pause, is not waited through)
    # (and it ends 100 ms after its last: what is left of a breath under that is not kept)
    quiet, after_it = len(pic) - len(pic.lstrip(".")), len(pic) - len(pic.rstrip("."))
    cut = cut[max(0, quiet * int(HOP * sr) + int(WIN * sr) // 2 - int(0.030 * sr)):len(cut) - max(0, after_it - 10) * int(HOP * sr)]
    pic = pic[max(0, quiet - 1):len(pic) - max(0, after_it - 10)]
    rise, fall = int(0.010 * sr), int(0.040 * sr)
    cut[:rise] *= np.linspace(0, 1, rise)
    cut[-fall:] *= np.linspace(1, 0, fall)
    cut = np.concatenate([np.zeros(int(PAD_BEFORE * sr)), cut / np.abs(cut).max() * 0.5, np.zeros(int(PAD_AFTER * sr))])
    dest = os.path.join(out_dir, cid + ".mp3")
    chain = ["highpass=f=70"] + ([a.filter] if a.filter else [])
    with tempfile.NamedTemporaryFile(suffix=".wav") as wav, tempfile.NamedTemporaryFile(suffix=".wav") as shaped:
        sf.write(wav.name, cut, sr, subtype="FLOAT")
        subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", wav.name, "-af", ",".join(chain), "-c:a", "pcm_f32le", shaped.name], check=True)
        heard, _ = sf.read(shaped.name)
        # to the one loudness, unless that would take its peak past the ceiling: then as loud as the ceiling allows
        # (no limiter: a limiter fast enough to catch a syllable bends a low voice)
        gain = min(LOUDNESS - loudness(shaped.name), PEAK - 20 * np.log10(np.abs(heard).max()))
        subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", shaped.name, "-af", "volume=%.2fdB" % gain,
                        "-ac", "1", "-ar", str(sr), "-b:a", "64k", "-map_metadata", "-1", dest], check=True)
    seconds = float(subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", dest], capture_output=True, text=True).stdout)
    peak = float(re.search(r"max_volume: (-?[\d.]+) dB", subprocess.run(["ffmpeg", "-hide_banner", "-i", dest, "-af", "volumedetect", "-f", "null", "-"], capture_output=True, text=True).stderr).group(1))
    manifest.append({"id": cid, "file": cid + ".mp3", "lufs": round(loudness(dest), 1), "seconds": round(seconds, 2)})
    print("%-13s %5.2f %5.0f %5.1f %5.1f  %s%s" % (cid, seconds, depth, manifest[-1]["lufs"], peak, pic, "" if phrase == phrases[0] else "   <- " + phrase))

if refused:
    print("\n%d refused, and not written:\n  %s" % (len(refused), "\n  ".join(refused)))
if only or refused:
    sys.exit(1 if refused else 0)
with open(list_path, "w", encoding="utf-8") as f:
    json.dump(manifest, f, ensure_ascii=False, indent=1)
if not a.out:
    with open(os.path.join(out_dir, "CREDITS.md"), "w", encoding="utf-8") as f:
        f.write("""# The letters and the words, spoken

Every clip here is machine-generated with [HolosTTS](https://github.com/patriotyk/HolosTTS) (MIT) by `scripts/speak-letters.py`: each letter's name, and each word of the alphabet game, in one voice, modelled on a contributor's own recording, with his consent. Each was said at the end of a short phrase and cut out of it, since the model blurs a syllable said alone.

A native speaker has not checked the audio yet. HolosTTS's built-in voices are not used: its author says they were taken without their owners' consent.
""")
print("%d clips" % len(manifest))
