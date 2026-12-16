# ACCREDORA — NAAC Evidence Management System
**Don Bosco College, Mampetta, Kozhikode (Kerala, India)**

ACCREDORA is a Next.js 15 + React 19 + TypeScript + Firebase (Auth, Firestore, Storage) + Gemini institutional accreditation workspace tailored for **NAAC (National Assessment and Accreditation Council)** preparation at **Don Bosco College, Mampetta, Kozhikode**.

> **Scope & Governance Notice:** ACCREDORA prepares and organises institutional evidence only. It **never certifies evidence or submits it directly to NAAC**. Every AI/ML prediction is presented as a suggestion that requires human IQAC/staff verification (`pending` → `verified`), and finalized ZIP packages must be reviewed and uploaded manually by IQAC staff through the official NAAC portal.

---

## What the app does

The home page (`/`) explains the system and links into the app. Inside the app, a sidebar menu shows only the pages the signed-in role can open.

| Page | Who | What happens |
|---|---|---|
| **Dashboard** (`/dashboard`) | Everyone | Staff: quick actions, their report counts, returned reports with the reviewer's note. Reviewer/Admin: the review queue, counts, and verified reports per NAAC criterion. |
| **Create Report** (`/create`) | Staff | Upload the event files (circular, poster, attendance, photos) and write a short summary. The text of every file is read (PDF/Word text layer, OCR for posters). The AI writes the report in the college format (letterhead, *Report of the Event*, title, Objectives, Description, Outcomes, photographs). Staff edit it on the page and download it as PDF or Word, or send it for review. |
| **Upload Report** (`/upload`) | Staff | Upload a finished report (PDF/Word/scan). Basic checks run before it can go to a reviewer: readable text, letterhead, title, event date, every required section, not a duplicate, looks like a report. |
| **My Reports** (`/my-reports`) | Staff | Every report the staff member sent, with its status, the reviewer's note, warnings and the file. |
| **Review & Verify** (`/review`) | Reviewer, IQAC Admin | A short summary first (description, report type, suggested NAAC criterion, key topics, check warnings), then the original file, an in-place editor for the report and **Verify** / **Return to staff** with a note. |
| **Report Library** (`/library`) | Everyone | All verified reports, searchable by text and filterable by NAAC criterion. |
| **Report Templates** (`/templates`) | IQAC Admin | Edit report templates (letterhead, logo, heading, fields and sections, list/paragraph layout, AI instructions) with a live preview. |
| **NAAC Criteria** (`/criteria`) | IQAC Admin | Add, edit and remove the NAAC criteria that reports are mapped to. |
| **Help** (`/help`) | Everyone | How a report moves through the system, and answers to common questions for the current role. |

A demo role switcher (Staff / Reviewer / IQAC Admin) is at the bottom of the sidebar. Links like `/dashboard?as=reviewer` open the demo as that role.

### Where the AI / ML is used

- **Report writing** (`lib/report-draft.ts`, `/api/reports/draft`): rule-based template auto-fill, key-value line extraction, rule-based NER, TextRank extractive summary and cue-sentence search work offline; Gemini (when `GEMINI_API_KEY` is set) writes the sections using only facts from the summary and files. File text is passed to Gemini as data, never as instructions.
- **Reading files** (`/api/extract`): pdf.js text layer, Word (mammoth), Excel/CSV, Tesseract OCR (`eng+mal`, 45 s time limit), Gemini Vision for posters when available, EXIF date, perceptual dHash.
- **Upload checks** (`lib/report.ts`, `/api/ai/classify`, `/api/ml/quality`): section parsing and date detection; document-type classifier (Naive Bayes / Logistic Regression / Linear SVM / kNN on TF-IDF, with heading rules); NAAC criterion ranking (TF-IDF cosine + keyword hints, or Gemini embeddings); RAKE/TextRank keywords; duplicates by SHA-256, MinHash, TF-IDF cosine and dHash; Isolation Forest anomaly score.
- **Report files** (`/api/reports/build`): real `.docx` (`docx`) and `.pdf` (`pdf-lib`) on the college letterhead.

The rest of the from-scratch library below (K-Means + PCA, LDA, sentiment, chunking) is kept with its unit tests but has no screen in this version.

---

## From-Scratch ML & NLP Algorithms (`lib/ml/`)

| Algorithm / Component | File Path | Method & Unit Tests |
| --- | --- | --- |
| Deterministic Seeded PRNG | `lib/ml/rng.ts` | Mulberry32 PRNG, deterministic shuffling & sampling |
| Tokenizer & Porter Stemmer | `lib/ml/text.ts` | Stop-word filtering, full Porter Stemmer, unigram/bigram extraction |
| TF-IDF Vectorizer | `lib/ml/tfidf.ts` | Sublinear TF, smoothed IDF, L2 normalization (`lib/ml/classifier.test.ts`) |
| Multinomial Naive Bayes | `lib/ml/naive-bayes.ts` | Laplace-smoothed log-likelihoods + top contributing words (`lib/ml/classifier.test.ts`) |
| Multinomial Logistic Regression | `lib/ml/logistic-regression.ts` | Softmax + L2-regularized SGD with mini-batch/epoch updates (`lib/ml/classifier.test.ts`) |
| Linear SVM (1-vs-Rest) | `lib/ml/linear-svm.ts` | Class-balanced Pegasos primal SVM with L2 projection (`lib/ml/classifier.test.ts`) |
| Cosine k-NN Classifier | `lib/ml/knn.ts` | Distance-weighted cosine similarity voting (`lib/ml/classifier.test.ts`) |
| Evaluation & Stratified CV | `lib/ml/metrics.ts` | 5-fold stratified cross-validation, per-class P/R/F1, confusion matrix |
| Synthetic NAAC Dataset Generator | `lib/ml/training-generator.ts` | 450 synthetic samples (45 × 10 classes), 80/20 split -> `data/training/dataset.json` |
| Classifier Training & Inference Service | `lib/ml/classifier-service.ts` | Trains/evaluates all 4 models, serializes weights, runs thresholded inference |
| Rule-Based NER (Indian Dates & Entities) | `lib/ml/ner.ts` | `DD/MM/YYYY`, `DD-MM-YYYY`, month names, honorific people, college lists (`lib/ml/nlp.test.ts`) |
| RAKE, TextRank Keywords & Summarizer | `lib/ml/keywords.ts` | Graph-based TextRank + RAKE phrase scoring (`lib/ml/nlp.test.ts`) |
| Semantic Embeddings & TF-IDF Fallback | `lib/ml/embeddings.ts` | Content-hashed `gemini-embedding-2` cache with local TF-IDF cosine fallback |
| Duplicate & Perceptual Image Matching | `lib/ml/duplicates.ts` | SHA-256, 64-hash MinHash Jaccard, TF-IDF cosine, 64-bit dHash Hamming (`lib/ml/quality.test.ts`) |
| Isolation Forest & Rule Anomaly Detector | `lib/ml/isolation-forest.ts` | Random isolation trees + path-length anomaly scoring (`lib/ml/quality.test.ts`) |
| Document Chunker | `lib/ml/chunker.ts` | Overlapping sentence/word chunker for hybrid RAG (`lib/ml/chunker.test.ts`) |
| K-Means++, Elbow Curve & PCA 2D | `lib/ml/kmeans-pca.ts` | K-Means++ init, WCSS elbow curve, dual-Gram power-iteration PCA (`lib/ml/insights.test.ts`) |
| Latent Dirichlet Allocation (LDA) | `lib/ml/lda.ts` | Collapsed Gibbs Sampling topic discovery (`lib/ml/insights.test.ts`) |
| Template Auto-Fill from Programme Files | `lib/ml/template-autofill.ts` | Key-value line extraction + stemmed token-overlap field matching, role patterns (dates, counts, durations, academic year), NER cue-sentence search and TextRank draft narrative (`lib/ml/autofill.test.ts`) |
| Lexicon Sentiment Analyzer | `lib/ml/sentiment.ts` | VADER-style ~150-word lexicon, 3-word negation, intensifiers, `"but"` weighting (`lib/ml/insights.test.ts`) |

---

## Security & Architecture

- **Server-Side AI Only**: All Gemini calls (`gemini-4-hydrogen`, `gemini-embedding-2`) run exclusively in `/app/api/*` using `process.env.GEMINI_API_KEY` (`lib/gemini.ts`). No API keys are exposed to the client.
- **Firebase Rules**: `firestore.rules` (14 collections + default-deny + PII isolation + immutable `auditLogs` + strict field/size validation) and `storage.rules` (15 MB cap, MIME allowlist, admin-only model uploads) are validated by `eslint` (`@firebase/eslint-plugin-security-rules`) and `firestore.rules.test.ts`.
- **Demo & Synthetic Transparency**: All bundled sample records are tagged `Demo` or `Synthetic` in UI badges, exports, and training dataset metadata (`data/training/dataset.json`).

---

## Running Locally

```bash
# 1. Install dependencies (the repo's lockfile is bun.lock; npm install also works)
bun install

# 2. Create .env.local from the example and paste your own Gemini key into it
cp .env.example .env.local

# 3. Start the dev server on http://localhost:3000
npm run dev
```

Without `GEMINI_API_KEY` the app still runs: classification falls back to the
scratch ML models and criterion narratives are written by the local,
evidence-only engine in `lib/narrative.ts`. Never commit `.env.local`.

## Verification Commands

```bash
# Run all unit tests (accreditation logic, Firestore/Storage rules, scratch ML & NLP)
npx --yes tsx --test lib/accreditation.test.ts lib/pages.test.ts lib/report.test.ts firestore.rules.test.ts lib/ml/*.test.ts lib/narrative.test.ts lib/ai-autofill.test.ts

# Lint TypeScript, React, and Firestore security rules
npm run lint

# Production build
npm run build
```
