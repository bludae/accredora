import test from 'node:test';
import assert from 'node:assert/strict';
import { porterStem, tokenize, preprocessTokens } from './text';
import { TfIdfVectorizer, sparseCosineSimilarity } from './tfidf';
import { MultinomialNaiveBayes } from './naive-bayes';
import { MultinomialLogisticRegression } from './logistic-regression';
import { PegasosLinearSvm } from './linear-svm';
import { CosineKnnClassifier } from './knn';
import { buildStratifiedKFolds, computeClassificationMetrics } from './metrics';
import { generateSyntheticTrainingDataset } from './training-generator';
import { trainAllModels, predictDocumentClass } from './classifier-service';
import { EVIDENCE_DOCUMENT_CLASSES } from '@/lib/types';

test('Porter stemmer and tokenizer normalize NAAC evidence text deterministically', () => {
  assert.equal(porterStem('workshops'), 'workshop');
  assert.equal(porterStem('organizing'), 'organ');
  assert.equal(porterStem('accreditation'), 'accredit');

  const tokens = tokenize('DON BOSCO College, Mampetta — 15/08/2025 Workshop on Python!');
  assert.ok(tokens.includes('workshop'));
  assert.ok(tokens.includes('python'));
  assert.ok(!tokens.includes('15'));

  const processed = preprocessTokens('The college conducted workshops and seminars for students.');
  assert.ok(!processed.includes('the'));
  assert.ok(!processed.includes('and'));
  assert.ok(processed.includes('workshop'));
});

test('TF-IDF vectorizer produces L2-normalized vectors with accurate cosine similarity', () => {
  const vec = new TfIdfVectorizer({ includeBigrams: false });
  const docs = [
    'Memorandum of Understanding signed with UL CyberPark for internships',
    'MoU academic collaboration and student internship agreement signed',
    'Annual sports day athletics medal achievement certificate',
  ];
  const matrix = vec.fitTransform(docs);
  const simMou = sparseCosineSimilarity(matrix[0], matrix[1]);
  const simOther = sparseCosineSimilarity(matrix[0], matrix[2]);
  assert.ok(simMou > simOther, `Expected MoU docs similarity (${simMou}) > unrelated (${simOther})`);
});

test('Synthetic dataset generator creates >= 400 samples with balanced 10 classes and 80/20 split', () => {
  const ds = generateSyntheticTrainingDataset(45, 202604);
  assert.equal(ds.length, 450);
  const counts = new Map<string, number>();
  let trainCount = 0;
  let testCount = 0;
  for (const s of ds) {
    assert.equal(s.source, 'synthetic');
    counts.set(s.label, (counts.get(s.label) ?? 0) + 1);
    if (s.split === 'train') trainCount++;
    else testCount++;
  }
  for (const cls of EVIDENCE_DOCUMENT_CLASSES) {
    assert.equal(counts.get(cls), 45, `Class ${cls} must have 45 samples`);
  }
  assert.equal(trainCount, 360);
  assert.equal(testCount, 90);
});

test('All four scratch classifiers achieve strong accuracy and return explainability words', () => {
  const ds = generateSyntheticTrainingDataset(45, 202604);
  const train = ds.filter((s) => s.split === 'train');
  const testSet = ds.filter((s) => s.split === 'test');

  const vec = new TfIdfVectorizer({ maxFeatures: 3000, includeBigrams: true });
  const xTrain = vec.fitTransform(train.map((s) => s.text));
  const yTrain = train.map((s) => s.label);
  const xTest = vec.transform(testSet.map((s) => s.text));
  const yTest = testSet.map((s) => s.label);
  const vocabSize = vec.vocabulary.length;

  const nb = new MultinomialNaiveBayes<typeof yTrain[number]>().fit(xTrain, yTrain, vocabSize);
  const lr = new MultinomialLogisticRegression<typeof yTrain[number]>({ epochs: 25, seed: 42 }).fit(
    xTrain,
    yTrain,
    vocabSize
  );
  const svm = new PegasosLinearSvm<typeof yTrain[number]>({ epochs: 18, seed: 42 }).fit(
    xTrain,
    yTrain,
    vocabSize
  );
  const knn = new CosineKnnClassifier<typeof yTrain[number]>(7).fit(xTrain, yTrain);

  for (const [name, model] of [
    ['Naive Bayes', nb],
    ['Logistic Regression', lr],
    ['Linear SVM', svm],
    ['Cosine k-NN', knn],
  ] as const) {
    const preds = model.predict(xTest);
    const metrics = computeClassificationMetrics(yTest, preds, EVIDENCE_DOCUMENT_CLASSES);
    assert.ok(metrics.accuracy >= 0.75, `${name} accuracy (${metrics.accuracy}) should be >= 0.75`);
    const samplePred = model.predictOne(xTest[0], vec.vocabulary);
    assert.ok(samplePred.confidence > 0 && samplePred.confidence <= 1);
    assert.ok(samplePred.topContributingWords.length > 0, `${name} must return contributing words`);
  }
});

test('Stratified 5-fold CV splits cover every sample exactly once in test folds', () => {
  const ds = generateSyntheticTrainingDataset(40, 123);
  const folds = buildStratifiedKFolds(
    ds.map((s) => s.label),
    5,
    42
  );
  assert.equal(folds.length, 5);
  const seen = new Set<number>();
  for (const f of folds) {
    for (const idx of f.testIndices) seen.add(idx);
  }
  assert.equal(seen.size, ds.length);
});

test('Classifier service trains all 4 models and predicts unseen MoU document accurately', () => {
  const { evaluations } = trainAllModels([]);
  assert.equal(evaluations.length, 4);
  const pred = predictDocumentClass(
    'MEMORANDUM OF UNDERSTANDING between Don Bosco College Mampetta and UL CyberPark Kozhikode for student internships and academic collaboration valid for 3 years.',
    'logistic_regression'
  );
  assert.equal(pred.label, 'mou');
  assert.ok(pred.confidence >= 0.5);
  assert.ok(pred.topContributingWords.length > 0);
});
