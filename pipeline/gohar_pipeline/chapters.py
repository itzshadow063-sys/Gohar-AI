"""Finds chapter starts from the PDF's table of contents, or from headings on the pages."""
import re
from typing import Optional

from .text import ascii_digits

WORD_NUMS = {w: i for i, w in enumerate(
    "zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen twenty".split()
)}
ROMAN = {"i": 1, "ii": 2, "iii": 3, "iv": 4, "v": 5, "vi": 6, "vii": 7, "viii": 8, "ix": 9, "x": 10, "xi": 11, "xii": 12, "xiii": 13, "xiv": 14, "xv": 15}
URDU_ORDINALS = {"اول": 1, "اوّل": 1, "پہلا": 1, "دوم": 2, "دوسرا": 2, "سوم": 3, "تیسرا": 3, "چہارم": 4, "چوتھا": 4, "پنجم": 5, "پانچواں": 5, "ششم": 6, "چھٹا": 6, "ہفتم": 7, "ساتواں": 7, "ہشتم": 8, "آٹھواں": 8, "نہم": 9, "نواں": 9, "دہم": 10, "دسواں": 10}

EN_HEAD = re.compile(r"^\s*(?:chapter|unit|lesson|ch\.)\s*(?:no\.?\s*)?([0-9]{1,2}|[ivx]{1,5}|[a-z]+)\s*[:.\-–—]?\s*(.*)$", re.IGNORECASE)
UR_HEAD = re.compile(r"^\s*(?:باب|سبق|یونٹ|اکائی)\s*(?:نمبر)?\s*[:\-–—]?\s*([0-9]{1,2}|[؀-ۿ]+)\s*[:۔.\-–—]?\s*(.*)$")


def to_number(tok: str) -> Optional[int]:
    t = ascii_digits(tok.strip().lower())
    if t.isdigit():
        return int(t)
    return WORD_NUMS.get(t) or ROMAN.get(t) or URDU_ORDINALS.get(tok.strip())


def heading_on_page(lines: list) -> Optional[tuple]:
    """(number, title) if one of the first lines of a page starts a chapter."""
    for i, line in enumerate(lines[:6]):
        for rx in (EN_HEAD, UR_HEAD):
            m = rx.match(line)
            if not m:
                continue
            num = to_number(m.group(1))
            if num is None or num > 60:
                continue
            title = m.group(2).strip(" :.-–—۔")
            if not title and i + 1 < len(lines):
                title = lines[i + 1].strip()
            if len(title) > 120:
                title = title[:120]
            return num, title or f"Chapter {num}"
    return None


def from_toc(toc: list, printed: list) -> list:
    """Chapters from the PDF outline: [(level, title, pdf_page_1based), ...]."""
    out = []
    level = 1 if any(l == 1 for l, _, _ in toc) else 2
    k = 0
    for l, title, page in toc:
        if l != level or page < 1 or page > len(printed):
            continue
        p = printed[page - 1]
        if p is None:
            continue
        k += 1
        m = EN_HEAD.match(title) or UR_HEAD.match(title)
        num = to_number(m.group(1)) if m else None
        clean_title = (m.group(2).strip(" :.-–—۔") if m and m.group(2) else title).strip()
        out.append({"number": num or k, "title": clean_title or title.strip(), "start_page": p})
    return out


def finalize(chapters: list, last_page: Optional[int]) -> list:
    chapters = sorted({c["start_page"]: c for c in chapters}.values(), key=lambda c: c["start_page"])
    # chapter numbers must be unique; keep the first of duplicates
    seen, out = set(), []
    for c in chapters:
        if c["number"] in seen:
            continue
        seen.add(c["number"])
        out.append(dict(c))
    for i, c in enumerate(out):
        nxt = out[i + 1]["start_page"] - 1 if i + 1 < len(out) else last_page
        c["end_page"] = nxt
    return out


def chapter_for_page(chapters: list, page: int) -> Optional[int]:
    cur = None
    for c in chapters:
        if c["start_page"] <= page:
            cur = c["number"]
        else:
            break
    return cur
