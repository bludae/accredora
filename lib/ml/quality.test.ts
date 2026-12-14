import test from 'node:test';
import assert from 'node:assert/strict';
import {
  computeMinHashSignature,
  dHashHammingDistance,
  detectDuplicates,
  minHashJaccard,
} from './duplicates';
import {
  evaluateEvidenceQualityAnomalies,
  IsolationForest,
  type QualityFeatureVector,
} from './isolation-forest';

test('MinHash estimates high Jaccard similarity for near-duplicate NAAC reports and low for unrelated', () => {
  const docA =
    'Don Bosco College Mampetta Department of Computer Applications organised a hands-on Python Data Analytics workshop on 18/09/2025 at Bosco Auditorium with 84 students attending.';
  const docB =
    'Don Bosco College Mampetta Department of Computer Applications organised a hands-on Python Data Analytics workshop on 18/09/2025 at Bosco Auditorium with 85 students attending.';
  const docC =
    'Memorandum of Understanding signed between Don Bosco College and Kerala Startup Mission for innovation grants and entrepreneurship incubation over five years.';

  const sigA = computeMinHashSignature(docA);
  const sigB = computeMinHashSignature(docB);
  const sigC = computeMinHashSignature(docC);

  const simAB = minHashJaccard(sigA, sigB);
  const simAC = minHashJaccard(sigA, sigC);

  assert.ok(simAB > 0.7, `Near-duplicate MinHash similarity (${simAB}) should be > 0.7`);
  assert.ok(simAC < 0.25, `Unrelated MinHash similarity (${simAC}) should be < 0.25`);
});

test('dHash Hamming distance accurately measures perceptual image similarity', () => {
  assert.equal(dHashHammingDistance('0f0f0f0f0f0f0f0f', '0f0f0f0f0f0f0f0f'), 0);
  assert.equal(dHashHammingDistance('0f0f0f0f0f0f0f0f', '0f0f0f0f0f0f0f0e'), 1);
  assert.equal(dHashHammingDistance('0000000000000000', 'ffffffffffffffff'), 64);
});

test('detectDuplicates flags exact SHA-256, near-duplicate text, and near-duplicate dHash matches', () => {
  const corpus = [
    {
      id: 'ev-1',
      title: 'Workshop Report',
      fileName: 'workshop.pdf',
      sha256: 'abc123',
      text: 'Don Bosco College Mampetta organised a national workshop on Outcome Based Education with 120 faculty members participating at Bosco Auditorium.',
    },
    {
      id: 'ev-2',
      title: 'Campus Photo',
      fileName: 'photo.jpg',
      dHash: 'a1b2c3d4e5f60718',
      text: 'Campus event photo',
    },
  ];

  const exact = detectDuplicates({ sha256: 'abc123', text: 'anything' }, corpus);
  assert.equal(exact[0]?.matchType, 'exact-sha256');

  const nearText = detectDuplicates(
    {
      text: 'Don Bosco College Mampetta organised a national workshop on Outcome Based Education with 121 faculty members participating at Bosco Auditorium.',
    },
    corpus
  );
  assert.ok(nearText.length > 0 && (nearText[0].matchType === 'near-minhash' || nearText[0].matchType === 'near-tfidf'));

  const nearImg = detectDuplicates(
    {
      dHash: 'a1b2c3d4e5f60719', // 1 bit difference
      text: '',
    },
    corpus
  );
  assert.equal(nearImg[0]?.matchType, 'near-image-dhash');
});

test('Isolation Forest scores extreme outliers higher than normal cluster points', () => {
  const normals: QualityFeatureVector[] = [
    [1400, 0, 1, 95],
    [1500, 1, 1, 94],
    [1600, 0, 0, 96],
    [1350, 2, 1, 92],
    [1450, 1, 1, 95],
    [1550, 0, 1, 93],
    [1420, 1, 0, 95],
    [1480, 0, 1, 94],
  ];
  const outlier: QualityFeatureVector = [10, 180, 5, 22];

  const forest = new IsolationForest({ numTrees: 80, seed: 42 }).fit([...normals, outlier]);
  const normalScore = forest.scoreOne([1460, 0, 1, 95]);
  const outlierScore = forest.scoreOne(outlier);
  assert.ok(
    outlierScore > normalScore,
    `Outlier score (${outlierScore}) should exceed normal score (${normalScore})`
  );
});

test('Rule-based quality anomaly check flags future date, EXIF gap > 14 days, and short text', () => {
  const res = evaluateEvidenceQualityAnomalies(
    {
      textLength: 15,
      normalizedDates: ['2027-08-15'],
      exifDate: '2025-01-10',
      ocrConfidence: 42,
      missingEntitiesCount: 4,
      referenceDateIso: '2026-04-01',
    },
    []
  );
  assert.equal(res.isAnomaly, true);
  assert.ok(res.reasons.some((r) => r.includes('future date')));
  assert.ok(res.reasons.some((r) => r.includes('EXIF capture date')));
  assert.ok(res.reasons.some((r) => r.includes('short or empty')));
  assert.ok(res.reasons.some((r) => r.includes('Low OCR')));
});
