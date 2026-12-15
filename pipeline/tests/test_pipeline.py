import json
import os
import sqlite3
import sys

import pymupdf
import pytest

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from gohar_pipeline.chapters import finalize, heading_on_page, to_number  # noqa: E402
from gohar_pipeline.chunk import passages  # noqa: E402
from gohar_pipeline.extract import extract_book  # noqa: E402
from gohar_pipeline.pages import assign_printed_numbers, number_candidates, repeated_lines  # noqa: E402
from gohar_pipeline.questions import find_questions, split_inline  # noqa: E402
from gohar_pipeline.sqlout import book_sql, q  # noqa: E402
from gohar_pipeline.text import clean, looks_unreadable, normalize_for_match, numbers_signature  # noqa: E402

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))


# ---------- printed page numbers ----------

def test_number_candidates():
    assert number_candidates(["Science 5"], ["63"]) == [63]
    assert number_candidates([], ["- 63 -"]) == [63]
    assert number_candidates([], ["Page 7"]) == [7]
    assert number_candidates([], ["۶۳"]) == [63]
    assert number_candidates(["صفحہ ۱۲"], []) == [12]
    assert number_candidates([], ["Chapter 3 Plants"]) == []


def test_printed_numbers_follow_offset_and_fill_gaps():
    # cover, contents, then printed 1..6 with a full-page picture (no number) at index 5
    cands = [[], [], [1], [2], [3], [], [5], [6]]
    assert assign_printed_numbers(cands) == [None, None, 1, 2, 3, 4, 5, 6]


def test_printed_numbers_ignore_stray_numbers():
    # page index 4 shows "1947" in its footer as well as the real number 3
    cands = [[1], [2], [3], [4], [5, 1947], [6], [7]]
    out = assign_printed_numbers(cands)
    assert out == [1, 2, 3, 4, 5, 6, 7]


def test_printed_numbers_with_a_wrong_reading():
    cands = [[10], [11], [12], [99], [14], [15]]
    assert assign_printed_numbers(cands) == [10, 11, 12, 13, 14, 15]


def test_no_numbers_at_all():
    assert assign_printed_numbers([[], [], []]) == [None, None, None]


def test_running_headers_found():
    pages = [["Science 5", f"text {i}", str(i)] for i in range(10)]
    assert "Science 5" in repeated_lines(pages)
    assert "5" not in repeated_lines(pages)


# ---------- chapters ----------

def test_chapter_headings():
    assert heading_on_page(["Chapter 4: Plants and Their Food"]) == (4, "Plants and Their Food")
    assert heading_on_page(["Unit 2", "Matter"]) == (2, "Matter")
    assert heading_on_page(["Lesson Three - Our Earth"]) == (3, "Our Earth")
    assert heading_on_page(["باب 2: ہمارا ماحول"]) == (2, "ہمارا ماحول")
    assert heading_on_page(["سبق نمبر ۳", "پانی کا چکر"]) == (3, "پانی کا چکر")
    assert heading_on_page(["The plant needs water."]) is None
    assert to_number("iv") == 4 and to_number("twelve") == 12 and to_number("سوم") == 3


def test_chapter_ranges():
    ch = finalize([{"number": 1, "title": "A", "start_page": 1}, {"number": 2, "title": "B", "start_page": 9}], 20)
    assert ch[0]["end_page"] == 8 and ch[1]["end_page"] == 20


# ---------- exercise questions ----------

def test_questions_in_exercise_only():
    pages = [
        {"printed_page": 61, "chapter": 4, "lines": ["1. Plants make food.", "2. They need light."]},
        {"printed_page": 63, "chapter": 4, "lines": ["Exercise", "1. What is photosynthesis?", "2. Name the three things a plant", "needs to make food.", "3. What is the job of chlorophyll?"]},
        {"printed_page": 64, "chapter": 4, "lines": ["4. Fill in the blank: Tiny holes are ____.", "(a) leaves", "(b) roots", "5. Answer these:", "(a) What do roots take in?", "(b) Why are leaves green?"]},
        {"printed_page": 65, "chapter": 5, "lines": ["1. This is chapter 5 text, not an exercise."]},
    ]
    qs = find_questions(pages)
    got = [(x["printed_page"], x["number"]) for x in qs]
    assert got == [(63, "1"), (63, "2"), (63, "3"), (64, "4"), (64, "5"), (64, "5a"), (64, "5b")]
    assert qs[1]["text"] == "Name the three things a plant needs to make food."
    assert qs[3]["text"] == "Fill in the blank: Tiny holes are ____. (a) leaves (b) roots"


def test_urdu_questions():
    pages = [{"printed_page": 11, "chapter": 1, "lines": ["مشق", "۱۔ پاکستان کب آزاد ہوا؟", "۲۔ پاکستان کا دارالحکومت کون سا شہر ہے؟", "(الف) لاہور", "(ب) اسلام آباد"]}]
    qs = find_questions(pages)
    assert [x["number"] for x in qs] == ["1", "2"]
    assert qs[0]["text"] == "پاکستان کب آزاد ہوا؟"
    assert qs[1]["text"].endswith("(الف) لاہور (ب) اسلام آباد")


def test_inline_questions():
    assert split_inline("Exercise. 1. What is X? 2. Name Y.") == ["Exercise. ", "1. What is X?", "2. Name Y."]
    assert split_inline("In 1947 Pakistan was made. 1955 came later.") == ["In 1947 Pakistan was made. 1955 came later."]


# ---------- text ----------

def test_clean_and_unreadable():
    assert clean("pho-\ntosynthesis  is   good") == "photosynthesis is good"
    assert looks_unreadable("", "en")
    assert looks_unreadable("ÛÚ¾ÃÂ ÅÆÇÈ ÉÊËÌ ÍÎÏÐ ÑÒÓÔ ÕÖØÙ ÚÛÜÝ abc", "ur")
    assert not looks_unreadable("پاکستان ہمارا پیارا وطن ہے۔ یہ چودہ اگست کو آزاد ہوا۔", "ur")
    assert looks_unreadable("Pakistan is our beloved homeland and we love it a lot.", "ur")
    assert not looks_unreadable("Pakistan is our beloved homeland and we love it a lot.", "en")


def test_same_normalisation_as_server():
    assert normalize_for_match("  Hellooo!!!  Sir, ") == "hello sir"
    assert normalize_for_match("pi is 3.14.") == "pi is 3.14"
    assert numbers_signature("radius 5 and height 7") == "5|7"
    assert numbers_signature("1/2 + 3/4") == "1/2|3/4"
    assert numbers_signature("5.0 and 05") == "5|5"
    assert numbers_signature("1,000 rupees") == "1000"
    assert numbers_signature("رداس ۵ ہے") == "5"


def test_passages():
    text = " ".join(f"Sentence number {i} is here." for i in range(80))
    ps = passages(text)
    assert all(len(p) <= 900 for p in ps)
    assert len(ps) > 2
    assert passages("short") == ["short"]


# ---------- SQL ----------

def test_sql_quotes_and_loads_into_sqlite():
    assert q("it's") == "'it''s'"
    assert q(None) == "NULL"
    with open(os.path.join(ROOT, "api", "fixtures", "demo-books.json"), encoding="utf-8") as f:
        demo = json.load(f)["books"][0]
    db = sqlite3.connect(":memory:")
    for name in sorted(os.listdir(os.path.join(ROOT, "api", "migrations"))):
        with open(os.path.join(ROOT, "api", "migrations", name), encoding="utf-8") as f:
            db.executescript(f.read())
    db.execute("INSERT INTO classes VALUES ('5','Class 5','x',1) ON CONFLICT DO NOTHING")
    for _ in range(2):  # loading twice must work and bump the text version
        for stmt in book_sql(demo):
            db.execute(stmt)
    assert db.execute("SELECT text_version FROM books WHERE id = 'demo-c5-science'").fetchone()[0] == 2
    assert db.execute("SELECT COUNT(*) FROM pages WHERE book_id = 'demo-c5-science'").fetchone()[0] == 6
    assert db.execute("SELECT COUNT(*) FROM passages_fts WHERE passages_fts MATCH 'chlorophyll'").fetchone()[0] >= 1
    assert db.execute("SELECT COUNT(*) FROM questions WHERE book_id = 'demo-c5-science'").fetchone()[0] == 7
    assert db.execute("SELECT book_text_version FROM answers WHERE printed_page = 63 AND question_no = '2' AND lang = 'en' ORDER BY id DESC").fetchone()[0] == 2


# ---------- whole PDF ----------

def make_pdf(path):
    doc = pymupdf.open()
    def page(lines, number=None, header="Science 5 (Demo)"):
        p = doc.new_page(width=595, height=842)
        p.insert_text((60, 40), header, fontsize=9)
        y = 120
        for line in lines:
            p.insert_text((60, y), line, fontsize=12)
            y += 20
        if number is not None:
            p.insert_text((290, 815), str(number), fontsize=10)
    page(["SCIENCE 5", "Gohar Publishers"], header="")
    page(["Contents", "Chapter 1 Plants .... 1", "Chapter 2 Water .... 4"])
    page(["Chapter 1: Plants", "Green plants make their own food by photosynthesis.", "They need sunlight, water and carbon dioxide."], 1)
    page(["Leaves have chlorophyll. Roots take in water."], 2)
    page(["Exercise", "1. What is photosynthesis?", "2. Name the three things a plant needs", "to make food."], 3)
    page(["Chapter 2: Water", "The sun heats water and it evaporates."], 4)
    page(["Exercise", "1. What is evaporation?"], 5)
    doc.save(path)


def test_extract_whole_pdf(tmp_path):
    pdf = str(tmp_path / "science5.pdf")
    make_pdf(pdf)
    data = extract_book(pdf, {"id": "t", "language": "en"}, ocr="never", log=lambda m: None)
    assert [p["printed_page"] for p in data["pages"]] == [1, 2, 3, 4, 5]
    assert data["pages"][0]["pdf_index"] == 3
    assert [(c["number"], c["title"], c["start_page"], c["end_page"]) for c in data["chapters"]] == [(1, "Plants", 1, 3), (2, "Water", 4, 5)]
    assert [(x["printed_page"], x["number"], x["chapter"]) for x in data["questions"]] == [(3, "1", 1), (3, "2", 1), (5, "1", 2)]
    assert data["questions"][1]["text"] == "Name the three things a plant needs to make food."
    assert all("Science 5 (Demo)" not in p["text"] for p in data["pages"])  # running header removed


# ---------- model answers and teacher notes ----------
from gohar_pipeline.answerkey import mark_book, parse_answer_key, passage_source  # noqa: E402
from gohar_pipeline.sqlout import book_sql  # noqa: E402


def _answer_book():
    pages = [{"printed_page": n, "pdf_index": n, "chapter": 1, "text": f"Lesson text page {n}."} for n in range(1, 9)]
    pages[1]["text"] = "Teaching Focus\nTeach place value step by step."
    pages[2]["text"] = "EXERCISE 1.1\nA Write the following numbers in words.\n(1)\n3,245,816\n(2)\n5,708,024\nB Write in numerals.\n(1) Four million"
    pages[6]["text"] = "Answers\nExercise 1.1\nA.\n(1)\nThree million two hundred forty-five\nthousand eight hundred sixteen\n(2)\nFive million seven hundred eight thousand twenty-four\nB.\n(1)\n4,000,000"
    pages[7]["text"] = "Answers\nExercise 1.2\nA.\n(1) 508,575\n(2) 766,210\n(3) 404,450"
    return {"book": {"id": "t-math", "class_id": "5", "subject_id": "math", "title_en": "Math 5", "title_ur": "", "language": "en"}, "pages": pages}


def test_answer_key_is_parsed():
    key = parse_answer_key([{"printed_page": 9, "text": "Answers\nExercise 1.1\nA.\n(1) 7\n(2) 9\nB.\n(1) yes"}])
    assert key == {"1.1": {"A": "(1) 7 (2) 9", "B": "(1) yes"}}


def test_mark_book_finds_model_answers_and_teacher_notes():
    d = mark_book(_answer_book())
    assert [p["source"] for p in d["pages"][-2:]] == ["answers", "answers"]
    assert d["pages"][0]["source"] == "text"
    parts = {x["ref"]: x for x in d["extra_passages"]}
    a = parts["Exercise 1.1 part A"]
    assert a["printed_page"] == 3  # filed under the exercise's own page
    assert "Write the following numbers in words" in a["text"] and "Three million two hundred forty-five thousand" in a["text"]
    assert a["text"].startswith("MODEL ANSWERS")
    assert "Exercise 1.1 part B" in parts
    assert parts["Exercise 1.2 part A"]["printed_page"] == 8  # exercise page unknown: the answer page
    assert d["stats"]["exercises_with_answers"] == 2
    assert passage_source("text", "Teaching Focus Teach place value") == "teacher"
    assert passage_source("text", "Plants make food.") == "text"


def test_sql_writes_sources():
    sql = "\n".join(book_sql(mark_book(_answer_book())))
    assert "'teacher');" in sql and "'answers');" in sql
    assert "MODEL ANSWERS from the book''s answer key. Exercise 1.1 part A (page 3)." in sql


# ---------- Urdu stored backwards ----------
from gohar_pipeline.answerkey import has_teacher_material  # noqa: E402
from gohar_pipeline.visual_urdu import best_line, fix_line, looks_reversed  # noqa: E402


def _chars(spec):
    """spec: [(text, right_edge)] in PDF order."""
    return [{"c": c, "bbox": (0, 0, edge, 0)} for c, edge in spec]


def test_backwards_urdu_is_repaired():
    # "پڑھنے سے پہلے" as such a PDF stores it: "ڑپےنھ ےس ےلہپ"; each joined group shares a right edge
    spec = [("ڑ", 328.7), ("پ", 328.7), ("ے", 320.4), ("ن", 320.4), ("ھ", 320.4), (" ", 304.3),
            ("ے", 304.0), ("س", 304.0), (" ", 288.4), ("ے", 288.1), ("ل", 288.1), ("ہ", 288.1), ("پ", 288.1)]
    assert fix_line(_chars(spec)) == "پڑھنے سے پہلے"
    assert best_line(_chars(spec)) == "پڑھنے سے پہلے"
    # "جماعت" stored as "امجتع", with a vowel mark kept on its letter
    assert fix_line(_chars([("ا", 137.2), ("م", 137.2), ("ج", 137.2), ("ت", 129.1), ("ع", 129.1)])) == "جماعت"


def test_correct_urdu_lines_are_kept():
    # a line already in reading order: every letter its own edge -> unchanged
    line = "یہ کتاب میں ہے"
    spec = [(c, 300 - i * 5) for i, c in enumerate(line)]
    assert best_line(_chars(spec)) == line
    assert best_line(_chars([("A", 10), ("b", 20)])) == "Ab"


def test_reversed_book_is_detected():
    assert looks_reversed(" ".join(["ےس ںیکسی ےلہپ ہک"] * 20))
    assert not looks_reversed(" ".join(["سے پہلے کہ سکیں"] * 20))


def test_teacher_markers():
    for t in ["Teacher’s Note: read aloud", "Teacher's Corner", "Dear Teachers!", "For Teachers", "Teachers, help students", "اساتذہ کے لیے"]:
        assert has_teacher_material(t), t
    assert not has_teacher_material("Asad’s teacher asked the class")
