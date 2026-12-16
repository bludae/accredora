# Sample files for testing and the demo

These files are made up for testing ACCREDORA. Every person, company and
number in them is fictional. Use them to try each feature, or to show the
project in a viva, without using real college documents.

| File | What it is | Try it in |
|---|---|---|
| `01-circular-national-seminar.pdf` | Circular for a national seminar on AI in Education | Create Report |
| `02-seminar-report-notes.docx` | Coordinator's rough notes after the seminar | Create Report (with 01 and 03) |
| `03-attendance-sheet.xlsx` | Attendance list for the seminar | Create Report (participant count) |
| `04-feedback-responses.csv` | Student feedback on the seminar | Create Report (outcomes) |
| `05-iqac-meeting-minutes.docx` | Minutes of an IQAC meeting | Upload Report (fails the checks: not an event report) |
| `06-mou-brightpath.pdf` | MoU with a software company | Upload Report (fails the checks: no Objectives/Outcomes) |
| `07-fdp-participation-certificate.pdf` | Faculty development programme certificate | Upload Report (fails the checks) |
| `08-nss-poster.png` | Poster for an NSS awareness rally (an image) | Create Report (needs OCR or Gemini) |
| `09-nss-rally-notes.txt` | Notes from the NSS rally | Create Report |

## A quick end-to-end test

1. As **Staff**: **Create Report** → *Event Report* → add 01, 02, 03 and 04 → write two or
   three lines about the seminar → **Write the report** → read and fix the draft →
   **Download PDF** → **Check & send for review** → **Send to reviewer**.
2. As **Staff**: **Upload Report** → choose 06 → the checks should stop it (it is an MoU,
   not a report).
3. Switch to **Reviewer** → **Review & Verify** → open the report → read the summary →
   **View & edit report** → **Save changes** → **Verify** (or **Return to staff** with a note).
4. Switch to **IQAC Admin** → **Report Templates** → change the letterhead or a
   section → **Preview**. **NAAC Criteria** holds the criteria list.
5. Back as **Staff**, open **Dashboard** or **My Reports** to see the reviewer's decision,
   and **Report Library** to find verified reports by NAAC criterion.

The poster (08) is an image, so it is read with OCR (Tesseract) or, when a
Gemini key is set, with Gemini. Without either, its text cannot be read.
