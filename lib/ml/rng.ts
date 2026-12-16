/**
 * Deterministic Pseudo-Random Number Generator (Mulberry32)
 *
 * Used across all scratch ML algorithms (SGD shuffling, 5-fold CV splits,
 * synthetic training data expansion, Isolation Forest, K-Means++, LDA Gibbs
 * sampling) so experiments and unit tests are 100% reproducible given a seed.
 */

export function createSeededRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Deterministic Fisher-Yates shuffle returning a new array.
 */
export function seededShuffle<T>(items: readonly T[], rng: () => number): T[] {
  const result = items.slice();
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = result[i];
    result[i] = result[j];
    result[j] = tmp;
  }
  return result;
}

/**
 * Deterministic integer in [min, max] inclusive.
 */
export function seededInt(rng: () => number, min: number, max: number): number {
  return min + Math.floor(rng() * (max - min + 1));
}

/**
 * Deterministic random pick from a non-empty array.
 */
export function seededPick<T>(rng: () => number, items: readonly T[]): T {
  return items[Math.floor(rng() * items.length)];
}
