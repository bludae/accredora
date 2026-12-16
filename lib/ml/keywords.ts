/**
 * Keyword Extraction & Extractive Summarization (from scratch)
 *
 * 1. RAKE (Rapid Automatic Keyword Extraction, Rose et al. 2010):
 *    Splits text at punctuation and stop words to generate candidate keyphrases,
 *    calculates word degree deg(w) and frequency freq(w), scores each word as
 *    deg(w)/freq(w), and sums word scores per candidate phrase.
 *
 * 2. TextRank Keywords (Mihalcea & Tarau 2004):
 *    Constructs an undirected co-occurrence graph over non-stopword tokens within
 *    a sliding window (size = 4) and runs iterative PageRank (d = 0.85).
 *
 * 3. TextRank Extractive Summarizer:
 *    Builds a sentence-similarity graph using TF-IDF cosine similarity between
 *    sentences, computes PageRank centrality per sentence, and returns the top-N
 *    sentences in their original document order.
 */

import { STOP_WORDS, splitSentences, tokenize } from './text';
import { TfIdfVectorizer, sparseCosineSimilarity } from './tfidf';

export interface ScoredKeyword {
  phrase: string;
  score: number;
}

/**
 * RAKE keyword phrase extractor.
 */
export function extractRakeKeywords(text: string, topK = 8): string[] {
  if (!text || !text.trim()) return [];

  // Split on sentence boundaries / punctuation first
  const segments = text
    .toLowerCase()
    .replace(/[^a-z0-9\u0d00-\u0d7f\s-]/g, ' | ')
    .split('|');

  const phrases: string[][] = [];
  for (const seg of segments) {
    const words = seg
      .trim()
      .split(/\s+/)
      .map((w) => w.replace(/^-+|-+$/g, ''))
      .filter(Boolean);

    let current: string[] = [];
    for (const w of words) {
      if (w.length < 2 || /^\d+$/.test(w) || STOP_WORDS.has(w)) {
        if (current.length > 0) {
          phrases.push(current);
          current = [];
        }
      } else {
        current.push(w);
        if (current.length >= 4) {
          phrases.push(current);
          current = [];
        }
      }
    }
    if (current.length > 0) phrases.push(current);
  }

  if (phrases.length === 0) return [];

  const wordFreq = new Map<string, number>();
  const wordDegree = new Map<string, number>();

  for (const phrase of phrases) {
    const degInc = phrase.length - 1;
    for (const word of phrase) {
      wordFreq.set(word, (wordFreq.get(word) ?? 0) + 1);
      wordDegree.set(word, (wordDegree.get(word) ?? 0) + degInc);
    }
  }

  const wordScore = new Map<string, number>();
  for (const [word, freq] of wordFreq.entries()) {
    const deg = (wordDegree.get(word) ?? 0) + freq;
    wordScore.set(word, deg / freq);
  }

  const phraseScores = new Map<string, number>();
  for (const phrase of phrases) {
    const textPhrase = phrase.join(' ');
    if (textPhrase.length < 3) continue;
    let score = 0;
    for (const w of phrase) score += wordScore.get(w) ?? 0;
    const prev = phraseScores.get(textPhrase) ?? 0;
    if (score > prev) phraseScores.set(textPhrase, score);
  }

  return Array.from(phraseScores.entries())
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, topK)
    .map(([phrase]) => phrase);
}

/**
 * TextRank keyword extractor using sliding-window co-occurrence PageRank.
 */
export function extractTextRankKeywords(
  text: string,
  topK = 8,
  windowSize = 4,
  damping = 0.85,
  iterations = 30
): string[] {
  const tokens = tokenize(text).filter((t) => !STOP_WORDS.has(t) && t.length >= 3);
  if (tokens.length === 0) return [];

  const uniqueNodes = Array.from(new Set(tokens));
  const nodeIndex = new Map(uniqueNodes.map((w, i) => [w, i]));
  const n = uniqueNodes.length;
  if (n === 1) return uniqueNodes;

  // Weighted adjacency map
  const edges: Array<Map<number, number>> = Array.from({ length: n }, () => new Map());

  for (let i = 0; i < tokens.length; i++) {
    const u = nodeIndex.get(tokens[i])!;
    const end = Math.min(tokens.length, i + windowSize);
    for (let j = i + 1; j < end; j++) {
      const v = nodeIndex.get(tokens[j])!;
      if (u === v) continue;
      edges[u].set(v, (edges[u].get(v) ?? 0) + 1);
      edges[v].set(u, (edges[v].get(u) ?? 0) + 1);
    }
  }

  const outSum = edges.map((adj) => {
    let s = 0;
    for (const w of adj.values()) s += w;
    return s;
  });

  let ranks = new Array<number>(n).fill(1 / n);

  for (let iter = 0; iter < iterations; iter++) {
    const next = new Array<number>(n).fill((1 - damping) / n);
    for (let u = 0; u < n; u++) {
      if (outSum[u] === 0) continue;
      const share = (damping * ranks[u]) / outSum[u];
      for (const [v, weight] of edges[u].entries()) {
        next[v] += share * weight;
      }
    }
    ranks = next;
  }

  return uniqueNodes
    .map((word, idx) => ({ word, score: ranks[idx] }))
    .sort((a, b) => b.score - a.score || a.word.localeCompare(b.word))
    .slice(0, topK)
    .map((item) => item.word);
}

/**
 * TextRank Extractive Summarizer (sentence-level PageRank on TF-IDF cosine graph).
 */
export function summarizeExtractiveTextRank(
  text: string,
  maxSentences = 3,
  damping = 0.85,
  iterations = 30
): string[] {
  const sentences = splitSentences(text);
  if (sentences.length <= maxSentences) return sentences;

  const vec = new TfIdfVectorizer({ includeBigrams: false, maxFeatures: 2000 });
  const vectors = vec.fitTransform(sentences);
  const n = sentences.length;

  const simMatrix: number[][] = Array.from({ length: n }, () => new Array<number>(n).fill(0));
  const rowSums = new Array<number>(n).fill(0);

  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      const sim = sparseCosineSimilarity(vectors[i], vectors[j]);
      if (sim > 0.02) {
        simMatrix[i][j] = sim;
        simMatrix[j][i] = sim;
        rowSums[i] += sim;
        rowSums[j] += sim;
      }
    }
  }

  let ranks = new Array<number>(n).fill(1 / n);
  for (let iter = 0; iter < iterations; iter++) {
    const next = new Array<number>(n).fill((1 - damping) / n);
    for (let i = 0; i < n; i++) {
      if (rowSums[i] === 0) continue;
      for (let j = 0; j < n; j++) {
        if (simMatrix[i][j] > 0) {
          next[j] += damping * (simMatrix[i][j] / rowSums[i]) * ranks[i];
        }
      }
    }
    ranks = next;
  }

  // Select top-K sentences then restore original reading order
  const selectedIndices = ranks
    .map((score, idx) => ({ idx, score }))
    .sort((a, b) => b.score - a.score)
    .slice(0, maxSentences)
    .map((item) => item.idx)
    .sort((a, b) => a - b);

  return selectedIndices.map((idx) => sentences[idx]);
}
