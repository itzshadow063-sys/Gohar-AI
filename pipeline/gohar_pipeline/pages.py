"""Finds the number PRINTED on each page (it differs from the PDF page index)."""
import re
from collections import Counter
from typing import Optional

from .text import ascii_digits

NUM_ONLY = re.compile(
    r"^\s*(?:page|pg\.?|p\.|صفحہ|صفحه)?\s*[-–—(\[]?\s*(\d{1,4})\s*[-–—)\]]?\s*$",
    re.IGNORECASE,
)


# A running header with the page number stuck to it, e.g. "اُردُو جماعت اوّل11".
GLUED = re.compile(r"^\s*\D{4,60}?[^\d\s](\d{1,3})\s*$|^\s*(\d{1,3})[^\d\s]\D{4,60}$")


def number_candidates(lines_top: list, lines_bottom: list) -> list:
    """Numbers that stand alone on a line in the top or bottom strip of a page.
    Only when there are none: a number stuck to the start or end of a header line."""
    out = []
    lines = list(lines_bottom) + list(lines_top)
    for line in lines:
        m = NUM_ONLY.match(ascii_digits(line))
        if m:
            v = int(m.group(1))
            if 0 < v < 2000:
                out.append(v)
    if not out:
        for line in lines:
            m = GLUED.match(ascii_digits(line))
            if m:
                v = int(m.group(1) or m.group(2))
                if 0 < v < 1000:
                    out.append(v)
    return out


def assign_printed_numbers(candidates: list, window: int = 6) -> list:
    """
    candidates[i] = numbers found on PDF page i (0-based).
    Returns printed[i] (int or None for front pages without numbers).

    Works with the offset (pdf index - printed number): a candidate is trusted
    when it agrees with the offset of nearby pages. Pages with no number get the
    offset of their neighbours (e.g. full-page pictures).
    """
    n = len(candidates)
    offsets: list = [None] * n
    for i, cands in enumerate(candidates):
        if len(cands) == 1:
            offsets[i] = i - cands[0]
    # When several numbers were found, keep the one that fits the neighbours.
    for i, cands in enumerate(candidates):
        if len(cands) > 1:
            near = [o for o in offsets[max(0, i - window): i + window + 1] if o is not None]
            mode = Counter(near).most_common(1)[0][0] if near else None
            pick = next((c for c in cands if mode is not None and i - c == mode), None)
            offsets[i] = i - pick if pick is not None else None

    printed: list = [None] * n
    for i in range(n):
        near = [o for o in offsets[max(0, i - window): i + window + 1] if o is not None]
        if not near:
            continue
        mode, count = Counter(near).most_common(1)[0]
        own = offsets[i]
        if own is not None and (own == mode or count < 2):
            printed[i] = i - own
        else:
            printed[i] = i - mode

    # Front pages (cover, contents) before the first real number are not numbered.
    first = next((i for i in range(n) if offsets[i] is not None), None)
    if first is None:
        return [None] * n
    for i in range(first):
        printed[i] = None
    # Never number below 1, never repeat a number.
    seen = set()
    for i in range(n):
        p = printed[i]
        if p is None or p < 1 or p in seen:
            printed[i] = None
        else:
            seen.add(p)
    return printed


def edge_lines(page_lines: list, page_height: float, strip: float = 0.12) -> tuple:
    """Splits (y, text) lines into top and bottom strips of the page."""
    top = [t for y, t in page_lines if y <= page_height * strip]
    bottom = [t for y, t in page_lines if y >= page_height * (1 - strip)]
    return top, bottom


def repeated_lines(pages_lines: list, min_share: float = 0.3) -> set:
    """Running headers/footers: short lines that repeat on many pages."""
    c = Counter()
    for lines in pages_lines:
        for t in set(x.strip() for x in lines if 0 < len(x.strip()) <= 80):
            if not NUM_ONLY.match(ascii_digits(t)):
                c[t] += 1
    limit = max(3, int(len(pages_lines) * min_share))
    return {t for t, k in c.items() if k >= limit}
