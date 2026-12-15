"""Reads one book PDF: text of every page, printed page numbers, chapters and exercise questions."""
import os
import re
from collections import Counter
from typing import Callable, Optional

import pymupdf

from .answerkey import mark_book
from .chapters import chapter_for_page, finalize, from_toc, heading_on_page
from .pages import assign_printed_numbers, edge_lines, number_candidates, repeated_lines
from .questions import find_questions
from .visual_urdu import best_line, looks_reversed
from .text import clean, looks_unreadable, script_stats

TESSDATA_GUESSES = [
    os.environ.get("TESSDATA_PREFIX", ""),
    r"C:\Program Files\Tesseract-OCR\tessdata",
    r"C:\Program Files (x86)\Tesseract-OCR\tessdata",
    "/usr/share/tesseract-ocr/5/tessdata",
    "/usr/share/tesseract-ocr/4.00/tessdata",
    "/usr/share/tessdata",
]


def tessdata_dir() -> Optional[str]:
    for d in TESSDATA_GUESSES:
        if d and os.path.isdir(d):
            return d
    return None


def page_lines(page, textpage=None, visual_urdu: bool = False) -> list:
    """[(y_top, text)] in the PDF's own reading order.
    visual_urdu: the book stores Urdu letter groups backwards; repair each line (see visual_urdu.py)."""
    if visual_urdu and textpage is None:
        d = page.get_text("rawdict")
    else:
        d = page.get_text("dict", textpage=textpage) if textpage is not None else page.get_text("dict")
    out = []
    for block in d.get("blocks", []):
        if block.get("type", 0) != 0:
            continue
        for line in block.get("lines", []):
            if visual_urdu and textpage is None:
                t = best_line([c for span in line.get("spans", []) for c in span.get("chars", [])])
            else:
                t = "".join(span.get("text", "") for span in line.get("spans", []))
            t = re.sub(r"\s+", " ", t).strip()
            if t:
                out.append((line["bbox"][1], t))
    return out


def ocr_lines(page, language: str, dpi: int) -> list:
    tess = tessdata_dir()
    if not tess:
        raise RuntimeError("Tesseract OCR not found. Install it (see README) or set TESSDATA_PREFIX.")
    lang = "urd+eng" if language == "ur" else "eng"
    tp = page.get_textpage_ocr(language=lang, dpi=dpi, full=True, tessdata=tess)
    return page_lines(page, tp)


def extract_book(pdf_path: str, meta: dict, ocr: str = "auto", dpi: int = 300, log: Callable = print) -> dict:
    """ocr: 'auto' (only pages whose text is missing or garbled), 'always' or 'never'."""
    doc = pymupdf.open(pdf_path)
    language = meta.get("language", "en")
    raw = []
    ocr_pages = 0
    warnings = []
    visual = False
    if language == "ur":
        sample = " ".join(doc[i].get_text() for i in range(0, doc.page_count, max(1, doc.page_count // 12)))
        visual = looks_reversed(sample)
        if visual:
            warnings.append("Urdu letters were stored backwards in the PDF; repaired line by line (spot-check a few pages)")
    for i, page in enumerate(doc):
        lines = page_lines(page, visual_urdu=visual)
        text = "\n".join(t for _, t in lines)
        need = ocr == "always" or (ocr == "auto" and looks_unreadable(text, language))
        if need and ocr != "never":
            try:
                ocr_l = ocr_lines(page, language, dpi)
                if ocr_l:
                    lines = ocr_l
                    ocr_pages += 1
            except Exception as e:  # keep going; the page keeps its text layer
                if not any("OCR" in w for w in warnings):
                    warnings.append(f"OCR failed ({e}); pages without readable text are kept as they are")
        if page.rect.width > page.rect.height * 1.25:
            if not any("two pages" in w for w in warnings):
                warnings.append("Some PDF pages look like two printed pages side by side; check their page numbers")
        raw.append({"lines": lines, "height": page.rect.height})
        if (i + 1) % 25 == 0:
            log(f"  {os.path.basename(pdf_path)}: {i + 1}/{doc.page_count} pages")

    cands = []
    for r in raw:
        top, bottom = edge_lines(r["lines"], r["height"])
        cands.append(number_candidates(top, bottom))
    printed = assign_printed_numbers(cands)
    found = sum(1 for p in printed if p is not None)
    if 0 < found < len(raw) * 0.5:
        # Few numbers could be read (e.g. picture pages): use the most common offset for every page.
        offs = Counter(i - c[0] for i, c in enumerate(cands) if len(c) == 1)
        if offs and offs.most_common(1)[0][1] >= 3:
            off = offs.most_common(1)[0][0]
            printed = [i - off if i - off >= 1 else None for i in range(len(raw))]
            warnings.append(f"Page numbers read on only {found} of {len(raw)} pages; the rest follow the same order (check!)")
        else:
            printed = [None] * len(raw)  # falls back to PDF page order below
    if all(p is None for p in printed):
        warnings.append("No printed page numbers found: using PDF page order (check!)")
        printed = list(range(1, len(raw) + 1))

    repeats = repeated_lines([[t for _, t in r["lines"]] for r in raw])

    chapters = []
    toc = doc.get_toc(simple=True)
    if toc:
        chapters = from_toc(toc, printed)
    if len(chapters) < 2:
        found = []
        for i, r in enumerate(raw):
            if printed[i] is None:
                continue
            h = heading_on_page([t for _, t in r["lines"]])
            if h:
                found.append({"number": h[0], "title": h[1], "start_page": printed[i]})
        if len(found) >= len(chapters):
            chapters = found
    last_page = max((p for p in printed if p is not None), default=None)
    chapters = finalize(chapters, last_page)
    if not chapters:
        warnings.append("No chapters found: worksheets and lesson plans need chapters (add them in the JSON by hand)")

    pages = []
    q_input = []
    for i, r in enumerate(raw):
        p = printed[i]
        if p is None:
            continue
        lines = [t for y, t in r["lines"] if t not in repeats]
        # drop the page-number line itself
        top, bottom = edge_lines(r["lines"], r["height"])
        nums = set(top + bottom) & set(t for _, t in r["lines"])
        lines = [t for t in lines if not (t in nums and number_candidates([t], []))]
        text = clean("\n".join(lines))
        ch = chapter_for_page(chapters, p)
        q_input.append({"printed_page": p, "chapter": ch, "lines": text.split("\n")})
        if text:
            pages.append({"printed_page": p, "pdf_index": i + 1, "chapter": ch, "text": text})

    questions = find_questions(q_input)
    stats = script_stats(" ".join(p["text"] for p in pages))
    return mark_book({
        "book": meta,
        "chapters": chapters,
        "pages": pages,
        "questions": questions,
        "answers": [],
        "stats": {
            "pdf_pages": len(raw),
            "numbered_pages": sum(1 for p in printed if p is not None),
            "ocr_pages": ocr_pages,
            "chapters": len(chapters),
            "questions": len(questions),
            "urdu_ratio": round(stats["arabic_ratio"], 3),
            "garbled_ratio": round(stats["garbled_ratio"], 3),
        },
        "warnings": warnings,
    })


def inspect_pdf(pdf_path: str, language: str, sample_pages: int = 4) -> dict:
    """Quick check of one PDF before a full run (is the text readable or does it need OCR?)."""
    doc = pymupdf.open(pdf_path)
    unreadable = 0
    chars = 0
    samples = []
    step = max(1, doc.page_count // sample_pages)
    for i, page in enumerate(doc):
        text = "\n".join(t for _, t in page_lines(page))
        chars += len(text)
        if looks_unreadable(text, language):
            unreadable += 1
        if i % step == 0 and len(samples) < sample_pages:
            samples.append({"pdf_page": i + 1, "text": text[:1500]})
    st = script_stats(" ".join(s["text"] for s in samples))
    share = unreadable / max(1, doc.page_count)
    if share > 0.5:
        advice = "Text layer missing or garbled on most pages: run with OCR (Tesseract with Urdu)." if language == "ur" else "Most pages have no text layer: run with OCR."
    elif share > 0.1:
        advice = "Some pages need OCR; 'auto' mode will OCR only those pages."
    else:
        advice = "Text is readable; no OCR needed."
    return {
        "file": os.path.basename(pdf_path),
        "pdf_pages": doc.page_count,
        "has_toc": bool(doc.get_toc()),
        "chars": chars,
        "pages_needing_ocr": unreadable,
        "urdu_ratio": round(st["arabic_ratio"], 3),
        "garbled_ratio": round(st["garbled_ratio"], 3),
        "advice": advice,
        "samples": samples,
        "ocr_available": bool(tessdata_dir()),
    }
