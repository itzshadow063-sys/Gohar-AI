"""Finds numbered exercise questions and the page each one is printed on."""
import re
from typing import Optional

from .text import ascii_digits

EXERCISE_HEAD = re.compile(
    r"^\s*(?:exercises?|questions?|review questions|end of (?:the )?chapter questions|practice|let'?s practi[cs]e|"
    r"check your understanding|answer the following(?: questions)?|short questions|long questions|"
    r"fill in the blanks|multiple choice questions|mcqs?|مشق|مشقیں|مشقی سوالات|سوالات|سوال و جواب|مختصر سوالات|تفصیلی سوالات|"
    r"خالی جگہ پر کریں|درست جواب پر نشان لگائیں|مندرجہ ذیل سوالات کے جوابات دیں)\b",
    re.IGNORECASE,
)
ITEM = re.compile(r"^\s*(?:q\.?\s*|سوال\s*(?:نمبر)?\s*)?(\d{1,2})\s*[.)\-:۔]\s*(.+)$", re.IGNORECASE)
SUB_ITEM = re.compile(r"^\s*\(?\s*([a-h]|i{1,3}|iv|v|vi{1,3}|ix|x|الف|ب|ج|د|ہ|و)\s*\)\s*(.+)$", re.IGNORECASE)
INLINE_SPLIT = re.compile(r"(?:(?<=\s)|^)(\d{1,2})\s*[.)۔]\s+(?=\S)")
URDU_PART = {"الف": "a", "ب": "b", "ج": "c", "د": "d", "ہ": "e", "و": "f"}
MAX_Q = 600


def norm_qno(num: str, part: Optional[str] = None) -> str:
    n = str(int(ascii_digits(num)))
    if not part:
        return n
    return n + URDU_PART.get(part, part.lower())


def split_inline(line: str) -> list:
    """'1. What is X? 2. Name Y.' -> ['1. What is X?', '2. Name Y.']"""
    marks = [m for m in INLINE_SPLIT.finditer(ascii_digits(line))]
    if len(marks) < 2:
        return [line]
    nums = [int(m.group(1)) for m in marks]
    if any(b != a + 1 for a, b in zip(nums, nums[1:])):
        return [line]
    parts = []
    starts = [m.start() for m in marks]
    if starts[0] > 0:
        parts.append(line[: starts[0]])
    for a, b in zip(starts, starts[1:] + [len(line)]):
        parts.append(line[a:b].strip())
    return [p for p in parts if p.strip()]


def find_questions(pages: list) -> list:
    """
    pages: [{"printed_page": int, "chapter": int|None, "lines": [str]}] in book order.
    Returns [{"printed_page", "number", "chapter", "text"}].
    Questions are only taken inside an exercise section, which runs from an
    exercise heading until the next chapter starts.
    """
    out = []
    in_ex = False
    chapter = None
    expected = 1
    cur = None
    parent = None

    def close():
        nonlocal cur
        if cur and len(cur["text"]) >= 6:
            cur["text"] = cur["text"][:MAX_Q].strip()
            out.append(cur)
        cur = None

    for pg in pages:
        if pg.get("chapter") != chapter:
            close()
            chapter = pg.get("chapter")
            in_ex = False
            expected = 1
            parent = None
        lines = []
        for raw in pg["lines"]:
            lines.extend(split_inline(raw))
        for line in lines:
            text = line.strip()
            if not text:
                continue
            head = EXERCISE_HEAD.match(text)
            if head:
                close()
                in_ex = True
                expected = 1
                parent = None
                rest = text[head.end():].strip(" .:-–—۔")
                if not rest:
                    continue
                text = rest
            if not in_ex:
                continue
            m = ITEM.match(ascii_digits(text)) if not SUB_ITEM.match(text) else None
            if m and int(m.group(1)) in (expected, 1):
                close()
                n = int(m.group(1))
                expected = n + 1
                parent = str(n)
                cur = {"printed_page": pg["printed_page"], "number": norm_qno(m.group(1)), "chapter": chapter, "text": m.group(2).strip()}
                continue
            s = SUB_ITEM.match(text)
            # Short items like "(a) leaves" are answer choices: keep them with the question.
            if s and parent and (len(s.group(2)) >= 12 or s.group(2).rstrip().endswith(("?", "؟"))):
                close()
                cur = {"printed_page": pg["printed_page"], "number": norm_qno(parent, s.group(1)), "chapter": chapter, "text": s.group(2).strip()}
                continue
            if cur and len(cur["text"]) < MAX_Q:
                cur["text"] += " " + text
    close()
    # Keep the first of any duplicate (page, number)
    seen, uniq = set(), []
    for q in out:
        k = (q["printed_page"], q["number"])
        if k not in seen:
            seen.add(k)
            uniq.append(q)
    return uniq
