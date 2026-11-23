/**
 * Offline QSAR Dataset Curation, Scaffold-Split Validation & Model Training Pipeline
 * Sources:
 *  - MoleculeNet BACE-1 (DeepChem S3 benchmark)
 *  - EBI ChEMBL REST API experimental bioactivity records (IC50, Ki, EC50, Kd, MIC)
 */

import fs from 'fs';
import path from 'path';
import { extractQsarFeaturesFromSmiles } from './chem_features.ts';
import {
  computeClassificationMetrics,
  computeRegressionMetrics,
  fitLogisticRegression,
  fitRidgeRegression,
  predictLogisticSample,
  predictRidgeSample,
  queryTanimotoKnn,
  scaffoldGroupSplit,
  type NeighborRef,
} from './ml_core.ts';
import type { QsarEndpointSpec, SerializedQsarModel } from './model_schema.ts';

export const ENDPOINT_SPECS: QsarEndpointSpec[] = [
  {
    id: 'bace1_pic50',
    name: 'BACE-1 Secretase Inhibition',
    targetName: 'Beta-secretase 1 (BACE-1)',
    targetId: 'MoleculeNet BACE / CHEMBL4822',
    category: 'Enzyme Inhibition',
    sourceType: 'moleculenet_bace',
    regressionEndpoint: 'pIC50',
    regressionUnits: 'pIC50 (-log10 IC50 M)',
    derivedEndpoint: 'IC50',
    derivedUnits: 'nM',
    classificationEndpoint: 'Active / Inactive (BACE-1 Assay Class)',
    activityThresholdLabel: 'Dataset Binary Class (pIC50 ~>= 6.0)',
    activityThresholdValue: 6.0,
    maxPages: 1,
    limitations:
      'Trained on the MoleculeNet BACE-1 benchmark (human BACE-1 peptidomimetic & non-peptidic inhibitors); macrocycles outside MW 200-850 Da or inorganic complexes fall outside applicability domain.',
  },
  {
    id: 'egfr_pic50',
    name: 'EGFR Kinase Inhibition',
    targetName: 'Epidermal Growth Factor Receptor (EGFR / ErbB1)',
    targetId: 'CHEMBL203',
    category: 'Enzyme Inhibition',
    sourceType: 'chembl',
    chemblTargetId: 'CHEMBL203',
    chemblStandardType: 'IC50',
    regressionEndpoint: 'pIC50',
    regressionUnits: 'pIC50 (-log10 IC50 M)',
    derivedEndpoint: 'IC50',
    derivedUnits: 'nM',
    classificationEndpoint: 'Active / Inactive (pIC50 >= 6.0)',
    activityThresholdLabel: 'IC50 <= 1,000 nM (pIC50 >= 6.0)',
    activityThresholdValue: 6.0,
    maxPages: 2,
    limitations:
      'Calibrated primarily on ATP-competitive quinazoline, pyrimidine, and covalent acrylamide EGFR inhibitors in ChEMBL; biochemical vs cellular assay heterogeneity contributes residual variance.',
  },
  {
    id: 'cox2_pic50',
    name: 'COX-2 Anti-inflammatory Inhibition',
    targetName: 'Cyclooxygenase-2 (PTGS2 / COX-2)',
    targetId: 'CHEMBL230',
    category: 'Enzyme Inhibition',
    sourceType: 'chembl',
    chemblTargetId: 'CHEMBL230',
    chemblStandardType: 'IC50',
    regressionEndpoint: 'pIC50',
    regressionUnits: 'pIC50 (-log10 IC50 M)',
    derivedEndpoint: 'IC50',
    derivedUnits: 'nM',
    classificationEndpoint: 'Active / Inactive (pIC50 >= 6.0)',
    activityThresholdLabel: 'IC50 <= 1,000 nM (pIC50 >= 6.0)',
    activityThresholdValue: 6.0,
    maxPages: 2,
    limitations:
      'Trained on ChEMBL COX-2 biochemical and whole-blood IC50 records (coxibs, diarylheterocycles, arylacetic acids). Stereoisomeric selectivity requires chiral centers to be explicitly specified in SMILES.',
  },
  {
    id: 'drd2_pki',
    name: 'Dopamine D2 Receptor Binding',
    targetName: 'Dopamine D2 Receptor (DRD2)',
    targetId: 'CHEMBL217',
    category: 'Receptor Binding',
    sourceType: 'chembl',
    chemblTargetId: 'CHEMBL217',
    chemblStandardType: 'Ki',
    regressionEndpoint: 'pKi',
    regressionUnits: 'pKi (-log10 Ki M)',
    derivedEndpoint: 'Ki',
    derivedUnits: 'nM',
    classificationEndpoint: 'Active / Inactive (pKi >= 6.5)',
    activityThresholdLabel: 'Ki <= 316 nM (pKi >= 6.5)',
    activityThresholdValue: 6.5,
    maxPages: 2,
    limitations:
      'Radioligand displacement pKi values curated from ChEMBL217 across multiple radioligands ([3H]-spiperone, [3H]-raclopride); does not distinguish agonist efficacy from antagonism.',
  },
  {
    id: 'pparg_pec50',
    name: 'PPAR-gamma Receptor Agonism',
    targetName: 'Peroxisome Proliferator-Activated Receptor Gamma (PPARG)',
    targetId: 'CHEMBL235',
    category: 'Nuclear Receptor Agonism',
    sourceType: 'chembl',
    chemblTargetId: 'CHEMBL235',
    chemblStandardType: 'EC50',
    regressionEndpoint: 'pEC50',
    regressionUnits: 'pEC50 (-log10 EC50 M)',
    derivedEndpoint: 'EC50',
    derivedUnits: 'nM',
    classificationEndpoint: 'Active / Inactive (pEC50 >= 6.0)',
    activityThresholdLabel: 'EC50 <= 1,000 nM (pEC50 >= 6.0)',
    activityThresholdValue: 6.0,
    maxPages: 2,
    limitations:
      'Reflects transactivation and reporter EC50 assays from ChEMBL235 (thiazolidinediones, fibrates, partial agonists); full vs partial transcriptional coactivator recruitment is not differentiated.',
  },
  {
    id: 'jak2_pkd',
    name: 'JAK2 Kinase Affinity',
    targetName: 'Tyrosine-protein kinase JAK2',
    targetId: 'CHEMBL2971',
    category: 'Kinase Binding',
    sourceType: 'chembl',
    chemblTargetId: 'CHEMBL2971',
    chemblStandardType: 'Kd',
    regressionEndpoint: 'pKd',
    regressionUnits: 'pKd (-log10 Kd M)',
    derivedEndpoint: 'Kd',
    derivedUnits: 'nM',
    classificationEndpoint: 'Active / Inactive (pKd >= 6.0)',
    activityThresholdLabel: 'Kd <= 1,000 nM (pKd >= 6.0)',
    activityThresholdValue: 6.0,
    maxPages: 2,
    limitations:
      'Direct thermodynamic Kd dataset from ChEMBL2971 is narrower in chemical scaffold diversity than IC50 panels; check Tanimoto similarity carefully for novel chemotypes.',
  },
  {
    id: 'mcf7_pic50',
    name: 'MCF-7 Breast Cancer Cytotoxicity',
    targetName: 'MCF-7 Human Breast Adenocarcinoma Cell Line',
    targetId: 'CHEMBL387',
    category: 'Anticancer Activity',
    sourceType: 'chembl',
    chemblTargetId: 'CHEMBL387',
    chemblStandardType: 'IC50',
    regressionEndpoint: 'pIC50',
    regressionUnits: 'pIC50 (-log10 IC50 M)',
    derivedEndpoint: 'IC50',
    derivedUnits: 'nM',
    classificationEndpoint: 'Active / Inactive (pIC50 >= 5.5)',
    activityThresholdLabel: 'IC50 <= 3.16 uM (pIC50 >= 5.5)',
    activityThresholdValue: 5.5,
    maxPages: 2,
    limitations:
      'Phenotypic cytotoxicity endpoint across heterogeneous assay durations (24-72 h MTT/SRB/alamarBlue); mechanistic target selectivity and normal-cell toxicity are not modeled here.',
  },
  {
    id: 'saureus_pmic',
    name: 'S. aureus Antibacterial Activity',
    targetName: 'Staphylococcus aureus (Whole-Cell Growth Inhibition)',
    targetId: 'CHEMBL352',
    category: 'Antibacterial Activity',
    sourceType: 'chembl',
    chemblTargetId: 'CHEMBL352',
    chemblStandardType: 'MIC',
    chemblStandardUnits: 'ug.mL-1',
    regressionEndpoint: 'pMIC',
    regressionUnits: 'pMIC (-log10 MIC in mg/mL)',
    derivedEndpoint: 'MIC',
    derivedUnits: 'ug/mL',
    classificationEndpoint: 'Active / Inactive (MIC <= 16 ug/mL)',
    activityThresholdLabel: 'MIC <= 16 ug/mL (pMIC >= 1.80)',
    activityThresholdValue: 3 - Math.log10(16),
    maxPages: 2,
    limitations:
      'Whole-cell Gram-positive broth microdilution MIC values depend on strain susceptibility (MSSA vs MRSA) and outer-wall penetration; glycopeptides >1,200 Da fall outside domain.',
  },
];

interface RawSample {
  smiles: string;
  pValue: number;
  explicitClass?: number;
}

interface CuratedSample {
  canonicalSmiles: string;
  murckoScaffold: string;
  continuousVector: number[];
  hybridFpBits: Uint8Array;
  packedEcfp4: number[];
  mw: number;
  logp: number;
  tpsa: number;
  hbd: number;
  hba: number;
  pValue: number;
  yClass: number;
}

function median(arr: number[]): number {
  const s = [...arr].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 !== 0 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

function parseCsvRow(line: string): string[] {
  const cells: string[] = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      cells.push(cur);
      cur = '';
    } else {
      cur += ch;
    }
  }
  cells.push(cur);
  return cells;
}

async function fetchRawRecords(spec: QsarEndpointSpec): Promise<{
  sourceName: string;
  sourceUrl: string;
  rows: RawSample[];
}> {
  if (spec.sourceType === 'moleculenet_bace') {
    const url = 'https://deepchemdata.s3-us-west-1.amazonaws.com/datasets/bace.csv';
    const resp = await fetch(url);
    if (!resp.ok) throw new Error(`Failed to fetch MoleculeNet bace.csv: HTTP ${resp.status}`);
    const csv = await resp.text();
    const lines = csv.split(/\r?\n/).filter((l) => l.trim().length > 0);
    const header = parseCsvRow(lines[0]).map((h) => h.trim());
    const molIdx = header.indexOf('mol');
    const pic50Idx = header.indexOf('pIC50');
    const classIdx = header.indexOf('Class');

    const rows: RawSample[] = [];
    for (let i = 1; i < lines.length; i++) {
      const cols = parseCsvRow(lines[i]);
      const smiles = (cols[molIdx] || '').trim();
      const pVal = Number(cols[pic50Idx]);
      const cls = Number(cols[classIdx]);
      if (!smiles || !Number.isFinite(pVal)) continue;
      rows.push({
        smiles,
        pValue: pVal,
        explicitClass: Number.isFinite(cls) ? (cls >= 1 ? 1 : 0) : undefined,
      });
    }
    return {
      sourceName: 'MoleculeNet BACE-1 Curated Benchmark',
      sourceUrl: url,
      rows,
    };
  }

  const rows: RawSample[] = [];
  const baseUrl = 'https://www.ebi.ac.uk/chembl/api/data/activity.json';
  for (let page = 0; page < spec.maxPages; page++) {
    const offset = page * 1000;
    const params = new URLSearchParams({
      target_chembl_id: spec.chemblTargetId || '',
      standard_type: spec.chemblStandardType || 'IC50',
      limit: '1000',
      offset: String(offset),
    });
    if (spec.chemblStandardType !== 'MIC') {
      params.set('pchembl_value__isnull', 'false');
    }

    const url = `${baseUrl}?${params.toString()}`;
    const resp = await fetch(url);
    if (!resp.ok) throw new Error(`ChEMBL API error (${spec.chemblTargetId}): HTTP ${resp.status}`);
    const data: any = await resp.json();
    const acts: any[] = data.activities || [];
    if (acts.length === 0) break;

    for (const act of acts) {
      const smiles = (act.canonical_smiles || '').trim();
      if (!smiles || act.standard_relation !== '=') continue;
      if (spec.chemblStandardType === 'MIC') {
        if (act.standard_units !== (spec.chemblStandardUnits || 'ug.mL-1')) continue;
        const mic = Number(act.standard_value);
        if (!Number.isFinite(mic) || mic < 0.001 || mic > 4096) continue;
        // Convert ug/mL -> pMIC = -log10(mg/mL) = 3 - log10(ug/mL)
        rows.push({ smiles, pValue: 3 - Math.log10(mic) });
      } else {
        const pVal = Number(act.pchembl_value);
        if (!Number.isFinite(pVal) || pVal < 2.0 || pVal > 12.5) continue;
        rows.push({ smiles, pValue: pVal });
      }
    }

    if (!data.page_meta?.next) break;
  }

  return {
    sourceName: `EBI ChEMBL v35+ (${spec.chemblTargetId} · ${spec.chemblStandardType})`,
    sourceUrl: `https://www.ebi.ac.uk/chembl/target_report_card/${spec.chemblTargetId}/`,
    rows,
  };
}

async function curateDataset(spec: QsarEndpointSpec) {
  const { sourceName, sourceUrl, rows } = await fetchRawRecords(spec);
  const rawCount = rows.length;

  const grouped = new Map<
    string,
    {
      features: Awaited<ReturnType<typeof extractQsarFeaturesFromSmiles>>;
      values: number[];
      classes: number[];
    }
  >();

  let validStandardized = 0;

  for (const row of rows) {
    try {
      const feat = await extractQsarFeaturesFromSmiles(row.smiles, false);
      if (feat.hasInorganicAtoms || feat.hasRadicals) continue;
      if (feat.descriptors.molecular_weight < 75 || feat.descriptors.molecular_weight > 1200) continue;
      if (feat.descriptors.heavy_atoms < 6) continue;

      validStandardized++;
      const existing = grouped.get(feat.canonicalSmiles);
      const cls =
        row.explicitClass !== undefined
          ? row.explicitClass
          : row.pValue >= spec.activityThresholdValue
            ? 1
            : 0;

      if (existing) {
        existing.values.push(row.pValue);
        existing.classes.push(cls);
      } else {
        grouped.set(feat.canonicalSmiles, {
          features: feat,
          values: [row.pValue],
          classes: [cls],
        });
      }
    } catch {
      // Skip unparseable SMILES from raw bioactivity feed
    }
  }

  let duplicatesRemoved = 0;
  let conflictingOutliersRemoved = 0;
  const curated: CuratedSample[] = [];

  for (const entry of grouped.values()) {
    if (entry.values.length > 1) {
      duplicatesRemoved += entry.values.length - 1;
      const minV = Math.min(...entry.values);
      const maxV = Math.max(...entry.values);
      if (maxV - minV > 1.2) {
        conflictingOutliersRemoved++;
        continue;
      }
    }
    const medP = median(entry.values);
    const cls =
      spec.sourceType === 'moleculenet_bace'
        ? entry.classes.filter((c) => c === 1).length >= entry.classes.length / 2
          ? 1
          : 0
        : medP >= spec.activityThresholdValue
          ? 1
          : 0;

    curated.push({
      canonicalSmiles: entry.features.canonicalSmiles,
      murckoScaffold: entry.features.murckoScaffold,
      continuousVector: entry.features.continuousVector,
      hybridFpBits: entry.features.hybridFpBits,
      packedEcfp4: entry.features.packedEcfp4,
      mw: entry.features.descriptors.molecular_weight,
      logp: entry.features.descriptors.crippen_logp,
      tpsa: entry.features.descriptors.tpsa,
      hbd: entry.features.descriptors.hbd,
      hba: entry.features.descriptors.hba,
      pValue: Number(medP.toFixed(4)),
      yClass: cls,
    });
  }

  return {
    sourceName,
    sourceUrl,
    rawCount,
    validStandardized,
    duplicatesRemoved,
    conflictingOutliersRemoved,
    curated,
  };
}

function selectStratifiedNeighborRefs(trainSamples: CuratedSample[], maxRefs = 900): NeighborRef[] {
  const sorted = [...trainSamples].sort((a, b) => a.pValue - b.pValue);
  if (sorted.length <= maxRefs) {
    return sorted.map((s) => ({
      smiles: s.canonicalSmiles,
      packedEcfp4: s.packedEcfp4,
      yVal: s.pValue,
      yClass: s.yClass,
    }));
  }
  const refs: NeighborRef[] = [];
  const step = sorted.length / maxRefs;
  for (let i = 0; i < maxRefs; i++) {
    const idx = Math.min(sorted.length - 1, Math.floor(i * step));
    const s = sorted[idx];
    refs.push({
      smiles: s.canonicalSmiles,
      packedEcfp4: s.packedEcfp4,
      yVal: s.pValue,
      yClass: s.yClass,
    });
  }
  return refs;
}

export async function trainAndSerializeEndpoint(
  spec: QsarEndpointSpec,
  outputDir: string
): Promise<SerializedQsarModel> {
  console.log(`\n[QSAR Trainer] Curating ${spec.id} (${spec.targetId})...`);
  const {
    sourceName,
    sourceUrl,
    rawCount,
    validStandardized,
    duplicatesRemoved,
    conflictingOutliersRemoved,
    curated,
  } = await curateDataset(spec);

  const uniqueScaffolds = new Set(curated.map((c) => c.murckoScaffold)).size;
  const { trainIndices, testIndices, foldAssignments } = scaffoldGroupSplit(
    curated.map((c) => c.murckoScaffold),
    0.2,
    5
  );

  const trainSamples = trainIndices.map((idx) => curated[idx]);
  const testSamples = testIndices.map((idx) => curated[idx]);

  console.log(
    `[QSAR Trainer] ${spec.id}: raw=${rawCount}, valid=${validStandardized}, curated=${curated.length}, scaffolds=${uniqueScaffolds}, train=${trainSamples.length}, extTest=${testSamples.length}`
  );

  // Tune Ridge + Tanimoto-kNN hyperparameters STRICTLY using 5-Fold Murcko Scaffold CV on trainSamples
  const regConfigs: Array<{ maxBits: number; lambda: number }> = [
    { maxBits: 64, lambda: 35 },
    { maxBits: 96, lambda: 70 },
    { maxBits: 128, lambda: 120 },
  ];

  let bestRegConfig = { maxBits: 96, lambda: 70, alpha: 0.7, cvRmse: Infinity, cvPearson: -1 };
  let bestCvRegPreds: number[] = [];

  for (const cfg of regConfigs) {
    const ridgeOofs = new Array<number>(trainSamples.length).fill(0);
    const knnOofs = new Array<number>(trainSamples.length).fill(0);

    for (let f = 0; f < 5; f++) {
      const trX: number[][] = [];
      const trFp: Uint8Array[] = [];
      const trY: number[] = [];
      const trRefs: NeighborRef[] = [];
      const valIdx: number[] = [];

      for (let i = 0; i < trainSamples.length; i++) {
        const s = trainSamples[i];
        if (foldAssignments[i] === f) {
          valIdx.push(i);
        } else {
          trX.push(s.continuousVector);
          trFp.push(s.hybridFpBits);
          trY.push(s.pValue);
          trRefs.push({
            smiles: s.canonicalSmiles,
            packedEcfp4: s.packedEcfp4,
            yVal: s.pValue,
            yClass: s.yClass,
          });
        }
      }

      const foldRidge = fitRidgeRegression(trX, trFp, trY, cfg.maxBits, cfg.lambda);
      for (const vi of valIdx) {
        const s = trainSamples[vi];
        ridgeOofs[vi] = predictRidgeSample(foldRidge, s.continuousVector, s.hybridFpBits).prediction;
        knnOofs[vi] = queryTanimotoKnn(s.packedEcfp4, trRefs, 7, 3.0).knnPredY;
      }
    }

    const yTrainTrue = trainSamples.map((s) => s.pValue);
    for (const alpha of [0.55, 0.7, 0.85, 1.0]) {
      const blended = ridgeOofs.map((r, i) => alpha * r + (1 - alpha) * knnOofs[i]);
      const m = computeRegressionMetrics(yTrainTrue, blended);
      if (m.rmse < bestRegConfig.cvRmse) {
        bestRegConfig = {
          maxBits: cfg.maxBits,
          lambda: cfg.lambda,
          alpha,
          cvRmse: m.rmse,
          cvPearson: m.pearson_r,
        };
        bestCvRegPreds = blended;
      }
    }
  }

  // Tune Logistic + Tanimoto-kNN classifier STRICTLY via 5-Fold CV
  const clfConfigs: Array<{ maxBits: number; lambda: number }> = [
    { maxBits: 64, lambda: 20 },
    { maxBits: 96, lambda: 45 },
    { maxBits: 128, lambda: 80 },
  ];

  let bestClfConfig = { maxBits: 96, lambda: 45, alpha: 0.7, cvAuc: -1 };
  let bestCvClfProbs: number[] = [];

  for (const cfg of clfConfigs) {
    const logOofs = new Array<number>(trainSamples.length).fill(0.5);
    const knnOofs = new Array<number>(trainSamples.length).fill(0.5);

    for (let f = 0; f < 5; f++) {
      const trX: number[][] = [];
      const trFp: Uint8Array[] = [];
      const trCls: number[] = [];
      const trRefs: NeighborRef[] = [];
      const valIdx: number[] = [];

      for (let i = 0; i < trainSamples.length; i++) {
        const s = trainSamples[i];
        if (foldAssignments[i] === f) {
          valIdx.push(i);
        } else {
          trX.push(s.continuousVector);
          trFp.push(s.hybridFpBits);
          trCls.push(s.yClass);
          trRefs.push({
            smiles: s.canonicalSmiles,
            packedEcfp4: s.packedEcfp4,
            yVal: s.pValue,
            yClass: s.yClass,
          });
        }
      }

      const foldLog = fitLogisticRegression(trX, trFp, trCls, cfg.maxBits, cfg.lambda, 25);
      for (const vi of valIdx) {
        const s = trainSamples[vi];
        logOofs[vi] = predictLogisticSample(foldLog, s.continuousVector, s.hybridFpBits);
        knnOofs[vi] = queryTanimotoKnn(s.packedEcfp4, trRefs, 7, 3.0).knnPredProb;
      }
    }

    const yTrainCls = trainSamples.map((s) => s.yClass);
    for (const alpha of [0.55, 0.7, 0.85, 1.0]) {
      const blended = logOofs.map((p, i) => alpha * p + (1 - alpha) * knnOofs[i]);
      const m = computeClassificationMetrics(yTrainCls, blended, 0.5);
      if (m.roc_auc > bestClfConfig.cvAuc) {
        bestClfConfig = { maxBits: cfg.maxBits, lambda: cfg.lambda, alpha, cvAuc: m.roc_auc };
        bestCvClfProbs = blended;
      }
    }
  }

  const cvRegression = computeRegressionMetrics(
    trainSamples.map((s) => s.pValue),
    bestCvRegPreds
  );
  const cvClassification = computeClassificationMetrics(
    trainSamples.map((s) => s.yClass),
    bestCvClfProbs,
    0.5
  );

  // Fit 5 Fold Models at best hyperparameters (used for ensemble variance estimation at inference)
  const foldRidges = [];
  const foldLogistics = [];
  for (let f = 0; f < 5; f++) {
    const trX: number[][] = [];
    const trFp: Uint8Array[] = [];
    const trY: number[] = [];
    const trCls: number[] = [];
    for (let i = 0; i < trainSamples.length; i++) {
      if (foldAssignments[i] !== f) {
        trX.push(trainSamples[i].continuousVector);
        trFp.push(trainSamples[i].hybridFpBits);
        trY.push(trainSamples[i].pValue);
        trCls.push(trainSamples[i].yClass);
      }
    }
    foldRidges.push(fitRidgeRegression(trX, trFp, trY, bestRegConfig.maxBits, bestRegConfig.lambda));
    foldLogistics.push(fitLogisticRegression(trX, trFp, trCls, bestClfConfig.maxBits, bestClfConfig.lambda, 25));
  }

  // Fit Full Training Set Models
  const fullTrainX = trainSamples.map((s) => s.continuousVector);
  const fullTrainFp = trainSamples.map((s) => s.hybridFpBits);
  const fullTrainY = trainSamples.map((s) => s.pValue);
  const fullTrainCls = trainSamples.map((s) => s.yClass);

  const fullRidge = fitRidgeRegression(
    fullTrainX,
    fullTrainFp,
    fullTrainY,
    bestRegConfig.maxBits,
    bestRegConfig.lambda
  );
  const fullLogistic = fitLogisticRegression(
    fullTrainX,
    fullTrainFp,
    fullTrainCls,
    bestClfConfig.maxBits,
    bestClfConfig.lambda,
    25
  );

  const fullTrainRefs: NeighborRef[] = trainSamples.map((s) => ({
    smiles: s.canonicalSmiles,
    packedEcfp4: s.packedEcfp4,
    yVal: s.pValue,
    yClass: s.yClass,
  }));

  // Evaluate ONCE on locked External Bemis-Murcko Scaffold Test Set
  const testRegPreds = testSamples.map((s) => {
    const rPred = predictRidgeSample(fullRidge, s.continuousVector, s.hybridFpBits).prediction;
    const kPred = queryTanimotoKnn(s.packedEcfp4, fullTrainRefs, 7, 3.0).knnPredY;
    return bestRegConfig.alpha * rPred + (1 - bestRegConfig.alpha) * kPred;
  });

  const testClfProbs = testSamples.map((s) => {
    const lProb = predictLogisticSample(fullLogistic, s.continuousVector, s.hybridFpBits);
    const kProb = queryTanimotoKnn(s.packedEcfp4, fullTrainRefs, 7, 3.0).knnPredProb;
    return bestClfConfig.alpha * lProb + (1 - bestClfConfig.alpha) * kProb;
  });

  const testRegression = computeRegressionMetrics(
    testSamples.map((s) => s.pValue),
    testRegPreds
  );
  const testClassification = computeClassificationMetrics(
    testSamples.map((s) => s.yClass),
    testClfProbs,
    0.5
  );

  const mws = trainSamples.map((s) => s.mw);
  const logps = trainSamples.map((s) => s.logp);
  const tpsas = trainSamples.map((s) => s.tpsa);
  const hbds = trainSamples.map((s) => s.hbd);
  const hbas = trainSamples.map((s) => s.hba);

  const pFeatures = fullRidge.weights.length;
  const criticalLeverage = Number(((3 * (pFeatures + 1)) / Math.max(1, trainSamples.length)).toFixed(4));

  const serialized: SerializedQsarModel = {
    metadata: {
      id: spec.id,
      name: spec.name,
      target_name: spec.targetName,
      target_id: spec.targetId,
      category: spec.category,
      regression_endpoint: spec.regressionEndpoint,
      regression_units: spec.regressionUnits,
      derived_endpoint: spec.derivedEndpoint,
      derived_units: spec.derivedUnits,
      classification_endpoint: spec.classificationEndpoint,
      activity_threshold_label: spec.activityThresholdLabel,
      activity_threshold_value: Number(spec.activityThresholdValue.toFixed(3)),
      algorithm: `Hybrid L2-Ridge (${bestRegConfig.maxBits} corr-selected ECFP4/MACCS + 37 RDKit descriptors) & L2-Logistic + ECFP4 Tanimoto-kNN (alpha_reg=${bestRegConfig.alpha}, alpha_clf=${bestClfConfig.alpha})`,
      features_summary: `37 RDKit physicochemical/topological descriptors + inside-fold correlation-selected Morgan ECFP4 (1024-bit, r=2) & MACCS (167-bit) keys`,
      dataset_curation: {
        source_name: sourceName,
        source_url: sourceUrl,
        raw_records: rawCount,
        valid_standardized: validStandardized,
        duplicates_removed: duplicatesRemoved,
        conflicting_outliers_removed: conflictingOutliersRemoved,
        curated_compounds: curated.length,
        unique_murcko_scaffolds: uniqueScaffolds,
        train_compounds: trainSamples.length,
        external_test_compounds: testSamples.length,
        split_method: 'Bemis-Murcko Scaffold Split (80/20)',
        cv_method: '5-Fold Murcko Scaffold Cross-Validation',
        curation_steps: [
          'Filter exact relation (=) experimental records with valid bioactivity values',
          'Strip salts & counterions via RDKit fragment analysis keeping largest organic parent',
          'Exclude inorganic/organometallic salts, radicals, and extreme MW (<75 or >1200 Da)',
          'Canonicalize SMILES and aggregate replicate assays via median (drop spread > 1.2 log units)',
          'Partition 80% train / 20% external test via Bemis-Murcko scaffold grouping',
        ],
      },
      cv_regression: cvRegression,
      test_regression: testRegression,
      cv_classification: cvClassification,
      test_classification: testClassification,
      critical_leverage: criticalLeverage,
      descriptor_bounds: {
        mw_min: Number(Math.min(...mws).toFixed(1)),
        mw_max: Number(Math.max(...mws).toFixed(1)),
        logp_min: Number(Math.min(...logps).toFixed(2)),
        logp_max: Number(Math.max(...logps).toFixed(2)),
        tpsa_min: Number(Math.min(...tpsas).toFixed(1)),
        tpsa_max: Number(Math.max(...tpsas).toFixed(1)),
        hbd_max: Math.max(...hbds),
        hba_max: Math.max(...hbas),
      },
      limitations: spec.limitations,
      trained_at: new Date().toISOString(),
    },
    blendAlphaReg: bestRegConfig.alpha,
    blendAlphaClf: bestClfConfig.alpha,
    fullRidge,
    foldRidges,
    fullLogistic,
    foldLogistics,
    neighborRefs: selectStratifiedNeighborRefs(trainSamples, 900),
  };

  console.log(
    `[QSAR Trainer] ${spec.id} RESULTS | CV R2=${cvRegression.r2} RMSE=${cvRegression.rmse} ROC-AUC=${cvClassification.roc_auc} | ExtTest R2=${testRegression.r2} RMSE=${testRegression.rmse} ROC-AUC=${testClassification.roc_auc}`
  );

  fs.mkdirSync(outputDir, { recursive: true });
  fs.writeFileSync(path.join(outputDir, `${spec.id}.json`), JSON.stringify(serialized), 'utf-8');
  return serialized;
}
