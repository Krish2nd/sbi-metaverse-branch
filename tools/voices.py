"""Records every fixed line of the branch with Kokoro-82M (Apache 2.0) and saves small MP3 files.

  npx esbuild tools/voice-lines.ts --bundle --platform=node --format=cjs --external:three --outfile=/tmp/vl.cjs
  node /tmp/vl.cjs > /tmp/lines.json
  python tools/voices.py /tmp/lines.json <folder with kokoro.onnx and voices.bin> public/voice

Lines that already have a file are skipped, so it can be stopped and started again.
"""
import json, os, re, subprocess, sys
import numpy as np

# voice -> language -> (blend of Kokoro voices, speed)
PSI, OMEGA, ALPHA, BETA = "hm_psi", "hm_omega", "hf_alpha", "hf_beta"
CAST = {
    "riya":    {"en": ({"af_heart": .5, BETA: .5}, 1.0), "hi": ({"af_heart": .4, BETA: .6}, 1.0), "mr": ({"af_heart": .4, BETA: .6}, 1.0)},
    "speaker": {"en": ({"bf_emma": .6, ALPHA: .4}, .93)},
    "anita":   {"en": ({"bf_emma": .5, ALPHA: .5}, 1.0), "hi": ({ALPHA: 1}, 1.0), "mr": ({ALPHA: 1}, 1.0)},
    "meera":   {"en": ({"af_heart": .55, ALPHA: .45}, .97), "hi": ({ALPHA: .65, BETA: .35}, .96), "mr": ({ALPHA: .65, BETA: .35}, .96)},
    "kiran":   {"en": ({"bf_emma": .5, BETA: .5}, .97), "hi": ({BETA: .7, "bf_emma": .3}, .98), "mr": ({BETA: 1}, .98)},
    "raj":     {"en": ({"am_michael": .5, PSI: .5}, 1.0), "hi": ({PSI: 1}, 1.0), "mr": ({PSI: 1}, 1.0)},
    "dev":     {"en": ({"am_michael": .4, OMEGA: .6}, 1.05), "hi": ({OMEGA: .6, PSI: .4}, 1.05), "mr": ({OMEGA: .5, PSI: .5}, 1.05)},
    "sunil":   {"en": ({"bm_george": .5, OMEGA: .5}, .96), "hi": ({OMEGA: 1}, .95), "mr": ({OMEGA: 1}, .95)},
}
CAST |= {"caller": CAST["raj"], "guard": CAST["sunil"], "teller": CAST["anita"], "woman": CAST["meera"], "man": CAST["dev"]}

EN = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine"]
HI = ["ज़ीरो", "एक", "दो", "तीन", "चार", "पाँच", "छह", "सात", "आठ", "नौ"]
MR = ["झिरो", "एक", "दोन", "तीन", "चार", "पाच", "सहा", "सात", "आठ", "नऊ"]
LETTERS = dict(zip("ABCDEFGHIJKLMNOPQRSTUVWXYZ", "ए बी सी डी ई एफ़ जी एच आई जे के एल एम एन ओ पी क्यू आर एस टी यू वी डब्ल्यू एक्स वाई ज़ेड".split()))
WORDS = {
    "PIN": "पिन", "PAN": "पैन", "YONO": "योनो", "SWIFT": "स्विफ़्ट", "RERA": "रेरा", "MPIN": "एम पिन", "Play": "प्ले", "App": "ऐप", "Store": "स्टोर",
    "Hi": "हाय", "Now": "नाउ", "Serving": "सर्विंग", "Guided": "गाइडेड", "tour": "टूर", "E": "ई", "SIM": "सिम",
    "cybercrime.gov.in": "साइबरक्राइम डॉट गव डॉट इन", "sbi.bank.in": "एस बी आई डॉट बैंक डॉट इन", "cms.rbi.org.in": "सी एम एस डॉट आर बी आई डॉट ओ आर जी डॉट इन",
    "sebi.gov.in": "सेबी डॉट गव डॉट इन", "sachet.rbi.org.in": "सचेत डॉट आर बी आई डॉट ओ आर जी डॉट इन",
}
SITES = {"cybercrime.gov.in": "cybercrime dot gov dot in", "sbi.bank.in": "S B I dot bank dot in", "cms.rbi.org.in": "C M S dot R B I dot org dot in", "sebi.gov.in": "sebi dot gov dot in", "sachet.rbi.org.in": "sachet dot R B I dot org dot in"}


def spoken(text: str, lang: str) -> str:
    """The words a person would say for the signs on the page."""
    digits = {"en": EN, "hi": HI, "mr": MR}[lang]
    say = lambda m: " ".join(digits[int(c)] for c in m if c.isdigit())
    t = text
    t = re.sub(r"\+91 90226 90226", lambda m: ", ".join([say("90226"), say("90226")]), t)
    t = re.sub(r"\b1800 (\d{4})\b", lambda m: ("eighteen hundred" if lang == "en" else {"hi": "अठारह सौ", "mr": "अठराशे"}[lang]) + ", " + say(m[1]), t)
    t = re.sub(r"\b1930\b", lambda m: "nineteen thirty" if lang == "en" else {"hi": "उन्नीस सौ तीस", "mr": "एकोणीसशे तीस"}[lang], t)
    rupees = {"en": "rupees", "hi": "रुपये", "mr": "रुपये"}[lang]
    t = re.sub(r"(\d),(?=\d)", r"\1", t)
    t = re.sub(r"₹\s*([\d.]+)( (?:lakh|लाख(?:ांपर्यंतच्या|ांपर्यंत|ापर्यंत)?))?", lambda m: _money(m, rupees, lang), t)
    if lang == "en":
        for a, b in [("24×7", "twenty-four seven"), ("1:12", "one in twelve"), ("9:00–17:00", "nine to five"), ("10:00 AM to 4:00 PM", "ten in the morning to four in the afternoon"), ("9:00 AM–5:00 PM", "nine to five"),
                     ("15–20", "fifteen to twenty"), ("8.35% p.a.", "eight point three five per cent a year"), ("0.50% p.a.", "half a per cent"), ("0.78m", "seventy-eight centimetre"), ("Façade", "Facade"), ("&", "and"), ("(G)", ""), ("(1)", ""),
                     ("(CDM)", ""), ("CDMs", "deposit machines"), ("MSME", "small business"), ("MUDRA", "Mudra"), ("LOCKERS / VAULT", "Lockers, Vault"), ("SIPs", "S I Ps"), ("Jan Dhan", "Jun Dhun"), ("YONO", "Yono"), ("RERA", "Rera"),
                     ("PAN ", "pan "), ("PAN,", "pan,"), ("DICGC", "D I C G C"), ("MPIN", "M pin"), ("PIN", "pin"), ("SIM", "sim"), ("SWIFT", "Swift"), ("/", " or "), ("K Y C", "KYC"), ("O T P", "OTP"), ("2nd", "second"), ("4th", "fourth"), ("'", "’")]:
            t = t.replace(a, b)
        for a, b in SITES.items():
            t = t.replace(a, b)
        t = re.sub(r"\b(SBI|ATM|OTP|UPI|KYC|ID|EMI|NEFT|RTGS|RBI|QR|NRO|NRE|CCTV|RM|SMS|PDF|FD|IFSC|NRI|CTS|PA|AI|PMSBY|PMJJBY|US)(s?)\b", lambda m: " ".join(m[1]) + ("'s" if m[2] else ""), t)
        t = t.replace("EXIT", "exit").replace("’", "'")
        t = re.sub(r"\s*[—–]\s*", ", ", t).replace("(", ", ").replace(")", ",")
    else:
        t = t.replace("24×7 ATM", "चौबीस घंटे वाला ATM" if lang == "hi" else "चोवीस तास चालणारे ATM").replace("(", ", ").replace(")", ", ")
        t = re.sub(r"[A-Za-z][A-Za-z.]*[A-Za-z]|[A-Za-z]", lambda m: WORDS.get(m[0]) or (" ".join(LETTERS[c] for c in m[0]) if m[0].isupper() else m[0]), t)
    t = re.sub(r"\s+([,.!?।])", r"\1", t)
    t = re.sub(r",\s*([,.!?।])", r"\1", t)
    return re.sub(r"\s+", " ", t).strip(" ,")


def _money(m, rupees, lang):
    big = (m[2] or "").strip()
    if lang == "en":
        return f"{m[1]}{' ' + big if big else ''} rupees"
    tail = big[3:]  # Marathi joins "up to" to the word for a hundred thousand
    n = f"{m[1]}{' लाख' if big else ''}"
    return f"{n} रुपयांपर्यंत{'च्या' if tail.endswith('च्या') else ''}" if tail else f"{n} {rupees}"


def save(samples, rate, path, ffmpeg):
    """Trims silence, evens out the level and writes a small mono MP3."""
    x = np.asarray(samples, np.float32)
    loud = np.flatnonzero(np.abs(x) > 0.012)
    if len(loud):
        x = x[max(0, loud[0] - int(rate * .04)): loud[-1] + int(rate * .16)]
    rms = np.sqrt(np.mean(x[np.abs(x) > .01] ** 2)) + 1e-6
    x = x * (.12 / rms)
    x = np.tanh(x * 1.05) if np.abs(x).max() > .95 else x
    n = int(rate * .012)
    x[:n] *= np.linspace(0, 1, n); x[-n:] *= np.linspace(1, 0, n)
    subprocess.run([ffmpeg, "-loglevel", "error", "-y", "-f", "f32le", "-ar", str(rate), "-ac", "1", "-i", "-", "-ar", "24000", "-b:a", "32k", "-map_metadata", "-1", "-write_xing", "0", path], input=x.astype(np.float32).tobytes(), check=True)
    return len(x) / rate


if __name__ == "__main__":
    import imageio_ffmpeg
    from kokoro_onnx import Kokoro

    lines, models, out = json.load(open(sys.argv[1])), sys.argv[2], sys.argv[3]
    skip = set((sys.argv[4] if len(sys.argv) > 4 else "").split(","))
    os.makedirs(out, exist_ok=True)
    k = Kokoro(f"{models}/kokoro.onnx", f"{models}/voices.bin")
    ff = imageio_ffmpeg.get_ffmpeg_exe()
    todo = [l for l in lines if f"{l['voice']}-{l['lang']}" not in skip and not os.path.exists(f"{out}/{l['key']}.mp3")]
    print(len(todo), "to record", flush=True)
    for i, l in enumerate(todo):
        blend, speed = CAST[l["voice"]][l["lang"]]
        style = sum(k.get_voice_style(n) * w for n, w in blend.items())
        a, rate = k.create(spoken(l["text"], l["lang"]), voice=style, lang={"en": "en-gb"}.get(l["lang"], l["lang"]), speed=speed)
        secs = save(a, rate, f"{out}/{l['key']}.mp3", ff)
        print(i + 1, l["voice"], l["lang"], f"{secs:.1f}s", l["key"], flush=True)

    # The branch reads this list: the seconds of every line. The files have a fixed bit rate, so size gives length.
    keys = {l["key"] for l in lines}
    for f in os.listdir(out):
        if f.endswith(".mp3") and f[:-4] not in keys:
            os.remove(f"{out}/{f}")
    have = {k: round(os.path.getsize(f"{out}/{k}.mp3") * 8 / 32000, 1) for k in sorted(keys) if os.path.exists(f"{out}/{k}.mp3")}
    json.dump(have, open(f"{out}/list.json", "w"), separators=(",", ":"))
    print(len(have), "of", len(keys), "lines ready", flush=True)
