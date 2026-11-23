/**
 * Pure TypeScript Mathematical & Statistical ML Core for QSAR Modeling
 * Implements:
 *  - Deterministic Bemis-Murcko Scaffold-Grouped Train/Test Split (80/20) & K-Fold CV
 *  - Inside-Fold Feature Standardization & Mutual/Correlation Feature Selection
 *  - L2-Regularized Ridge Regression with Exact Hat-Matrix Leverage Inverse (X^T X + λI)^-1
 *  - L2-Regularized Logistic Regression via Newton-Raphson IRLS
 *  - Tanimoto Similarity-Weighted k-NN Local SAR Estimator
 *  - Rigorous Validation Metrics (R2, RMSE, MAE, Pearson r, ROC-AUC, PR-AUC, Precision, Recall, F1)
 */

import type { QsarClassificationMetrics, QsarRegressionMetrics } from './types.ts';

export function mean(arr: number[]): number {
  if (arr.length === 0) return 0;
  let s = 0;
  for (let i = 0; i < arr.length; i++) s += arr[i];
  return s / arr.length;
}

export function stdDev(arr: number[], m?: number): number {
  if (arr.length <= 1) return 1;
  const mu = m ?? mean(arr);
  let ss = 0;
  for (let i = 0; i < arr.length; i++) {
    const d = arr[i] - mu;
    ss += d * d;
  }
  const sd = Math.sqrt(ss / arr.length);
  return sd > 1e-8 ? sd : 1;
}

export function solveLinearSystem(AInput: number[][], bInput: number[]): number[] | null {
  const n = AInput.length;
  const A = AInput.map((row, i) => [...row, bInput[i]]);

  for (let col = 0; col < n; col++) {
    let pivotRow = col;
    let maxAbs = Math.abs(A[col][col]);
    for (let r = col + 1; r < n; r++) {
      const v = Math.abs(A[r][col]);
      if (v > maxAbs) {
        maxAbs = v;
        pivotRow = r;
      }
    }
    if (maxAbs < 1e-12) return null;
    if (pivotRow !== col) {
      const tmp = A[col];
      A[col] = A[pivotRow];
      A[pivotRow] = tmp;
    }

    const diag = A[col][col];
    for (let c = col; c <= n; c++) A[col][c] /= diag;

    for (let r = 0; r < n; r++) {
      if (r === col) continue;
      const factor = A[r][col];
      if (Math.abs(factor) < 1e-14) continue;
      for (let c = col; c <= n; c++) {
        A[r][c] -= factor * A[col][c];
      }
    }
  }

  const x = new Array<number>(n);
  for (let i = 0; i < n; i++) x[i] = A[i][n];
  return x;
}

export function invertSymmetricMatrix(MInput: number[][]): number[][] | null {
  const n = MInput.length;
  const M = MInput.map((row, i) => {
    const ext = new Array<number>(2 * n).fill(0);
    for (let j = 0; j < n; j++) ext[j] = row[j];
    ext[n + i] = 1;
    return ext;
  });

  for (let col = 0; col < n; col++) {
    let pivotRow = col;
    let maxAbs = Math.abs(M[col][col]);
    for (let r = col + 1; r < n; r++) {
      const v = Math.abs(M[r][col]);
      if (v > maxAbs) {
        maxAbs = v;
        pivotRow = r;
      }
    }
    if (maxAbs < 1e-12) return null;
    if (pivotRow !== col) {
      const tmp = M[col];
      M[col] = M[pivotRow];
      M[pivotRow] = tmp;
    }

    const diag = M[col][col];
    for (let c = 0; c < 2 * n; c++) M[col][c] /= diag;

    for (let r = 0; r < n; r++) {
      if (r === col) continue;
      const factor = M[r][col];
      if (Math.abs(factor) < 1e-14) continue;
      for (let c = 0; c < 2 * n; c++) {
        M[r][c] -= factor * M[col][c];
      }
    }
  }

  return M.map((row) => row.slice(n));
}

export interface TrainedRidgeModel {
  weights: number[];
  intercept: number;
  selectedFpIndices: number[];
  featureMeans: number[];
  featureStds: number[];
  invXtX: number[][]; // (p+1)x(p+1) inverse for Hat-matrix leverage
  lambda: number;
}

export interface TrainedLogisticModel {
  weights: number[];
  intercept: number;
  selectedFpIndices: number[];
  featureMeans: number[];
  featureStds: number[];
  lambda: number;
}

/**
 * Selects top-K fingerprint bit indices strictly inside the training set by absolute Pearson correlation
 * with target y (filtering rare bits with < 2% prevalence or > 98% prevalence).
 */
export function selectTopFingerprintBits(
  fpMatrix: Uint8Array[],
  y: number[],
  maxBits: number,
  minPositiveFrac = 0.02
): number[] {
  const n = fpMatrix.length;
  if (n === 0 || maxBits <= 0) return [];
  const totalBits = fpMatrix[0].length;
  const yMean = mean(y);
  let yVar = 0;
  for (let i = 0; i < n; i++) {
    const dy = y[i] - yMean;
    yVar += dy * dy;
  }
  if (yVar < 1e-10) return [];

  const scored: Array<{ idx: number; score: number }> = [];
  const minCount = Math.max(3, Math.floor(n * minPositiveFrac));
  const maxCount = Math.floor(n * (1 - minPositiveFrac));

  for (let b = 0; b < totalBits; b++) {
    let count = 0;
    let sumYWhen1 = 0;
    for (let i = 0; i < n; i++) {
      if (fpMatrix[i][b]) {
        count++;
        sumYWhen1 += y[i];
      }
    }
    if (count < minCount || count > maxCount) continue;

    const p = count / n;
    const cov = sumYWhen1 - count * yMean;
    const denom = Math.sqrt(n * p * (1 - p) * yVar);
    const corr = denom > 1e-10 ? Math.abs(cov / denom) : 0;
    scored.push({ idx: b, score: corr });
  }

  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, maxBits).map((s) => s.idx);
}

export function assembleFeatureRow(
  continuousDesc: number[],
  fpBits: Uint8Array,
  selectedFpIndices: number[]
): number[] {
  const row = new Array<number>(continuousDesc.length + selectedFpIndices.length);
  for (let i = 0; i < continuousDesc.length; i++) {
    row[i] = Number.isFinite(continuousDesc[i]) ? continuousDesc[i] : 0;
  }
  const offset = continuousDesc.length;
  for (let j = 0; j < selectedFpIndices.length; j++) {
    row[offset + j] = fpBits[selectedFpIndices[j]] ? 1 : 0;
  }
  return row;
}

export function fitRidgeRegression(
  XDesc: number[][],
  fpMatrix: Uint8Array[],
  y: number[],
  maxFpBits = 64,
  lambda = 25.0
): TrainedRidgeModel {
  const n = XDesc.length;
  const selectedFpIndices = selectTopFingerprintBits(fpMatrix, y, maxFpBits);
  const rawX = XDesc.map((d, i) => assembleFeatureRow(d, fpMatrix[i], selectedFpIndices));
  const p = rawX[0].length;

  const featureMeans = new Array<number>(p).fill(0);
  const featureStds = new Array<number>(p).fill(1);

  for (let j = 0; j < p; j++) {
    let s = 0;
    for (let i = 0; i < n; i++) s += rawX[i][j];
    const mu = s / n;
    featureMeans[j] = mu;
    let ss = 0;
    for (let i = 0; i < n; i++) {
      const d = rawX[i][j] - mu;
      ss += d * d;
    }
    const sd = Math.sqrt(ss / n);
    featureStds[j] = sd > 1e-8 ? sd : 1;
  }

  const Z: number[][] = rawX.map((row) =>
    row.map((v, j) => (v - featureMeans[j]) / featureStds[j])
  );

  // Augmented with intercept column (index p) unpenalized (small ridge 1e-6 for numerical stability)
  const dim = p + 1;
  const XtX: number[][] = Array.from({ length: dim }, () => new Array<number>(dim).fill(0));
  const Xty = new Array<number>(dim).fill(0);

  for (let i = 0; i < n; i++) {
    const zi = Z[i];
    const yi = y[i];
    for (let a = 0; a < p; a++) {
      const za = zi[a];
      Xty[a] += za * yi;
      for (let b = a; b < p; b++) {
        XtX[a][b] += za * zi[b];
      }
      XtX[a][p] += za;
    }
    Xty[p] += yi;
    XtX[p][p] += 1;
  }

  for (let a = 0; a < dim; a++) {
    for (let b = 0; b < a; b++) {
      XtX[a][b] = XtX[b][a];
    }
    XtX[a][a] += a < p ? lambda : 1e-6;
  }

  const invXtX = invertSymmetricMatrix(XtX) ?? Array.from({ length: dim }, (_, i) => {
    const r = new Array<number>(dim).fill(0);
    r[i] = 1 / Math.max(1, lambda);
    return r;
  });

  const sol = solveLinearSystem(XtX, Xty) ?? new Array<number>(dim).fill(0);
  const weights = sol.slice(0, p);
  const intercept = sol[p];

  return {
    weights,
    intercept,
    selectedFpIndices,
    featureMeans,
    featureStds,
    invXtX,
    lambda,
  };
}

export function predictRidgeSample(
  model: TrainedRidgeModel,
  continuousDesc: number[],
  fpBits: Uint8Array
): { prediction: number; leverage: number } {
  const raw = assembleFeatureRow(continuousDesc, fpBits, model.selectedFpIndices);
  const p = raw.length;
  const z = new Array<number>(p + 1);
  let pred = model.intercept;
  for (let j = 0; j < p; j++) {
    const zj = (raw[j] - model.featureMeans[j]) / model.featureStds[j];
    z[j] = zj;
    pred += zj * model.weights[j];
  }
  z[p] = 1;

  // Leverage h = z^T * (X^T X + λI)^-1 * z
  let lev = 0;
  for (let i = 0; i <= p; i++) {
    let rowDot = 0;
    const invRow = model.invXtX[i];
    for (let j = 0; j <= p; j++) {
      rowDot += invRow[j] * z[j];
    }
    lev += z[i] * rowDot;
  }

  return { prediction: pred, leverage: Math.max(0, lev) };
}

function sigmoid(x: number): number {
  if (x > 30) return 1 - 1e-13;
  if (x < -30) return 1e-13;
  return 1 / (1 + Math.exp(-x));
}

export function fitLogisticRegression(
  XDesc: number[][],
  fpMatrix: Uint8Array[],
  yBin: number[],
  maxFpBits = 64,
  lambda = 15.0,
  maxIter = 25
): TrainedLogisticModel {
  const n = XDesc.length;
  const selectedFpIndices = selectTopFingerprintBits(fpMatrix, yBin, maxFpBits);
  const rawX = XDesc.map((d, i) => assembleFeatureRow(d, fpMatrix[i], selectedFpIndices));
  const p = rawX[0].length;

  const featureMeans = new Array<number>(p).fill(0);
  const featureStds = new Array<number>(p).fill(1);
  for (let j = 0; j < p; j++) {
    let s = 0;
    for (let i = 0; i < n; i++) s += rawX[i][j];
    const mu = s / n;
    featureMeans[j] = mu;
    let ss = 0;
    for (let i = 0; i < n; i++) {
      const d = rawX[i][j] - mu;
      ss += d * d;
    }
    const sd = Math.sqrt(ss / n);
    featureStds[j] = sd > 1e-8 ? sd : 1;
  }

  const Z = rawX.map((row) => row.map((v, j) => (v - featureMeans[j]) / featureStds[j]));
  const dim = p + 1;
  let beta = new Array<number>(dim).fill(0);
  const posFrac = Math.min(0.95, Math.max(0.05, mean(yBin)));
  beta[p] = Math.log(posFrac / (1 - posFrac));

  for (let iter = 0; iter < maxIter; iter++) {
    const grad = new Array<number>(dim).fill(0);
    const H: number[][] = Array.from({ length: dim }, () => new Array<number>(dim).fill(0));

    for (let i = 0; i < n; i++) {
      const zi = Z[i];
      let eta = beta[p];
      for (let j = 0; j < p; j++) eta += zi[j] * beta[j];
      const pi = sigmoid(eta);
      const wi = Math.max(1e-6, pi * (1 - pi));
      const err = pi - yBin[i];

      for (let a = 0; a < p; a++) {
        const za = zi[a];
        grad[a] += err * za;
        for (let b = a; b < p; b++) {
          H[a][b] += wi * za * zi[b];
        }
        H[a][p] += wi * za;
      }
      grad[p] += err;
      H[p][p] += wi;
    }

    for (let a = 0; a < dim; a++) {
      for (let b = 0; b < a; b++) H[a][b] = H[b][a];
      const reg = a < p ? lambda : 1e-5;
      H[a][a] += reg;
      if (a < p) grad[a] += reg * beta[a];
      else grad[a] += reg * beta[a];
    }

    const step = solveLinearSystem(H, grad);
    if (!step) break;

    let maxStep = 0;
    for (let a = 0; a < dim; a++) {
      beta[a] -= step[a];
      if (Math.abs(step[a]) > maxStep) maxStep = Math.abs(step[a]);
    }
    if (maxStep < 1e-5) break;
  }

  return {
    weights: beta.slice(0, p),
    intercept: beta[p],
    selectedFpIndices,
    featureMeans,
    featureStds,
    lambda,
  };
}

export function predictLogisticSample(
  model: TrainedLogisticModel,
  continuousDesc: number[],
  fpBits: Uint8Array
): number {
  const raw = assembleFeatureRow(continuousDesc, fpBits, model.selectedFpIndices);
  let eta = model.intercept;
  for (let j = 0; j < raw.length; j++) {
    const zj = (raw[j] - model.featureMeans[j]) / model.featureStds[j];
    eta += zj * model.weights[j];
  }
  return sigmoid(eta);
}

/**
 * Computes exact Tanimoto similarity between two packed uint32 bit arrays.
 */
export function packBitsToUint32(bits: Uint8Array): number[] {
  const numWords = Math.ceil(bits.length / 32);
  const words = new Array<number>(numWords).fill(0);
  for (let i = 0; i < bits.length; i++) {
    if (bits[i]) {
      words[i >>> 5] |= 1 << (i & 31);
    }
  }
  return words;
}

function popcount32(v: number): number {
  let x = v >>> 0;
  x = x - ((x >>> 1) & 0x55555555);
  x = (x & 0x33333333) + ((x >>> 2) & 0x33333333);
  return ((((x + (x >>> 4)) & 0x0f0f0f0f) * 0x01010101) >>> 24) & 0xff;
}

export function tanimotoUint32(a: number[], b: number[]): number {
  let inter = 0;
  let union = 0;
  const len = Math.min(a.length, b.length);
  for (let i = 0; i < len; i++) {
    const ai = a[i];
    const bi = b[i];
    if ((ai | bi) === 0) continue;
    inter += popcount32(ai & bi);
    union += popcount32(ai | bi);
  }
  return union === 0 ? 0 : inter / union;
}

export interface NeighborRef {
  smiles: string;
  packedEcfp4: number[];
  yVal: number;
  yClass: number;
}

export function queryTanimotoKnn(
  queryPacked: number[],
  refs: NeighborRef[],
  k = 7,
  power = 3.0
): {
  maxTanimoto: number;
  meanTop5Tanimoto: number;
  knnPredY: number;
  knnPredProb: number;
  nearestSmiles: string;
  nearestY: number;
  neighborSpreadSd: number;
} {
  if (refs.length === 0) {
    return {
      maxTanimoto: 0,
      meanTop5Tanimoto: 0,
      knnPredY: 0,
      knnPredProb: 0.5,
      nearestSmiles: '',
      nearestY: 0,
      neighborSpreadSd: 1,
    };
  }

  const top: Array<{ sim: number; yVal: number; yClass: number; smiles: string }> = [];
  for (let i = 0; i < refs.length; i++) {
    const sim = tanimotoUint32(queryPacked, refs[i].packedEcfp4);
    if (top.length < k) {
      top.push({ sim, yVal: refs[i].yVal, yClass: refs[i].yClass, smiles: refs[i].smiles });
      if (top.length === k) top.sort((a, b) => b.sim - a.sim);
    } else if (sim > top[k - 1].sim) {
      top[k - 1] = { sim, yVal: refs[i].yVal, yClass: refs[i].yClass, smiles: refs[i].smiles };
      top.sort((a, b) => b.sim - a.sim);
    }
  }
  if (top.length < k) top.sort((a, b) => b.sim - a.sim);

  const maxTanimoto = top[0].sim;
  const top5 = top.slice(0, Math.min(5, top.length));
  const meanTop5Tanimoto = mean(top5.map((t) => t.sim));

  let wSum = 0;
  let ySum = 0;
  let pSum = 0;
  for (const item of top) {
    const w = Math.pow(Math.max(0.01, item.sim), power);
    wSum += w;
    ySum += w * item.yVal;
    pSum += w * item.yClass;
  }

  const knnPredY = wSum > 0 ? ySum / wSum : top[0].yVal;
  const knnPredProb = wSum > 0 ? pSum / wSum : top[0].yClass;

  let varSum = 0;
  for (const item of top5) {
    const d = item.yVal - knnPredY;
    varSum += d * d;
  }
  const neighborSpreadSd = top5.length > 1 ? Math.sqrt(varSum / top5.length) : 0.8;

  return {
    maxTanimoto,
    meanTop5Tanimoto,
    knnPredY,
    knnPredProb,
    nearestSmiles: top[0].smiles,
    nearestY: top[0].yVal,
    neighborSpreadSd,
  };
}

/**
 * Deterministic Bemis-Murcko Scaffold-Grouped Train/Test Split (80/20) & K-Fold Assignments.
 * Ensures no identical Murcko scaffold spans both train and external test sets, or multiple CV folds.
 */
export function scaffoldGroupSplit(
  scaffolds: string[],
  testFraction = 0.2,
  nFolds = 5
): {
  trainIndices: number[];
  testIndices: number[];
  foldAssignments: number[]; // length === trainIndices.length
} {
  const scaffoldGroups = new Map<string, number[]>();
  for (let i = 0; i < scaffolds.length; i++) {
    const key = scaffolds[i] || `ACYCLIC_${i}`;
    const arr = scaffoldGroups.get(key);
    if (arr) arr.push(i);
    else scaffoldGroups.set(key, [i]);
  }

  // Deterministic ordering: largest scaffold clusters interleaved into balanced buckets
  const sortedGroups = Array.from(scaffoldGroups.entries()).sort((a, b) => {
    if (b[1].length !== a[1].length) return b[1].length - a[1].length;
    return a[0].localeCompare(b[0]);
  });

  const targetTestSize = Math.round(scaffolds.length * testFraction);
  const trainIndices: number[] = [];
  const testIndices: number[] = [];

  // Place groups greedily into train/test to approximate 80/20 without breaking scaffold groups
  for (let gIdx = 0; gIdx < sortedGroups.length; gIdx++) {
    const [, indices] = sortedGroups[gIdx];
    const shouldGoTest =
      testIndices.length < targetTestSize &&
      (gIdx % 5 === 1 || (trainIndices.length > 0 && testIndices.length / (trainIndices.length + testIndices.length) < testFraction));
    if (shouldGoTest) {
      testIndices.push(...indices);
    } else {
      trainIndices.push(...indices);
    }
  }

  // Build scaffold-grouped 5-fold assignments on trainIndices only
  const trainScaffoldGroups = new Map<string, number[]>();
  for (let pos = 0; pos < trainIndices.length; pos++) {
    const origIdx = trainIndices[pos];
    const key = scaffolds[origIdx] || `ACYCLIC_${origIdx}`;
    const arr = trainScaffoldGroups.get(key);
    if (arr) arr.push(pos);
    else trainScaffoldGroups.set(key, [pos]);
  }

  const sortedTrainGroups = Array.from(trainScaffoldGroups.values()).sort((a, b) => b.length - a.length);
  const foldCounts = new Array<number>(nFolds).fill(0);
  const foldAssignments = new Array<number>(trainIndices.length).fill(0);

  for (const grp of sortedTrainGroups) {
    let minFold = 0;
    for (let f = 1; f < nFolds; f++) {
      if (foldCounts[f] < foldCounts[minFold]) minFold = f;
    }
    for (const pos of grp) {
      foldAssignments[pos] = minFold;
    }
    foldCounts[minFold] += grp.length;
  }

  return { trainIndices, testIndices, foldAssignments };
}

export function computeRegressionMetrics(yTrue: number[], yPred: number[]): QsarRegressionMetrics {
  const n = yTrue.length;
  if (n === 0) return { r2: 0, rmse: 0, mae: 0, pearson_r: 0, n_samples: 0 };

  const yMean = mean(yTrue);
  const pMean = mean(yPred);
  let sse = 0;
  let sst = 0;
  let sae = 0;
  let cov = 0;
  let varP = 0;

  for (let i = 0; i < n; i++) {
    const err = yTrue[i] - yPred[i];
    const dy = yTrue[i] - yMean;
    const dp = yPred[i] - pMean;
    sse += err * err;
    sst += dy * dy;
    sae += Math.abs(err);
    cov += dy * dp;
    varP += dp * dp;
  }

  const r2 = sst > 1e-12 ? 1 - sse / sst : 0;
  const rmse = Math.sqrt(sse / n);
  const mae = sae / n;
  const denom = Math.sqrt(sst * varP);
  const pearsonR = denom > 1e-12 ? cov / denom : 0;

  return {
    r2: Number(r2.toFixed(3)),
    rmse: Number(rmse.toFixed(3)),
    mae: Number(mae.toFixed(3)),
    pearson_r: Number(pearsonR.toFixed(3)),
    n_samples: n,
  };
}

export function computeClassificationMetrics(
  yTrue: number[],
  yProb: number[],
  threshold = 0.5
): QsarClassificationMetrics {
  const n = yTrue.length;
  if (n === 0) {
    return { roc_auc: 0.5, pr_auc: 0.5, precision: 0, recall: 0, f1: 0, accuracy: 0, n_samples: 0, n_positive: 0, n_negative: 0 };
  }

  let tp = 0;
  let fp = 0;
  let tn = 0;
  let fn = 0;
  let nPos = 0;
  let nNeg = 0;

  for (let i = 0; i < n; i++) {
    const actual = yTrue[i] >= 0.5 ? 1 : 0;
    const pred = yProb[i] >= threshold ? 1 : 0;
    if (actual === 1) nPos++;
    else nNeg++;
    if (actual === 1 && pred === 1) tp++;
    else if (actual === 0 && pred === 1) fp++;
    else if (actual === 0 && pred === 0) tn++;
    else fn++;
  }

  const precision = tp + fp > 0 ? tp / (tp + fp) : 0;
  const recall = tp + fn > 0 ? tp / (tp + fn) : 0;
  const f1 = precision + recall > 0 ? (2 * precision * recall) / (precision + recall) : 0;
  const accuracy = (tp + tn) / n;

  // Rank-sorted ROC-AUC & PR-AUC
  const pairs = yTrue
    .map((y, i) => ({ y: y >= 0.5 ? 1 : 0, p: yProb[i] }))
    .sort((a, b) => b.p - a.p);

  let rocAuc = 0.5;
  if (nPos > 0 && nNeg > 0) {
    let tpCum = 0;
    let fpCum = 0;
    let prevFpr = 0;
    let prevTpr = 0;
    let area = 0;

    let i = 0;
    while (i < pairs.length) {
      const score = pairs[i].p;
      while (i < pairs.length && pairs[i].p === score) {
        if (pairs[i].y === 1) tpCum++;
        else fpCum++;
        i++;
      }
      const tpr = tpCum / nPos;
      const fpr = fpCum / nNeg;
      area += (fpr - prevFpr) * ((tpr + prevTpr) / 2);
      prevFpr = fpr;
      prevTpr = tpr;
    }
    rocAuc = area;
  }

  let prAuc = nPos / n;
  if (nPos > 0) {
    let tpCum = 0;
    let area = 0;
    let prevRecall = 0;
    for (let i = 0; i < pairs.length; i++) {
      if (pairs[i].y === 1) {
        tpCum++;
        const rec = tpCum / nPos;
        const prec = tpCum / (i + 1);
        area += (rec - prevRecall) * prec;
        prevRecall = rec;
      }
    }
    prAuc = area;
  }

  return {
    roc_auc: Number(rocAuc.toFixed(3)),
    pr_auc: Number(prAuc.toFixed(3)),
    precision: Number(precision.toFixed(3)),
    recall: Number(recall.toFixed(3)),
    f1: Number(f1.toFixed(3)),
    accuracy: Number(accuracy.toFixed(3)),
    n_samples: n,
    n_positive: nPos,
    n_negative: nNeg,
  };
}
