/**
 * K-Means++ Clustering & PCA 2D Projection (from scratch)
 *
 * 1. K-Means++ initialization + Lloyd iterations:
 *    - Picks initial centroids with probability proportional to squared distance D(x)^2.
 *    - Iterates assignment and centroid recalculation until convergence.
 *    - Computes WCSS (Within-Cluster Sum of Squares / inertia) across k = 2..maxK
 *      so admins can inspect the Elbow curve.
 *
 * 2. PCA to 2D via Dual Gram Matrix & Power Iteration:
 *    - Mean-centers the n x d document matrix X.
 *    - Forms the symmetric n x n Gram matrix G = X * X^T (since n << d for text TF-IDF,
 *      eigenvectors u of G directly give exact principal coordinates sqrt(lambda) * u!).
 *    - Extracts top 2 eigenpairs via power iteration with Hotelling deflation.
 */

import { createSeededRng } from './rng';

function sqDist(a: readonly number[], b: readonly number[]): number {
  let s = 0;
  for (let i = 0; i < a.length; i++) {
    const d = a[i] - b[i];
    s += d * d;
  }
  return s;
}

export interface KMeansResult {
  k: number;
  assignments: number[];
  centroids: number[][];
  inertia: number;
  iterations: number;
}

export function runKMeans(
  vectors: readonly number[][],
  k: number,
  options: { maxIter?: number; seed?: number } = {}
): KMeansResult {
  const n = vectors.length;
  if (n === 0) {
    return { k: 0, assignments: [], centroids: [], inertia: 0, iterations: 0 };
  }
  const dims = vectors[0].length;
  const clampedK = Math.max(1, Math.min(k, n));
  const maxIter = options.maxIter ?? 40;
  const rng = createSeededRng(options.seed ?? 42);

  // K-Means++ initialization
  const centroids: number[][] = [];
  const firstIdx = Math.floor(rng() * n);
  centroids.push(vectors[firstIdx].slice());

  while (centroids.length < clampedK) {
    const dists = vectors.map((v) => {
      let minD = Infinity;
      for (const c of centroids) {
        const d = sqDist(v, c);
        if (d < minD) minD = d;
      }
      return minD;
    });
    const total = dists.reduce((acc, v) => acc + v, 0);
    if (total <= 1e-12) {
      centroids.push(vectors[centroids.length % n].slice());
      continue;
    }
    let r = rng() * total;
    let chosen = n - 1;
    for (let i = 0; i < n; i++) {
      r -= dists[i];
      if (r <= 0) {
        chosen = i;
        break;
      }
    }
    centroids.push(vectors[chosen].slice());
  }

  let assignments = new Array<number>(n).fill(0);
  let iterations = 0;

  for (let iter = 0; iter < maxIter; iter++) {
    iterations = iter + 1;
    let changed = false;

    // Assignment step
    for (let i = 0; i < n; i++) {
      let bestC = 0;
      let bestD = sqDist(vectors[i], centroids[0]);
      for (let c = 1; c < clampedK; c++) {
        const d = sqDist(vectors[i], centroids[c]);
        if (d < bestD) {
          bestD = d;
          bestC = c;
        }
      }
      if (assignments[i] !== bestC) {
        assignments[i] = bestC;
        changed = true;
      }
    }

    // Update step
    const sums = Array.from({ length: clampedK }, () => new Array<number>(dims).fill(0));
    const counts = new Array<number>(clampedK).fill(0);

    for (let i = 0; i < n; i++) {
      const c = assignments[i];
      counts[c] += 1;
      const v = vectors[i];
      const sRow = sums[c];
      for (let d = 0; d < dims; d++) sRow[d] += v[d];
    }

    for (let c = 0; c < clampedK; c++) {
      if (counts[c] > 0) {
        for (let d = 0; d < dims; d++) {
          centroids[c][d] = sums[c][d] / counts[c];
        }
      } else {
        // Re-seed empty cluster to farthest point from its current centroid
        let farIdx = 0;
        let farDist = -1;
        for (let i = 0; i < n; i++) {
          const d = sqDist(vectors[i], centroids[assignments[i]]);
          if (d > farDist) {
            farDist = d;
            farIdx = i;
          }
        }
        centroids[c] = vectors[farIdx].slice();
      }
    }

    if (!changed) break;
  }

  let inertia = 0;
  for (let i = 0; i < n; i++) {
    inertia += sqDist(vectors[i], centroids[assignments[i]]);
  }

  return {
    k: clampedK,
    assignments,
    centroids,
    inertia: Number(inertia.toFixed(4)),
    iterations,
  };
}

/**
 * Compute WCSS inertia across k = 2..maxK for the K-Means Elbow chart.
 */
export function computeElbowCurve(
  vectors: readonly number[][],
  minK = 2,
  maxK = 6,
  seed = 42
): Array<{ k: number; inertia: number }> {
  const upper = Math.min(maxK, Math.max(minK, vectors.length - 1));
  const points: Array<{ k: number; inertia: number }> = [];
  for (let k = minK; k <= upper; k++) {
    if (k > vectors.length) break;
    const res = runKMeans(vectors, k, { seed: seed + k });
    points.push({ k, inertia: res.inertia });
  }
  return points;
}

/**
 * Power iteration for the dominant eigenpair of a symmetric matrix M.
 */
function powerIteration(
  matrix: readonly number[][],
  seed: number,
  maxIter = 60
): { eigenvalue: number; eigenvector: number[] } {
  const n = matrix.length;
  const rng = createSeededRng(seed);
  let v = Array.from({ length: n }, () => rng() - 0.5);
  let norm = Math.sqrt(v.reduce((acc, x) => acc + x * x, 0)) || 1;
  v = v.map((x) => x / norm);

  let eigenvalue = 0;
  for (let iter = 0; iter < maxIter; iter++) {
    const next = new Array<number>(n).fill(0);
    for (let i = 0; i < n; i++) {
      let s = 0;
      const row = matrix[i];
      for (let j = 0; j < n; j++) s += row[j] * v[j];
      next[i] = s;
    }
    eigenvalue = next.reduce((acc, x, idx) => acc + x * v[idx], 0);
    norm = Math.sqrt(next.reduce((acc, x) => acc + x * x, 0));
    if (norm < 1e-12) break;
    v = next.map((x) => x / norm);
  }

  return { eigenvalue: Math.max(0, eigenvalue), eigenvector: v };
}

export interface Pca2DResult {
  points: Array<{ x: number; y: number }>;
  explainedVarianceRatio: [number, number];
}

/**
 * Exact 2D PCA projection using dual Gram matrix G = X_centered * X_centered^T
 * + power iteration & Hotelling deflation.
 */
export function pcaProject2D(vectors: readonly number[][], seed = 42): Pca2DResult {
  const n = vectors.length;
  if (n === 0) return { points: [], explainedVarianceRatio: [0, 0] };
  if (n === 1) return { points: [{ x: 0, y: 0 }], explainedVarianceRatio: [1, 0] };

  const dims = vectors[0].length;
  const mean = new Array<number>(dims).fill(0);
  for (let i = 0; i < n; i++) {
    for (let d = 0; d < dims; d++) mean[d] += vectors[i][d];
  }
  for (let d = 0; d < dims; d++) mean[d] /= n;

  // Mean-centered matrix X
  const centered = vectors.map((row) => row.map((v, d) => v - mean[d]));

  // Dual Gram matrix G = X * X^T (n x n symmetric)
  const gram: number[][] = Array.from({ length: n }, () => new Array<number>(n).fill(0));
  let totalTrace = 0;
  for (let i = 0; i < n; i++) {
    for (let j = i; j < n; j++) {
      let dot = 0;
      for (let d = 0; d < dims; d++) dot += centered[i][d] * centered[j][d];
      gram[i][j] = dot;
      gram[j][i] = dot;
    }
    totalTrace += gram[i][i];
  }

  // First principal component
  const pc1 = powerIteration(gram, seed);
  // Hotelling deflation: G' = G - lambda1 * u1 * u1^T
  const deflated: number[][] = gram.map((row, i) =>
    row.map((val, j) => val - pc1.eigenvalue * pc1.eigenvector[i] * pc1.eigenvector[j])
  );
  // Second principal component
  const pc2 = powerIteration(deflated, seed + 17);

  const scale1 = Math.sqrt(pc1.eigenvalue);
  const scale2 = Math.sqrt(pc2.eigenvalue);

  const points = Array.from({ length: n }, (_, i) => ({
    x: Number((pc1.eigenvector[i] * scale1).toFixed(4)),
    y: Number((pc2.eigenvector[i] * scale2).toFixed(4)),
  }));

  const safeTrace = totalTrace > 1e-12 ? totalTrace : 1;
  return {
    points,
    explainedVarianceRatio: [
      Number(Math.min(1, pc1.eigenvalue / safeTrace).toFixed(4)),
      Number(Math.min(1, pc2.eigenvalue / safeTrace).toFixed(4)),
    ],
  };
}
