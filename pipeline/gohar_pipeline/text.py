"""Small text helpers shared by the pipeline."""
import re
import unicodedata

URDU_DIGITS = str.maketrans("۰۱۲۳۴۵۶۷۸۹٠١٢٣٤٥٦٧٨٩", "01234567890123456789")
ARABIC_SCRIPT = re.compile(r"[؀-ۿݐ-ݿﭐ-﷿ﹰ-﻿]")
LATIN = re.compile(r"[A-Za-z]")
# Characters that show up when InPage/legacy Urdu fonts are extracted as if they were Latin text.
GARBLE = re.compile(r"[À-ÿĀ-ɏ-†-‰ŒœŠšŸŽžˆ˜]")


def ascii_digits(s: str) -> str:
    return s.translate(URDU_DIGITS)


def unify_urdu(s: str) -> str:
    s = s.replace("ي", "ی").replace("ى", "ی").replace("ك", "ک").replace("ه", "ہ")
    return s.replace("ـ", "")


def clean(s: str) -> str:
    """Normalises extracted text: NFC, unified Urdu letters, fixed line-break hyphens, tidy spaces."""
    s = unicodedata.normalize("NFC", s or "")
    s = unify_urdu(s)
    s = s.replace("­", "")  # soft hyphen
    s = re.sub(r"(\w)-\n(\w)", r"\1\2", s)  # line-break hyphen in English words
    s = s.replace("\r", "")
    s = re.sub(r"[ \t ]+", " ", s)
    s = re.sub(r" *\n *", "\n", s)
    s = re.sub(r"\n{3,}", "\n\n", s)
    return s.strip()


def script_stats(s: str) -> dict:
    a = len(ARABIC_SCRIPT.findall(s))
    l = len(LATIN.findall(s))
    g = len(GARBLE.findall(s))
    letters = a + l + g
    return {
        "arabic": a,
        "latin": l,
        "garbled": g,
        "letters": letters,
        "arabic_ratio": a / letters if letters else 0.0,
        "garbled_ratio": g / letters if letters else 0.0,
    }


def looks_unreadable(s: str, language: str) -> bool:
    """True when a page's text layer is missing or garbled and the page needs OCR."""
    st = script_stats(s)
    if st["letters"] < 25:
        return True
    if st["garbled_ratio"] > 0.08:
        return True
    if language == "ur" and st["arabic_ratio"] < 0.4:
        return True
    return False


def normalize_for_match(s: str) -> str:
    """Same normalisation as the server's normalize() (api/src/text/normalize.ts)."""
    s = unicodedata.normalize("NFKC", s or "")
    s = unify_urdu(ascii_digits(s))
    s = re.sub(r"[ً-ٰٟۖ-ۭ]", "", s)
    s = re.sub(r"[​-‏‪-‮⁦-⁩]", "", s).lower()
    s = re.sub(r"\s+", " ", s).strip()
    s = re.sub(r"[^\w\s.]|_", " ", s)
    s = re.sub(r"(?<!\d)\.|\.(?!\d)", " ", s)
    s = re.sub(r"([a-z])\1{2,}", r"\1", s)
    return re.sub(r"\s+", " ", s).strip()


def numbers_signature(s: str) -> str:
    """Same as the server's numbersSignature(): every number in order, e.g. '5|3.14|1/2'."""
    t = re.sub(r"(\d),(\d{3})", r"\1\2", ascii_digits(s or ""))
    out = []
    for m in re.finditer(r"(\d+(?:\.\d+)?)(?:\s*/\s*(\d+(?:\.\d+)?))?", t):
        a = _canon(m.group(1))
        out.append(f"{a}/{_canon(m.group(2))}" if m.group(2) else a)
    return "|".join(out)


def _canon(n: str) -> str:
    v = float(n)
    return str(int(v)) if v.is_integer() else repr(v)
