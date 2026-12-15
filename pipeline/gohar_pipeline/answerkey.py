"""Finds the book's own model answers (answer key) and teacher notes.

Gohar books often end with an "Answers" section ("Exercise 1.1 / A. / (1) ...") and have
teacher material inside the units ("Teaching Focus", "Teacher's Corner"). The chat checks these
first, so they are marked here:

- every page of the answer section gets source 'answers', and
- each exercise part (Exercise 1.1, part A) becomes one extra search passage that holds the
  book question and its model answers together, filed under the page where the exercise is
  printed, so "page 6 question 3" and "exercise 1.1 A 3" both find it.
- passages with teacher material get source 'teacher'.
"""
import re

from .chunk import passages as make_passages

ANSWER_HEAD = re.compile(
    r"^\s*(?:answers?|answer key|answer sheet|key to exercises|solutions|model answers|"
    r"جوابات|جوابی کلید|حل شدہ مشقیں|مشقوں کے جوابات)\s*$",
    re.IGNORECASE,
)
TEACHER_MARK = re.compile(
    r"teaching focus|teachers?['’]?s?['’]? ?(?:corner|note|notes|guide|tip|tips|resource|resources)|note for (?:the )?teachers?|"
    r"for (?:the )?teachers?\b|dear teachers?|^teachers?,|teaching (?:tips|strategies|notes)|lesson plan|students['’]? learning outcomes|"
    r"اساتذہ کے لیے|اساتذہ کرام|استاد کے لیے|ہدایات برائے اساتذہ|اساتذہ کے لئے|برائے اساتذہ|تدریسی",
    re.IGNORECASE | re.MULTILINE,
)
EXERCISE_RE = re.compile(r"\b(?:exercise|ex\.?|مشق)\s*(?:no\.?\s*)?(\d{1,2}(?:\.\d{1,2})?)", re.IGNORECASE)
# "A Write the following ..." or "A. (1) ..." at the start of a line
SECTION_LINE = re.compile(r"^\s*([A-H])\s*[.)]?\s*(?=\S|$)(.*)$")
ITEM_MARK = re.compile(r"\(\s*(\d{1,2})\s*\)")
MAX_PART_CHARS = 900


def _first_lines(text: str, n: int = 4) -> list:
    return [l.strip() for l in text.split("\n") if l.strip()][:n]


def answer_section_start(pages: list):
    """Index (in pages) of the first page of the answer section, or None.
    The section must sit in the last half of the book and start with an 'Answers' heading."""
    half = len(pages) // 2
    for i, p in enumerate(pages):
        if i < half:
            continue
        if any(ANSWER_HEAD.match(l) for l in _first_lines(p["text"])):
            return i
    return None


def is_answer_page(text: str) -> bool:
    """A page in the answer section keeps going while it still looks like answers."""
    return bool(EXERCISE_RE.search(text) or len(ITEM_MARK.findall(text)) >= 3 or any(ANSWER_HEAD.match(l) for l in _first_lines(text)))


def has_teacher_material(text: str) -> bool:
    return bool(TEACHER_MARK.search(text or ""))


def _sections(lines: list) -> list:
    """[(letter, [lines])]. Lines before the first letter go under ''."""
    out = [("", [])]
    for line in lines:
        m = SECTION_LINE.match(line)
        # a section letter alone ("A.") or followed by words ("A Write the ...")
        if m and (not m.group(2) or re.match(r"[A-Z(]", m.group(2))) and not re.match(r"^[A-H]\s*[.)]?\s*\d", line):
            out.append((m.group(1), [m.group(2)] if m.group(2) else []))
        else:
            out[-1][1].append(line)
    return [(k, v) for k, v in out if k or any(x.strip() for x in v)]


def _flat(lines: list) -> str:
    return re.sub(r"\s+", " ", " ".join(lines)).strip()


def parse_answer_key(answer_pages: list) -> dict:
    """{'1.1': {'A': 'text', ...}} from the answer pages (in order)."""
    key = {}
    cur = None
    buf = []

    def flush():
        if cur and buf:
            for letter, ls in _sections(buf):
                t = _flat(ls)
                if t:
                    key.setdefault(cur, {})
                    key[cur][letter] = (key[cur].get(letter, "") + " " + t).strip()

    for p in answer_pages:
        for line in p["text"].split("\n"):
            line = line.strip()
            if not line or ANSWER_HEAD.match(line):
                continue
            m = EXERCISE_RE.match(line) or (EXERCISE_RE.search(line) if len(line) < 25 else None)
            if m:
                flush()
                cur, buf = m.group(1), []
                rest = line[m.end():].strip(" .:-")
                if rest:
                    buf.append(rest)
                continue
            if cur:
                buf.append(line)
    flush()
    return key


def find_exercises(content_pages: list) -> dict:
    """{'1.1': {'page': 6, 'chapter': 1, 'parts': {'A': 'Write the following numbers in words. (1) 3,245,816 ...'}}}
    Each exercise is read from its heading until the next exercise heading (at most 3 pages)."""
    found = {}
    cur = None
    buf = []
    pages_used = 0

    def flush():
        if cur and cur not in found:
            parts = {letter: _flat(ls) for letter, ls in _sections(buf)}
            found[cur] = {"page": start_page, "chapter": chapter, "parts": parts}

    start_page = chapter = None
    for p in content_pages:
        if cur:
            pages_used += 1
            if pages_used > 3:
                flush()
                cur = None
        for line in p["text"].split("\n"):
            line = line.strip()
            m = EXERCISE_RE.match(line)
            if m and len(line) < 30:
                flush()
                cur, buf, pages_used = m.group(1), [], 0
                start_page, chapter = p["printed_page"], p.get("chapter")
                continue
            if cur and line:
                buf.append(line)
    flush()
    return found


def _clip(s: str, n: int) -> str:
    s = s.strip()
    return s if len(s) <= n else s[: n - 1].rstrip() + "…"


def answer_passages(exercises: dict, key: dict, answer_page_of: dict) -> list:
    """One passage per exercise part: the question part and the model answers together."""
    out = []
    for ex, parts in key.items():
        info = exercises.get(ex, {})
        page = info.get("page") or answer_page_of.get(ex)
        if page is None:
            continue
        for letter, answers in parts.items():
            q = info.get("parts", {}).get(letter, "")
            label = f"Exercise {ex}" + (f" part {letter}" if letter else "")
            head = f"MODEL ANSWERS from the book's answer key. {label} (page {page})."
            q_txt = f" Questions: {_clip(q, 380)}" if q else ""
            body = f" Answers: {answers}"
            text = head + q_txt + body
            if len(text) <= MAX_PART_CHARS:
                out.append({"printed_page": page, "chapter": info.get("chapter"), "text": text, "source": "answers", "ref": label})
            else:
                for piece in make_passages(answers, target=520, hard_max=700):
                    out.append({"printed_page": page, "chapter": info.get("chapter"), "text": f"{head}{q_txt[:300]} Answers: {piece}", "source": "answers", "ref": label})
    return out


def mark_book(data: dict) -> dict:
    """Adds 'source' to every page and the model-answer passages to data['extra_passages']."""
    pages = data.get("pages", [])
    start = answer_section_start(pages)
    answer_pages = []
    if start is not None:
        for p in pages[start:]:
            if p is pages[start] or is_answer_page(p["text"]):
                p["source"] = "answers"
                answer_pages.append(p)
            else:
                break
    for p in pages:
        p.setdefault("source", "text")
    content = [p for p in pages if p["source"] != "answers"]
    key = parse_answer_key(answer_pages)
    exercises = find_exercises(content)
    answer_page_of = {}
    for p in answer_pages:
        for m in EXERCISE_RE.finditer(p["text"]):
            answer_page_of.setdefault(m.group(1), p["printed_page"])
    data["extra_passages"] = answer_passages(exercises, key, answer_page_of)
    st = data.setdefault("stats", {})
    st["answer_pages"] = len(answer_pages)
    st["model_answer_parts"] = len(data["extra_passages"])
    st["exercises_with_answers"] = len({x["ref"].split(" part")[0] for x in data["extra_passages"]})
    st["teacher_passages"] = sum(1 for p in content for t in make_passages(p["text"]) if has_teacher_material(t))
    return data


def passage_source(page_source: str, text: str) -> str:
    if page_source == "answers":
        return "answers"
    return "teacher" if has_teacher_material(text) else "text"
