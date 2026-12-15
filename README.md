# ACCREDORA — NAAC Evidence Management System
**Don Bosco College, Mampetta, Kozhikode (Kerala, India)**

ACCREDORA is a Next.js 15 + React 19 + TypeScript + Firebase (Auth, Firestore, Storage) + Gemini institutional accreditation workspace tailored for **NAAC (National Assessment and Accreditation Council)** preparation at **Don Bosco College, Mampetta, Kozhikode**.

> **Scope & Governance Notice:** ACCREDORA prepares and organises institutional evidence only. It **never certifies evidence or submits it directly to NAAC**. Every AI/ML prediction is presented as a suggestion that requires human IQAC/staff verification (`pending` → `verified`), and finalized ZIP packages must be reviewed and uploaded manually by IQAC staff through the official NAAC portal.

---

## Core Capabilities

1. **NAAC Framework & Criteria Management (`C1`–`C7`)**
   - Ships with clearly marked placeholder criteria for NAAC Criteria 1–7, CSV bulk import/export, and an Admin College Lists editor (Departments, Campus Venues, Organisations).
   - Preserves Role-Based Access Control (**Admin / IQAC**, **Staff / Department Coordinator**, **External / NAAC Reviewer**) and an immutable real-time Activity Audit Log.
2. **Real File Storage & Server-Side Text Extraction**
   - Supports up to 15 MB uploads (`.pdf`, `.docx`, `.xlsx`, `.csv`, `.txt`, `.md`, `.json`, `.jpg`, `.jpeg`, `.png`, `.webp`) with SHA-256 hashing and Firebase Storage sync.
   - Extracts text server-side via `pdfjs-dist`, `mammoth`, `xlsx`, `tesseract.js` OCR (`eng+mal` with fallback to `eng`), image EXIF dates via `exifr`, and 64-bit perceptual `dHash` via `jimp` (capped at 20,000 characters).
3. **From-Scratch Classical ML & NLP Pipeline (`lib/ml/`)**
   - Every core ML/NLP algorithm is implemented from scratch in pure TypeScript with comments and `node:test` unit tests — no black-box ML packages.
   - **Confidential / Local-Only Mode**: Toggleable in ML Model Lab and per-document upload so sensitive documents run strictly on local TypeScript algorithms without sending text to Gemini.
4. **Quality Assurance Checks**
   - Exact SHA-256 duplicates, 64-hash MinHash + Jaccard near-duplicates, TF-IDF cosine duplicates, and perceptual `dHash` image duplicates.
   - From-scratch Isolation Forest + rule checks (future date, EXIF vs. document date gap > 14 days, short text, low OCR confidence, missing key entities).
   - Optional Gemini Vision photo type classification & captioning, plus event-report linking.
5. **Semantic Search & Grounded NAAC RAG Assistant**
   - Document chunking, hybrid Gemini-embedding / TF-IDF filtered search, and a strictly grounded assistant that cites exact repository file names and explicitly calls out missing evidence.
6. **Institutional Insights Workbench**
   - K-Means++ clustering with Elbow WCSS curve & 2D PCA projection, Collapsed Gibbs Sampling LDA topic modeling, VADER-style feedback sentiment analysis, and side-by-side TextRank Extractive vs. Gemini Abstractive summaries.
7. **Standardized NAAC Document Templates (DOCX + PDF) & Submission Package (ZIP)**
   - **Programme files → filled report:** staff attach a programme's circular, brochure, attendance sheet or notes; text is extracted (text layer / OCR) and the from-scratch auto-fill suggests a value for each template field with a confidence level and source file. Suggestions run locally and are only applied after staff review; the files are listed in the report as numbered annexures and filed as linked evidence.
   - 7 built-in Don Bosco College templates + Admin Template Builder, embedded photos, optional side-by-side Gemini wording refinement, and real `.docx` (`docx`) + `.pdf` (`pdf-lib`) export.
   - Submission Prep packages verified, non-duplicate evidence into `/{standardId}/{criterionCode}/` folders inside a real `.zip` (`jszip`) with an automated `00_NAAC_Index_and_Checklist.pdf` and a 3-sheet `00_NAAC_Evidence_Checklist.xlsx` (`exceljs`).
8. **Human-in-the-Loop IQAC Review Queue**
   - Surfaces low-confidence predictions, LLM fallbacks, pending uploads, and quality warnings.
   - Reviewer corrections are stored as `TrainingSample` (`source: "reviewer"`) records and immediately feed back into Model Lab retraining with Before vs. After Accuracy & Macro-F1 tracking.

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
npx --yes tsx --test lib/accreditation.test.ts lib/navigation.test.ts firestore.rules.test.ts lib/ml/*.test.ts lib/narrative.test.ts lib/ai-autofill.test.ts

# Lint TypeScript, React, and Firestore security rules
npm run lint

# Production build
npm run build
```
