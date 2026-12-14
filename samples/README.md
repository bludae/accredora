# Sample files for testing and the demo

These files are made up for testing ACCREDORA. Every person, company and
number in them is fictional. Use them to try each feature, or to show the
project in a viva, without using real college documents.

| File | What it is | Try it in |
|---|---|---|
| `01-circular-national-seminar.pdf` | Circular for a national seminar on AI in Education | Upload Evidence, Create Report |
| `02-seminar-report-notes.docx` | Coordinator's rough notes after the seminar | Create Report (with 01 and 03) |
| `03-attendance-sheet.xlsx` | Attendance list for the seminar | Create Report (participant count) |
| `04-feedback-responses.csv` | Student feedback on the seminar | Upload Evidence |
| `05-iqac-meeting-minutes.docx` | Minutes of an IQAC meeting | Upload Evidence (type: meeting minutes, criterion 6.1) |
| `06-mou-brightpath.pdf` | MoU with a software company | Upload Evidence (type: MoU, criterion 3.1) |
| `07-fdp-participation-certificate.pdf` | Faculty development programme certificate | Upload Evidence (type: certificate, criterion 6.2) |
| `08-nss-poster.png` | Poster for an NSS awareness rally (an image) | Upload Evidence, Create Report (needs OCR or Gemini) |
| `09-nss-rally-notes.txt` | Notes from the NSS rally | Upload Evidence (type: activity report, criterion 3.2) |

## A quick end-to-end test

1. **Create Report** → *Event Report* → **Add files** → choose 01, 02, 03 and 04 →
   **Suggest values from these files** → **Fill empty fields** → check each value →
   **Generate DOCX & PDF** → download both.
2. **Upload Evidence** → choose 06 → **Suggest type & criterion** → it should say
   *MoU* and suggest criterion *3.1* → **Save**.
3. **Review & Verify** (as the admin) → verify or return the file you saved.

The poster (08) is an image, so it is read with OCR (Tesseract) or, when a
Gemini key is set, with Gemini. Without either, its text cannot be read.
