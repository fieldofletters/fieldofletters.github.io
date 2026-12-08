"""Speaks the alphabet and its words with HolosTTS (MIT): the voices of the repair-kit project.

Writes public/sounds/abc/male/<id>.mp3 for every letter (its name, as the alphabet is recited:
а, бе, ве ...) and every word of src/alphabet.js, in a male voice, with CREDITS.md,
and src/data/letters.json, which the game reads. Needs an Apple-silicon Mac, ffmpeg, and a
Python environment with:

    pip install holos-tts-mlx soundfile \
        git+https://github.com/patriotyk/ukrainian-word-stress.git \
        git+https://github.com/patriotyk/ipa-uk.git

and voices.npz from https://huggingface.co/datasets/Morkon/holos-voices-uk-cc0 (per its
documentation, CC0-1.0 voices cloned from Mozilla Common Voice recordings). HolosTTS's own preset
voices are not used: its author says they were taken without their owners' consent.

The male voice is a contributor's own, modelled from his recording with his consent and kept
outside this repository; without --male-voices the clips are made in a male voice from the pack
instead. The pack's female voice was tried beside it (--with-female) and is not used: its short
letter names, о above all, came out badly.

    python scripts/speak-letters.py --voices voices.npz --male-voices his-voice.npz --male "My voice" \
        --male-speed 1.0 --male-filter "equalizer=f=3200:t=q:w=0.9:g=3"

A letter's name is one syllable, and the model does not say a thing the same way twice: of a few
takes the ones far from the usual length are set aside and the steadiest is kept, as in repair-kit.
Stress is pinned by hand below (+ after the stressed vowel), not left to the stress marker.
"""
import argparse
import json
import os
import re
import subprocess
import tempfile
from unicodedata import normalize

import numpy as np
import soundfile as sf
from holos_mlx import HolosTTS
from ipa_uk import ipa
from ukrainian_word_stress import Stressifier

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
VOICES = {"female": "Жіноче сопрано · доросле · тепле", "male": "Чоловічий баритон · молодий · дзвінкий"}
SPEED = {"female": 0.92, "male": 1.05}
PAD_BEFORE, PAD_AFTER, PEAK, LOUDNESS = 0.05, 0.15, 0.7, -18.0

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


def steadiness(audio, rate):
    """How periodic the voiced sound is: a hoarse or buzzy take scores low."""
    n, lo, hi = int(0.04 * rate), int(rate / 400), int(rate / 60)
    floor, peaks = 0.3 * np.sqrt((audio ** 2).mean()), []
    for i in range(0, len(audio) - n, n):
        x = audio[i:i + n]
        if np.sqrt((x ** 2).mean()) >= floor:
            c = np.correlate(x * np.hanning(n), x * np.hanning(n), "full")[n - 1:]
            peaks.append((c / (c[0] + 1e-9))[lo:hi].max())
    return float(np.mean(peaks)) if peaks else 0.0


def loudness(path):
    report = subprocess.run(["ffmpeg", "-hide_banner", "-i", path, "-af", "loudnorm=print_format=json", "-f", "null", "-"],
                            capture_output=True, text=True).stderr
    return float(re.search(r'"input_i"\s*:\s*"(-?[\d.]+)"', report).group(1))


def trim(audio, rate):
    """The silence the model leaves before and after is taken off, so every clip starts on its sound."""
    level = np.abs(audio)
    loud = np.where(level > 0.02 * level.max())[0]
    return audio if not len(loud) else audio[max(0, loud[0] - int(0.01 * rate)):loud[-1] + int(0.03 * rate)]


p = argparse.ArgumentParser()
p.add_argument("--voices", required=True, help="path to the CC0 voices.npz")
p.add_argument("--female", default=VOICES["female"])
p.add_argument("--male", default=VOICES["male"])
p.add_argument("--male-voices", help="a separate voice file for the male voice")
p.add_argument("--male-speed", type=float, default=None)
p.add_argument("--male-filter", default="")
p.add_argument("--takes", type=int, default=5)
p.add_argument("--with-female", action="store_true", help="make the pack's female voice as well (the game does not use it: its short letter names came out badly)")
p.add_argument("--model-cache", default=None)
a = p.parse_args()

pack = np.load(a.voices, allow_pickle=False)
vectors = dict(zip(map(str, pack["names"]), pack["values"]))
if a.male_voices:
    own = np.load(a.male_voices, allow_pickle=False)
    vectors.update(zip(map(str, own["names"]), own["values"]))
model = HolosTTS(cache_dir=a.model_cache)
stressify = Stressifier()
out_dir = os.path.join(ROOT, "public", "sounds", "abc")
items = [(lid, letter, name) for lid, letter, name in LETTERS] + [("w-" + w.replace("+", "").lower(), w.replace("+", ""), w) for w in WORDS]
manifest = []
for gender, name in ([("female", a.female)] if a.with_female else []) + [("male", a.male)]:
    os.makedirs(os.path.join(out_dir, gender), exist_ok=True)
    speed = a.male_speed if gender == "male" and a.male_speed else SPEED[gender]
    for cid, shown, said in items:
        dest = os.path.join(out_dir, gender, cid + ".mp3")
        text = normalize("NFKC", said.replace("+", chr(0x301)))
        phonemes = ipa(stressify(text))
        sr = model.sample_rate
        takes = [trim(np.asarray(model.generate(phonemes, voice=vectors[name], speed=speed)).squeeze(), sr) for _ in range(max(1, a.takes))]
        usual = np.median([len(t) for t in takes])
        kept = [t for t in takes if abs(len(t) - usual) <= 0.2 * usual] or takes
        audio = max(kept, key=lambda t: steadiness(t, sr))
        audio = audio / np.abs(audio).max() * PEAK
        audio = np.concatenate([np.zeros(int(PAD_BEFORE * sr)), audio, np.zeros(int(PAD_AFTER * sr))])
        chain = ["highpass=f=70"] + ([a.male_filter] if gender == "male" and a.male_filter else [])
        with tempfile.NamedTemporaryFile(suffix=".wav") as wav, tempfile.NamedTemporaryFile(suffix=".wav") as shaped:
            sf.write(wav.name, audio, sr)
            subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", wav.name, "-af", ",".join(chain), shaped.name], check=True)
            # (a clip this short may have no loudness by the standard's gate: then it is levelled by its peak alone)
            try:
                gain = LOUDNESS - loudness(shaped.name)
            except (AttributeError, ValueError):
                gain = 0.0
            if not np.isfinite(gain) or abs(gain) > 20:
                gain = 0.0
            subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-i", shaped.name, "-af", "volume=%.2fdB,alimiter=limit=0.89:level=disabled" % gain,
                            "-ac", "1", "-ar", "24000", "-b:a", "64k", "-map_metadata", "-1", dest], check=True)
        seconds = float(subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", dest], capture_output=True, text=True).stdout)
        stats = subprocess.run(["ffmpeg", "-hide_banner", "-i", dest, "-af", "volumedetect", "-f", "null", "-"], capture_output=True, text=True).stderr
        mean = float(re.search(r"mean_volume: (-?[\d.]+) dB", stats).group(1))
        manifest.append({"id": cid, "voice": gender, "says": said.replace("+", ""), "file": "%s/%s.mp3" % (gender, cid), "lufs": round(mean, 1), "seconds": round(seconds, 2),
                         "steadiness": round(steadiness(audio, sr), 2), "takes": "%d of %d" % (len(kept), len(takes))})
        print("%-6s %-14s %-12s %.2f s  %5.1f dB  steady %.2f  ipa %s" % (gender, cid, said, seconds, mean, manifest[-1]["steadiness"], phonemes))

with open(os.path.join(ROOT, "src", "data", "letters.json"), "w", encoding="utf-8") as f:
    json.dump([{k: m[k] for k in ("id", "voice", "file", "lufs", "seconds")} for m in manifest], f, ensure_ascii=False, indent=1)
with open(os.path.join(out_dir, "CREDITS.md"), "w", encoding="utf-8") as f:
    f.write("""# The letters and the words, spoken

Every clip here is machine-generated with [HolosTTS](https://github.com/patriotyk/HolosTTS) (MIT) by `scripts/speak-letters.py`: each letter's name, and each word of the alphabet game, in one voice, modelled on a contributor's own recording, with his consent.

A native speaker has not checked the audio yet. HolosTTS's built-in voices are not used: its author says they were taken without their owners' consent.
""")
print("%d clips" % len(manifest))
