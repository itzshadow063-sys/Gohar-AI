# Book script (runs on your Windows PC)

This reads Gohar's book PDFs on **your** computer and keeps only the **text**: page by page, with the number printed on each page, the chapters and the numbered exercise questions. **The PDFs are never uploaded.** Only the small text files it makes are sent to the Gohar AI database.

## One-time setup (about 10 minutes)

1. **Install Python.** Download Python 3.12 from python.org. In the installer, tick **"Add python.exe to PATH"**, then click Install.
2. **Open this folder in a terminal.** Open the `pipeline` folder in File Explorer, click the address bar, type `cmd` and press Enter.
3. **Install the script's helpers:**
   ```
   py -m pip install -r requirements.txt
   ```
4. **Only if a book needs OCR** (old Urdu books made in InPage often store text as pictures; step 1 below tells you):
   - Install **Tesseract OCR for Windows** (the "UB Mannheim" installer). During install, open **Additional language data** and tick **Urdu**.
   - The script finds it in `C:\Program Files\Tesseract-OCR` by itself.

## Step 1: check one English and one Urdu book first

```
py gohar_books.py inspect "D:\Books\Class 5 Science.pdf" --language en
py gohar_books.py inspect "D:\Books\Class 5 Urdu.pdf" --language ur
```

It prints a short report and writes a sample of the text to `out\inspect-....txt`. **Open that file:**
- If the words read correctly (Urdu letters, not boxes or strange symbols), the book is fine.
- If it says *"needs OCR"* or the Urdu looks garbled, install Tesseract (setup step 4). The script will then read those pages from the page image.

## Step 2: list all the books

```
py gohar_books.py catalog "D:\Books"
```

This makes **`books.csv`**. Open it in Excel and check every row:

| Column | What to put | Example |
|---|---|---|
| `book_id` | short unique name: small letters, numbers, dashes | `c5-science-punjab` |
| `class_id` | `1` to `12`, or `nursery`, `kg`, `prep`, `playgroup` | `5` |
| `subject_id` | `english`, `urdu`, `math`, `science`, `general_science`, `social_studies`, `islamiat`, `ethics`, `computer`, `general_knowledge`, `pak_studies`, `history`, `geography`, `physics`, `chemistry`, `biology`, `art` | `science` |
| `syllabus` / `syllabus_ur` | only if the same class and subject has more than one book | `Punjab` / `پنجاب` |
| `title_en` / `title_ur` | the book's title | `Science 5` / `سائنس 5` |
| `language` | `en` for English-medium, `ur` for Urdu-medium | `en` |
| `include` | `yes` or `no` | `yes` |

Save it as CSV (keep the name `books.csv`).

## Step 3: read all the books

```
py gohar_books.py extract --books books.csv --root "D:\Books"
py gohar_books.py report
```

- Books without OCR take a minute or two each. OCR pages are slower (a few seconds per page).
- If the script stops, run the same command again: finished books are skipped.
- The **report** lists pages, chapters and questions for each book, plus any warnings.

**Spot-check two or three books:** open `out\<book_id>.json` and compare a few `printed_page` numbers and exercise questions with the real book.

## Step 4: make the upload files

```
py gohar_books.py sql
```

This writes `out\sql\<book_id>.sql` (text only). These files are uploaded to the database by `wrangler d1 execute` (Claude does this with you). Loading a book again replaces its old text and clears answers saved for the old text.

## If something looks wrong

| You see | What it means | What to do |
|---|---|---|
| "No printed page numbers found" | the page numbers are images or unusual | check a few pages; send the report to Claude |
| "No chapters found" | headings are not "Chapter 1 / Unit 1 / باب 1 / سبق 1" | answers still work; tell Claude the heading word so chapters show correctly |
| Very few questions found | the exercise heading uses other words | tell Claude the heading word used in the book |
| "OCR failed" | Tesseract or its Urdu data is missing | redo setup step 4 |
