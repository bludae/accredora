/**
 * Duplicate & Near-Duplicate Evidence Detection (from scratch)
 *
 * Implements three complementary layers:
 * 1. Exact binary match via SHA-256 digest.
 * 2. Near-duplicate text detection via:
 *    - MinHash signatures (5-word/3-word shingles hashed by 64 universal linear
 *      hash functions h_i(x) = (a_i * x + b_i) mod P) estimating Jaccard similarity.
 *    - TF-IDF cosine similarity across candidate texts.
 * 3. Near-duplicate photo detection via 64-bit perceptual difference hash (dHash)
 *    Hamming distance.
 */

import { tokenize } from './text';
import { TfIdfVectorizer, sparseCosineSimilarity } from './tfidf';
import { createSeededRng } from './rng';
import type { DuplicateMatch } from '@/lib/types';

// Large prime < 2^31 for universal hashing
const HASH_PRIME = 2147483647;
const NUM_MINHASH_FUNCS = 64;

// Precompute deterministic universal hash coefficients once
const MINHASH_PARAMS: ReadonlyArray<{ a: number; b: number }> = (() => {
  const rng = createSeededRng(90125);
  const params: Array<{ a: number; b: number }> = [];
  for (let i = 0; i < NUM_MINHASH_FUNCS; i++) {
    const a = 1 + Math.floor(rng() * (HASH_PRIME - 2));
    const b = Math.floor(rng() * (HASH_PRIME - 1));
    params.push({ a, b });
  }
  return params;
})();

/**
 * FNV-1a 32-bit string hash for deterministic shingle integer mapping.
 */
function fnv1a32(str: string): number {
  let hash = 2166136261;
  for (let i = 0; i < str.length; i++) {
    hash ^= str.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0) % HASH_PRIME;
}

/**
 * Generate word k-shingles (defaults to 3-word shingles, falling back to unigrams on very short texts).
 */
export function buildShingles(text: string, k = 3): Set<number> {
  const tokens = tokenize(text);
  const shingles = new Set<number>();
  if (tokens.length === 0) return shingles;
  if (tokens.length < k) {
    for (const t of tokens) shingles.add(fnv1a32(t));
    return shingles;
  }
  for (let i = 0; i <= tokens.length - k; i++) {
    shingles.add(fnv1a32(tokens.slice(i, i + k).join(' ')));
  }
  return shingles;
}

/**
 * Compute 64-element MinHash signature vector for a text document.
 */
export function computeMinHashSignature(text: string, shingleSize = 3): number[] {
  const shingles = buildShingles(text, shingleSize);
  const sig = new Array<number>(NUM_MINHASH_FUNCS).fill(HASH_PRIME);
  if (shingles.size === 0) return sig;

  for (const sh of shingles) {
    for (let i = 0; i < NUM_MINHASH_FUNCS; i++) {
      const { a, b } = MINHASH_PARAMS[i];
      // Use BigInt-free modular arithmetic safe within 53-bit IEEE-754 integers
      const h = (a * sh + b) % HASH_PRIME;
      if (h < sig[i]) sig[i] = h;
    }
  }
  return sig;
}

/**
 * Estimate Jaccard similarity between two MinHash signatures.
 */
export function minHashJaccard(sigA: readonly number[], sigB: readonly number[]): number {
  const len = Math.min(sigA.length, sigB.length);
  if (len === 0) return 0;
  let matches = 0;
  let valid = 0;
  for (let i = 0; i < len; i++) {
    if (sigA[i] === HASH_PRIME && sigB[i] === HASH_PRIME) continue;
    valid++;
    if (sigA[i] === sigB[i]) matches++;
  }
  return valid > 0 ? matches / valid : 0;
}

/**
 * Compute Hamming distance between two 16-character (64-bit) hexadecimal dHash strings.
 */
export function dHashHammingDistance(hashA: string, hashB: string): number {
  if (!hashA || !hashB || hashA.length !== hashB.length) return 64;
  let dist = 0;
  for (let i = 0; i < hashA.length; i++) {
    const xor = parseInt(hashA[i], 16) ^ parseInt(hashB[i], 16);
    if (Number.isNaN(xor)) return 64;
    // Brian Kernighan bit count on 4-bit nibble
    let v = xor;
    while (v > 0) {
      dist += v & 1;
      v >>= 1;
    }
  }
  return dist;
}

export interface DuplicateCandidateDoc {
  id: string;
  title: string;
  fileName: string;
  sha256?: string;
  dHash?: string;
  text: string;
}

export interface DetectDuplicatesOptions {
  minHashThreshold?: number;
  tfidfThreshold?: number;
  maxImageHamming?: number;
}

/**
 * Detect exact SHA-256, near-duplicate text (MinHash & TF-IDF cosine),
 * and near-duplicate photo (dHash Hamming) matches against existing evidence.
 */
export function detectDuplicates(
  target: {
    id?: string;
    sha256?: string;
    dHash?: string;
    text: string;
  },
  corpus: readonly DuplicateCandidateDoc[],
  options: DetectDuplicatesOptions = {}
): DuplicateMatch[] {
  const {
    minHashThreshold = 0.55,
    tfidfThreshold = 0.78,
    maxImageHamming = 10,
  } = options;

  const candidates = corpus.filter((c) => !target.id || c.id !== target.id);
  if (candidates.length === 0) return [];

  const matches: DuplicateMatch[] = [];
  const matchedIds = new Set<string>();

  // 1. Exact SHA-256 check
  if (target.sha256) {
    for (const c of candidates) {
      if (c.sha256 && c.sha256 === target.sha256) {
        matches.push({
          evidenceId: c.id,
          title: c.title,
          fileName: c.fileName,
          matchType: 'exact-sha256',
          similarity: 1,
        });
        matchedIds.add(c.id);
      }
    }
  }

  // 2. Perceptual image dHash Hamming check
  if (target.dHash && target.dHash.length >= 16) {
    for (const c of candidates) {
      if (matchedIds.has(c.id) || !c.dHash || c.dHash.length < 16) continue;
      const dist = dHashHammingDistance(target.dHash, c.dHash);
      if (dist <= maxImageHamming) {
        matches.push({
          evidenceId: c.id,
          title: c.title,
          fileName: c.fileName,
          matchType: 'near-image-dhash',
          similarity: Number((1 - dist / 64).toFixed(4)),
        });
        matchedIds.add(c.id);
      }
    }
  }

  // 3. Text near-duplicate checks (MinHash + TF-IDF cosine)
  const targetClean = (target.text || '').trim();
  if (targetClean.length >= 25) {
    const targetMinHash = computeMinHashSignature(targetClean);
    const corpusTexts = candidates.map((c) => c.text || '');
    const vec = new TfIdfVectorizer({ includeBigrams: false, maxFeatures: 3000 });
    const corpusVecs = vec.fitTransform([targetClean, ...corpusTexts]);
    const targetTfIdf = corpusVecs[0];

    for (let i = 0; i < candidates.length; i++) {
      const c = candidates[i];
      if (matchedIds.has(c.id)) continue;
      if (!c.text || c.text.trim().length < 25) continue;

      const cMinHash = computeMinHashSignature(c.text);
      const mhSim = minHashJaccard(targetMinHash, cMinHash);
      const tfidfSim = sparseCosineSimilarity(targetTfIdf, corpusVecs[i + 1]);

      if (mhSim >= minHashThreshold) {
        matches.push({
          evidenceId: c.id,
          title: c.title,
          fileName: c.fileName,
          matchType: 'near-minhash',
          similarity: Number(mhSim.toFixed(4)),
        });
        matchedIds.add(c.id);
      } else if (tfidfSim >= tfidfThreshold) {
        matches.push({
          evidenceId: c.id,
          title: c.title,
          fileName: c.fileName,
          matchType: 'near-tfidf',
          similarity: Number(tfidfSim.toFixed(4)),
        });
        matchedIds.add(c.id);
      }
    }
  }

  return matches.sort((a, b) => b.similarity - a.similarity);
}
