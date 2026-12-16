import test from 'node:test';
import assert from 'node:assert/strict';
import { computeElbowCurve, pcaProject2D, runKMeans } from './kmeans-pca';
import { runLdaGibbs } from './lda';
import { analyzeSentiment } from './sentiment';

test('K-Means++, Elbow inertia curve, and 2D PCA separate distinct clusters cleanly', () => {
  const clusterA = [
    [1.0, 0.9, 0.0, 0.1],
    [0.95, 1.0, 0.05, 0.0],
    [1.05, 0.85, 0.0, 0.0],
  ];
  const clusterB = [
    [0.0, 0.05, 1.0, 0.95],
    [0.1, 0.0, 0.9, 1.0],
    [0.0, 0.0, 0.95, 0.85],
  ];
  const data = [...clusterA, ...clusterB];

  const km = runKMeans(data, 2, { seed: 42 });
  assert.equal(km.assignments[0], km.assignments[1]);
  assert.equal(km.assignments[3], km.assignments[4]);
  assert.notEqual(km.assignments[0], km.assignments[3]);

  const elbow = computeElbowCurve(data, 2, 4, 42);
  assert.equal(elbow.length, 3);
  assert.ok(elbow[elbow.length - 1].inertia <= elbow[0].inertia + 1e-6);

  const pca = pcaProject2D(data, 42);
  assert.equal(pca.points.length, 6);
  assert.ok(pca.explainedVarianceRatio[0] > 0.5);
});

test('LDA Collapsed Gibbs Sampling discovers coherent topic words deterministically', () => {
  const docs = [
    'python programming software coding data analytics workshop computer lab',
    'software engineering web development coding algorithms workshop computer',
    'nss blood donation rural camp community outreach volunteers service',
    'community outreach village hygiene camp volunteers nss service awareness',
    'library books journals digital repository reading room catalogue accession',
    'academic journals books digital library accession catalogue research reading',
  ];
  const res1 = runLdaGibbs(docs, { numTopics: 3, seed: 42, iterations: 50 });
  const res2 = runLdaGibbs(docs, { numTopics: 3, seed: 42, iterations: 50 });

  assert.equal(res1.topics.length, 3);
  assert.deepEqual(res1.dominantTopics, res2.dominantTopics, 'Seeded LDA must be deterministic');
  assert.ok(res1.topics.every((t) => t.topWords.length > 0));
});

test('VADER-style sentiment analyzer handles positive, negative, negation, intensifiers, and but-clauses', () => {
  const pos = analyzeSentiment('The faculty mentoring was very helpful and workshops were excellent.');
  const neg = analyzeSentiment('The computer lab was outdated, slow, and poorly maintained.');
  const negated = analyzeSentiment('The hostel wifi was not good and not reliable.');
  const intensified = analyzeSentiment('The workshop was extremely helpful.');
  const mild = analyzeSentiment('The workshop was slightly helpful.');
  const butNegative = analyzeSentiment('The campus is good, but the lab equipment is terrible and broken.');

  assert.equal(pos.label, 'positive');
  assert.equal(neg.label, 'negative');
  assert.ok(negated.compound < 0, `Negated positive should be negative, got ${negated.compound}`);
  assert.ok(
    intensified.compound > mild.compound,
    `Extremely (${intensified.compound}) should score higher than slightly (${mild.compound})`
  );
  assert.ok(
    butNegative.compound < 0,
    `Contrastive "but" clause should weight second clause higher, got ${butNegative.compound}`
  );
});
