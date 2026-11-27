"""
Gohar AI book pipeline (run on the Windows PC that has the PDFs).

  py gohar_books.py inspect  "D:\\Books\\Class 5 Science.pdf" --language en
  py gohar_books.py catalog  "D:\\Books"                  -> books.csv (check it in Excel)
  py gohar_books.py extract  --books books.csv            -> out\\<book>.json
  py gohar_books.py report                               -> summary of every book
  py gohar_books.py sql                                  -> out\\sql\\*.sql (to upload)

Only TEXT is written. The PDFs never leave this computer.
"""
import argparse
import csv
import glob
import json
import os
import re
import sys
from concurrent.futures import ProcessPoolExecutor, as_completed

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from gohar_pipeline.sqlout import book_sql, write_sql  # noqa: E402

CSV_FIELDS = ["file", "book_id", "class_id", "subject_id", "syllabus", "syllabus_ur", "title_en", "title_ur", "language", "include"]
SUBJECT_WORDS = [
    ("general_science", ["general science"]),
    ("science", ["science", "سائنس"]),
    ("math", ["math", "maths", "mathematics", "ریاضی"]),
    ("english", ["english", "انگریزی"]),
    ("urdu", ["urdu", "اردو"]),
    ("islamiat", ["islamiat", "islamiyat", "islamic", "اسلامیات"]),
    ("social_studies", ["social", "معاشرتی"]),
    ("computer", ["computer", "ict", "کمپیوٹر"]),
    ("general_knowledge", ["general knowledge", "gk", "معلومات"]),
    ("pak_studies", ["pak studies", "pakistan studies", "مطالعہ پاکستان"]),
    ("ethics", ["ethics", "اخلاقیات"]),
    ("history", ["history", "تاریخ"]),
    ("geography", ["geography", "جغرافیہ"]),
    ("physics", ["physics", "طبیعیات"]),
    ("chemistry", ["chemistry", "کیمیا"]),
    ("biology", ["biology", "حیاتیات"]),
    ("art", ["art", "drawing", "آرٹ"]),
]
SUBJECT_UR = {"science": "سائنس", "general_science": "جنرل سائنس", "math": "ریاضی", "english": "انگریزی", "urdu": "اردو", "islamiat": "اسلامیات", "social_studies": "معاشرتی علوم", "computer": "کمپیوٹر", "general_knowledge": "معلومات عامہ", "pak_studies": "مطالعہ پاکستان", "ethics": "اخلاقیات", "history": "تاریخ", "geography": "جغرافیہ", "physics": "طبیعیات", "chemistry": "کیمیا", "biology": "حیاتیات", "art": "آرٹ"}
SYLLABI = ["punjab", "sindh", "kpk", "balochistan", "federal", "fbise", "oxford", "cambridge", "snc", "national"]


def out_dir(args) -> str:
    d = os.path.abspath(args.out)
    os.makedirs(d, exist_ok=True)
    return d


def guess_row(path: str, root: str) -> dict:
    name = os.path.splitext(os.path.basename(path))[0]
    low = name.lower().replace("_", " ").replace("-", " ")
    cls = ""
    m = re.search(r"(?:class|grade|g|jamat)\s*(\d{1,2})|\b(\d{1,2})(?:st|nd|rd|th)\b|\b(\d{1,2})\b", low)
    if m:
        cls = next(g for g in m.groups() if g)
    for k in ["nursery", "kg", "prep", "playgroup"]:
        if k in low:
            cls = k
    subject = next((sid for sid, words in SUBJECT_WORDS if any(w in low for w in words)), "")
    syllabus = next((s for s in SYLLABI if s in low), "")
    lang = "ur" if subject in ("urdu", "islamiat") or re.search(r"[\u0600-\u06FF]", name) or "urdu medium" in low else "en"
    book_id = "-".join(x for x in [f"c{cls}" if cls else "", subject, syllabus] if x) or re.sub(r"[^a-z0-9]+", "-", low).strip("-")
    title_en = f"{subject.replace('_', ' ').title()} {cls}".strip()
    return {
        "file": os.path.relpath(path, root),
        "book_id": book_id,
        "class_id": cls,
        "subject_id": subject,
        "syllabus": syllabus.title() if syllabus else "",
        "syllabus_ur": "",
        "title_en": title_en,
        "title_ur": f"{SUBJECT_UR.get(subject, '')} {cls}".strip(),
        "language": lang,
        "include": "yes",
    }


def cmd_catalog(args):
    root = os.path.abspath(args.folder)
    files = sorted(glob.glob(os.path.join(root, "**", "*.pdf"), recursive=True))
    rows = [guess_row(f, root) for f in files]
    ids = {}
    for r in rows:
        ids[r["book_id"]] = ids.get(r["book_id"], 0) + 1
    for r in rows:
        if ids[r["book_id"]] > 1:
            r["book_id"] += "-CHECK"
    with open(args.csv, "w", encoding="utf-8-sig", newline="") as f:
        w = csv.DictWriter(f, fieldnames=CSV_FIELDS)
        w.writeheader()
        w.writerows(rows)
    print(f"{len(rows)} PDFs listed in {args.csv}.")
    print("Open it in Excel and check every row: class_id, subject_id, syllabus, titles, language (en/ur).")
    print("book_id must be unique (letters, numbers, dashes). Rows ending in -CHECK share an id and need a syllabus.")
    print(f"Set the folder in the 'extract' step with --root \"{root}\".")


def cmd_inspect(args):
    from gohar_pipeline.extract import inspect_pdf

    r = inspect_pdf(args.pdf, args.language)
    d = out_dir(args)
    sample_path = os.path.join(d, "inspect-" + re.sub(r"[^\w-]+", "_", os.path.splitext(r["file"])[0]) + ".txt")
    with open(sample_path, "w", encoding="utf-8") as f:
        for s in r["samples"]:
            f.write(f"===== PDF page {s['pdf_page']} =====\n{s['text']}\n\n")
    print(json.dumps({k: v for k, v in r.items() if k != "samples"}, ensure_ascii=False, indent=2))
    print(f"\nSample text written to: {sample_path}")
    print("Open it: if the Urdu reads correctly, the text layer is fine. If it is boxes or strange letters, the book needs OCR.")


def read_books_csv(path: str) -> list:
    with open(path, encoding="utf-8-sig", newline="") as f:
        rows = [r for r in csv.DictReader(f)]
    good = []
    for r in rows:
        if (r.get("include") or "yes").strip().lower() not in ("yes", "y", "1", "true"):
            continue
        r = {k: (v or "").strip() for k, v in r.items()}
        if not re.fullmatch(r"[a-z0-9][a-z0-9-]{1,60}", r["book_id"]):
            raise SystemExit(f"Bad book_id '{r['book_id']}' (use small letters, numbers and dashes)")
        if not r["class_id"] or not r["subject_id"]:
            raise SystemExit(f"Row for {r['file']}: class_id and subject_id are needed")
        if r["language"] not in ("en", "ur"):
            raise SystemExit(f"Row for {r['file']}: language must be en or ur")
        good.append(r)
    ids = [r["book_id"] for r in good]
    dup = {i for i in ids if ids.count(i) > 1}
    if dup:
        raise SystemExit(f"book_id used twice: {', '.join(sorted(dup))}")
    return good


def _extract_one(pdf: str, row: dict, ocr: str, dpi: int, dest: str) -> str:
    from gohar_pipeline.extract import extract_book

    meta = {k: row[k] for k in ["class_id", "subject_id", "syllabus", "syllabus_ur", "title_en", "title_ur", "language"]}
    meta["id"] = row["book_id"]
    data = extract_book(pdf, meta, ocr=ocr, dpi=dpi, log=lambda m: print(m, flush=True))
    with open(dest, "w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False, indent=1)
    s = data["stats"]
    return f"{row['book_id']}: {s['numbered_pages']} pages, {s['chapters']} chapters, {s['questions']} questions, {s['ocr_pages']} OCR pages" + (
        f"  WARN: {'; '.join(data['warnings'])}" if data["warnings"] else ""
    )


def cmd_extract(args):
    rows = read_books_csv(args.books)
    root = os.path.abspath(args.root or os.path.dirname(os.path.abspath(args.books)))
    d = out_dir(args)
    jobs = []
    for r in rows:
        pdf = r["file"] if os.path.isabs(r["file"]) else os.path.join(root, r["file"])
        dest = os.path.join(d, f"{r['book_id']}.json")
        if not os.path.exists(pdf):
            print(f"MISSING: {pdf}")
            continue
        if os.path.exists(dest) and not args.force:
            print(f"skip {r['book_id']} (already done; use --force to redo)")
            continue
        if args.only and r["book_id"] not in args.only:
            continue
        jobs.append((pdf, r, dest))
    print(f"{len(jobs)} books to read with {args.workers} worker(s). OCR: {args.ocr}.")
    if args.workers <= 1:
        for pdf, r, dest in jobs:
            print(_extract_one(pdf, r, args.ocr, args.dpi, dest), flush=True)
        return
    with ProcessPoolExecutor(max_workers=args.workers) as ex:
        futs = {ex.submit(_extract_one, pdf, r, args.ocr, args.dpi, dest): r["book_id"] for pdf, r, dest in jobs}
        for f in as_completed(futs):
            try:
                print(f.result(), flush=True)
            except Exception as e:
                print(f"FAILED {futs[f]}: {e}", flush=True)


def load_outputs(d: str) -> list:
    books = []
    for p in sorted(glob.glob(os.path.join(d, "*.json"))):
        with open(p, encoding="utf-8") as f:
            data = json.load(f)
        if isinstance(data, dict) and "book" in data and "pages" in data:
            books.append(data)
        elif isinstance(data, dict) and "books" in data:  # several books in one file (e.g. demo data)
            books.extend(data["books"])
    return books


def cmd_report(args):
    books = load_outputs(out_dir(args))
    print(f"{'book':34} {'pages':>6} {'chap':>5} {'ques':>5} {'ocr':>5} {'urdu':>6}  warnings")
    for b in books:
        s = b.get("stats", {})
        print(f"{b['book']['id'][:34]:34} {len(b['pages']):>6} {len(b.get('chapters', [])):>5} {len(b.get('questions', [])):>5} {s.get('ocr_pages', 0):>5} {s.get('urdu_ratio', 0):>6}  {'; '.join(b.get('warnings', []))}")
    print("\nCheck a few pages by hand: open out\\<book>.json and compare 'printed_page' with the real book.")


def cmd_sql(args):
    d = out_dir(args)
    books = load_outputs(args.input or d)
    if not books:
        raise SystemExit("No book files found. Run 'extract' first.")
    sql_dir = os.path.join(d, "sql")
    os.makedirs(sql_dir, exist_ok=True)
    total = 0
    for b in books:
        path = os.path.join(sql_dir, f"{b['book']['id']}.sql")
        total += write_sql([b], path)
    write_sql(books, os.path.join(sql_dir, "all-books.sql"))
    print(f"Wrote {len(books)} book files to {sql_dir} ({total} lines).")
    print("Upload one book:  npx wrangler d1 execute gohar-ai --remote --file out\\sql\\<book>.sql")


def main(argv=None):
    p = argparse.ArgumentParser(description="Gohar AI book pipeline")
    p.add_argument("--out", default="out", help="output folder (default: out)")
    sub = p.add_subparsers(dest="cmd", required=True)
    a = sub.add_parser("inspect", help="check one PDF (readable text or OCR needed?)")
    a.add_argument("pdf")
    a.add_argument("--language", choices=["en", "ur"], default="en")
    a.set_defaults(fn=cmd_inspect)
    a = sub.add_parser("catalog", help="list PDFs in a folder into books.csv")
    a.add_argument("folder")
    a.add_argument("--csv", default="books.csv")
    a.set_defaults(fn=cmd_catalog)
    a = sub.add_parser("extract", help="read every book in books.csv")
    a.add_argument("--books", default="books.csv")
    a.add_argument("--root", help="folder the 'file' column is relative to")
    a.add_argument("--ocr", choices=["auto", "always", "never"], default="auto")
    a.add_argument("--dpi", type=int, default=300)
    a.add_argument("--workers", type=int, default=max(1, (os.cpu_count() or 2) - 1))
    a.add_argument("--force", action="store_true")
    a.add_argument("--only", nargs="*", help="only these book_ids")
    a.set_defaults(fn=cmd_extract)
    a = sub.add_parser("report", help="summary of extracted books")
    a.set_defaults(fn=cmd_report)
    a = sub.add_parser("sql", help="write the database import files")
    a.add_argument("--input", help="folder with book JSON files (default: --out)")
    a.set_defaults(fn=cmd_sql)
    args = p.parse_args(argv)
    args.fn(args)


if __name__ == "__main__":
    main()
