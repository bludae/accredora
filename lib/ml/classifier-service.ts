/**
 * Scratch ML Document Classifier Orchestration Service
 *
 * Loads the fixed-seed synthetic dataset (/data/training/dataset.json, falling back
 * to deterministic in-memory generation if unavailable), merges any reviewer-corrected
 * samples, trains all 4 scratch classifiers (Multinomial Naive Bayes, Logistic Regression,
 * Pegasos Linear SVM, Cosine k-NN), executes stratified 5-fold cross-validation,
 * caches the trained bundle in server memory, and serves live predictions + explainability.
 */

import fs from 'node:fs';
import path from 'node:path';
import {
  EVIDENCE_DOCUMENT_CLASSES,
  type ClassifierModelId,
  type EvidenceDocumentClass,
  type ModelEvaluationSummary,
  type TrainingSample,
} from '@/lib/types';
import { TfIdfVectorizer, type SerializedTfIdf } from './tfidf';
import {
  MultinomialNaiveBayes,
  type ClassificationPrediction,
  type SerializedNaiveBayes,
} from './naive-bayes';
import {
  MultinomialLogisticRegression,
  type SerializedLogisticRegression,
} from './logistic-regression';
import { PegasosLinearSvm, type SerializedLinearSvm } from './linear-svm';
import { CosineKnnClassifier, type SerializedCosineKnn } from './knn';
import {
  buildStratifiedKFolds,
  computeClassificationMetrics,
  meanAndStd,
} from './metrics';
import { generateSyntheticTrainingDataset } from './training-generator';

export interface SerializedModelBundle {
  version: string;
  trainedAt: string;
  sampleCount: number;
  syntheticCount: number;
  reviewerCount: number;
  vectorizer: SerializedTfIdf;
  models: {
    naive_bayes: SerializedNaiveBayes;
    logistic_regression: SerializedLogisticRegression;
    linear_svm: SerializedLinearSvm;
    knn: SerializedCosineKnn;
  };
  evaluations: ModelEvaluationSummary[];
}

interface TrainedRuntimeBundle {
  vectorizer: TfIdfVectorizer;
  naiveBayes: MultinomialNaiveBayes<EvidenceDocumentClass>;
  logisticRegression: MultinomialLogisticRegression<EvidenceDocumentClass>;
  linearSvm: PegasosLinearSvm<EvidenceDocumentClass>;
  knn: CosineKnnClassifier<EvidenceDocumentClass>;
  evaluations: ModelEvaluationSummary[];
  trainedAt: string;
  sampleCount: number;
  syntheticCount: number;
  reviewerCount: number;
}

const MODEL_NAMES: Record<ClassifierModelId, string> = {
  naive_bayes: 'Multinomial Naive Bayes',
  logistic_regression: 'Logistic Regression (SGD)',
  linear_svm: 'Linear SVM (Pegasos)',
  knn: 'k-NN (Cosine)',
};

let cachedBundle: TrainedRuntimeBundle | null = null;

/**
 * Load base synthetic dataset from /data/training/dataset.json (or generate deterministically).
 */
export function loadBaseTrainingDataset(): TrainingSample[] {
  try {
    const filePath = path.join(process.cwd(), 'data', 'training', 'dataset.json');
    if (fs.existsSync(filePath)) {
      const raw = fs.readFileSync(filePath, 'utf8');
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length >= 400) {
        return parsed as TrainingSample[];
      }
    }
  } catch (err) {
    console.warn('Fallback to in-memory synthetic training generator:', err);
  }
  return generateSyntheticTrainingDataset(45, 202604);
}

function trainModelById(
  modelId: ClassifierModelId,
  vectors: ReturnType<TfIdfVectorizer['transform']>,
  labels: EvidenceDocumentClass[],
  vocabSize: number
) {
  switch (modelId) {
    case 'naive_bayes':
      return new MultinomialNaiveBayes<EvidenceDocumentClass>(0.5).fit(vectors, labels, vocabSize);
    case 'logistic_regression':
      return new MultinomialLogisticRegression<EvidenceDocumentClass>({
        learningRate: 1.2,
        lambda: 1e-4,
        epochs: 30,
        seed: 42,
      }).fit(vectors, labels, vocabSize);
    case 'linear_svm':
      return new PegasosLinearSvm<EvidenceDocumentClass>({
        lambda: 1e-3,
        epochs: 20,
        seed: 42,
      }).fit(vectors, labels, vocabSize);
    case 'knn':
      return new CosineKnnClassifier<EvidenceDocumentClass>(7).fit(vectors, labels);
  }
}

/**
 * Train and evaluate all four scratch classifiers with 80/20 holdout evaluation
 * AND stratified 5-fold cross-validation, then fit final models on the full dataset.
 */
export function trainAllModels(
  reviewerSamples: readonly TrainingSample[] = []
): {
  evaluations: ModelEvaluationSummary[];
  serialized: SerializedModelBundle;
} {
  const baseSamples = loadBaseTrainingDataset();
  const cleanReviewer: TrainingSample[] = reviewerSamples
    .filter((s) => s && typeof s.text === 'string' && s.text.trim().length > 0)
    .map((s) => ({
      ...s,
      source: 'reviewer',
      split: 'train',
    }));

  const allSamples = [...baseSamples, ...cleanReviewer];
  const trainSet = allSamples.filter((s) => s.split !== 'test');
  const testSet = allSamples.filter((s) => s.split === 'test');

  const holdoutVec = new TfIdfVectorizer({ minDf: 1, maxFeatures: 3500, includeBigrams: true });
  const xTrainHoldout = holdoutVec.fitTransform(trainSet.map((s) => s.text));
  const yTrainHoldout = trainSet.map((s) => s.label);
  const xTestHoldout = holdoutVec.transform(testSet.map((s) => s.text));
  const yTestHoldout = testSet.map((s) => s.label);

  // Precompute stratified 5-fold CV splits over all samples
  const allTexts = allSamples.map((s) => s.text);
  const allLabels = allSamples.map((s) => s.label);
  const folds = buildStratifiedKFolds(allLabels, 5, 42);

  // Precompute fold vectorizers once so all 4 models are compared on identical folds
  const foldData = folds.map(({ trainIndices, testIndices }) => {
    const foldVec = new TfIdfVectorizer({ minDf: 1, maxFeatures: 3000, includeBigrams: true });
    const fTrainX = foldVec.fitTransform(trainIndices.map((i) => allTexts[i]));
    const fTrainY = trainIndices.map((i) => allLabels[i]);
    const fTestX = foldVec.transform(testIndices.map((i) => allTexts[i]));
    const fTestY = testIndices.map((i) => allLabels[i]);
    return { fTrainX, fTrainY, fTestX, fTestY, vocabSize: foldVec.vocabulary.length };
  });

  const modelIds: ClassifierModelId[] = [
    'naive_bayes',
    'logistic_regression',
    'linear_svm',
    'knn',
  ];

  const evaluations: ModelEvaluationSummary[] = [];

  for (const modelId of modelIds) {
    const startMs = Date.now();
    // 1. Holdout 80/20 metrics (per-class P/R/F1 + confusion matrix)
    const holdoutModel = trainModelById(
      modelId,
      xTrainHoldout,
      yTrainHoldout,
      holdoutVec.vocabulary.length
    );
    const yPredHoldout = holdoutModel.predict(xTestHoldout);
    const holdoutMetrics = computeClassificationMetrics(
      yTestHoldout,
      yPredHoldout,
      EVIDENCE_DOCUMENT_CLASSES
    );

    // 2. Stratified 5-fold CV accuracy
    const foldAccuracies: number[] = [];
    for (const fd of foldData) {
      const m = trainModelById(modelId, fd.fTrainX, fd.fTrainY, fd.vocabSize);
      const preds = m.predict(fd.fTestX);
      let hits = 0;
      for (let i = 0; i < preds.length; i++) {
        if (preds[i] === fd.fTestY[i]) hits++;
      }
      foldAccuracies.push(preds.length > 0 ? hits / preds.length : 0);
    }
    const cvStats = meanAndStd(foldAccuracies);
    const trainTimeMs = Math.max(1, Date.now() - startMs);

    evaluations.push({
      modelId,
      modelName: MODEL_NAMES[modelId],
      accuracy: holdoutMetrics.accuracy,
      macroPrecision: holdoutMetrics.macroPrecision,
      macroRecall: holdoutMetrics.macroRecall,
      macroF1: holdoutMetrics.macroF1,
      cvAccuracyMean: cvStats.mean,
      cvAccuracyStd: cvStats.std,
      perClass: holdoutMetrics.perClass,
      confusionMatrix: holdoutMetrics.confusionMatrix,
      classes: holdoutMetrics.classes,
      trainTimeMs,
    });
  }

  // Fit final production models on 100% of available samples (synthetic + reviewer)
  const fullVec = new TfIdfVectorizer({ minDf: 1, maxFeatures: 3500, includeBigrams: true });
  const xFull = fullVec.fitTransform(allTexts);
  const fullVocabSize = fullVec.vocabulary.length;

  const naiveBayes = new MultinomialNaiveBayes<EvidenceDocumentClass>(0.5).fit(
    xFull,
    allLabels,
    fullVocabSize
  );
  const logisticRegression = new MultinomialLogisticRegression<EvidenceDocumentClass>({
    learningRate: 1.2,
    lambda: 1e-4,
    epochs: 35,
    seed: 42,
  }).fit(xFull, allLabels, fullVocabSize);
  const linearSvm = new PegasosLinearSvm<EvidenceDocumentClass>({
    lambda: 1e-3,
    epochs: 22,
    seed: 42,
  }).fit(xFull, allLabels, fullVocabSize);
  const knn = new CosineKnnClassifier<EvidenceDocumentClass>(7).fit(xFull, allLabels);

  const trainedAt = new Date().toISOString();

  cachedBundle = {
    vectorizer: fullVec,
    naiveBayes,
    logisticRegression,
    linearSvm,
    knn,
    evaluations,
    trainedAt,
    sampleCount: allSamples.length,
    syntheticCount: baseSamples.length,
    reviewerCount: cleanReviewer.length,
  };

  const serialized: SerializedModelBundle = {
    version: '1.0.0',
    trainedAt,
    sampleCount: allSamples.length,
    syntheticCount: baseSamples.length,
    reviewerCount: cleanReviewer.length,
    vectorizer: fullVec.toJSON(),
    models: {
      naive_bayes: naiveBayes.toJSON(),
      logistic_regression: logisticRegression.toJSON(),
      linear_svm: linearSvm.toJSON(),
      knn: knn.toJSON(),
    },
    evaluations,
  };

  return { evaluations, serialized };
}

export function ensureModelsTrained(): TrainedRuntimeBundle {
  if (!cachedBundle) {
    trainAllModels([]);
  }
  return cachedBundle!;
}

export function predictDocumentClass(
  text: string,
  modelId: ClassifierModelId = 'logistic_regression'
): ClassificationPrediction<EvidenceDocumentClass> & { modelName: string } {
  const bundle = ensureModelsTrained();
  const vec = bundle.vectorizer.transformOne(text);
  const vocab = bundle.vectorizer.vocabulary;

  let pred: ClassificationPrediction<EvidenceDocumentClass>;
  switch (modelId) {
    case 'naive_bayes':
      pred = bundle.naiveBayes.predictOne(vec, vocab);
      break;
    case 'linear_svm':
      pred = bundle.linearSvm.predictOne(vec, vocab);
      break;
    case 'knn':
      pred = bundle.knn.predictOne(vec, vocab);
      break;
    case 'logistic_regression':
    default:
      pred = bundle.logisticRegression.predictOne(vec, vocab);
      break;
  }

  return {
    ...pred,
    modelName: MODEL_NAMES[modelId] || MODEL_NAMES.logistic_regression,
  };
}
