"""Repairs Urdu text that a PDF stores in "visual" order.

Some Urdu books (made with Nastaleeq page-layout tools) store each joined group of letters
backwards: "جماعت" comes out as "امجتع", "پہلے سے" as "ےلہپ ےس". The letters of one joined
group are drawn as one shape, so in the PDF they all end at the same right edge. This module
groups letters that share a right edge and puts each group back in reading order.

It is only used when a book's text looks reversed (many words starting with letters that
never start an Urdu word, such as ے and ں).
"""
import re
import unicodedata

ARABIC = re.compile(r"[؀-ۿݐ-ݿﭐ-﷿ﹰ-﻿]")
NEVER_FIRST = set("ےںۓ")
SAME_EDGE = 0.6


def reversed_share(text: str) -> float:
    """Share of Urdu words that start with a letter no Urdu word starts with."""
    ws = [w for w in re.findall(r"[؀-ۿ]+", text or "") if len(w) >= 2]
    if len(ws) < 30:
        return 0.0
    return sum(1 for w in ws if w[0] in NEVER_FIRST) / len(ws)


def looks_reversed(text: str) -> bool:
    return reversed_share(text) > 0.06


def fix_line(chars: list) -> str:
    """chars: PyMuPDF rawdict chars of one line (in PDF order). Returns the line in reading order."""
    units = []  # [text, right_edge, is_arabic]
    for c in chars:
        ch = c["c"]
        if units and unicodedata.category(ch) == "Mn":
            units[-1][0] += ch  # a vowel mark stays with its letter
            continue
        units.append([ch, c["bbox"][2], bool(ARABIC.match(ch))])
    out, group = [], []
    for u in units:
        if u[2] and group and abs(group[-1][1] - u[1]) <= SAME_EDGE:
            group.append(u)
            continue
        out.extend(x[0] for x in reversed(group))
        group = [u] if u[2] else []
        if not u[2]:
            out.append(u[0])
    out.extend(x[0] for x in reversed(group))
    return "".join(out)


COMMON = set("کے کی کا کو سے ہے ہیں میں اور نے پر یہ وہ بھی کر ایک کہ تو تھا تھی جو لیے اس".split())
JUNK = re.compile(r"[Ā-˿Ͱ-׿ࠀ-ࣿ-�]")


def _score(text: str) -> int:
    ws = re.findall(r"[؀-ۿ]+", text)
    return sum(1 for w in ws if w in COMMON) * 2 - sum(1 for w in ws if len(w) >= 2 and w[0] in NEVER_FIRST)


def best_line(chars: list) -> str:
    """The line as stored, or repaired, whichever reads more like Urdu."""
    stored = "".join(c["c"] for c in chars)
    if not ARABIC.search(stored):
        return stored
    fixed = fix_line(chars)
    out = fixed if _score(fixed) >= _score(stored) else stored  # ties: the book is known to be reversed
    return JUNK.sub("", out)
