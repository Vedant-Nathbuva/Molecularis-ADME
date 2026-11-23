/**
 * MOLECULARIS QSAR Inference Engine
 * Combines:
 *  1) 8 Bemis-Murcko scaffold-validated local ChEMBL & MoleculeNet hybrid ensembles (L2-Ridge + L2-Logistic + ECFP4-kNN)
 *  2) Live OCHEM (ochem.eu) REST public models via strict-TLS async batched prediction
 *  3) Chunked event-loop-yielding execution supporting multi-thousand-molecule screening libraries
 */

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { getRDKitInstance } from '../rdkit_engine.ts';
import { extractQsarFeaturesFromSmiles } from './chem_features.ts';
import { generate3DConformerFromSmiles } from './conformer_3d.ts';
import {
  predictLogisticSample,
  predictRidgeSample,
  queryTanimotoKnn,
  stdDev,
} from './ml_core.ts';
import {
  getOchemModelsCatalog,
  probeOchemServiceConnectivity,
  runOchemBatchForModel,
  VERIFIED_OCHEM_MODELS,
  type OchemModelDefinition,
  type OchemMoleculePredictionResult,
} from './ochem_client.ts';
import type { SerializedQsarModel } from './model_schema.ts';
import type {
  QsarAnalysisResponse,
  QsarBatchSummary,
  QsarDomainStatus,
  QsarEndpointPrediction,
  QsarEngineCapabilityStatus,
  QsarModelMetadata,
  QsarMoleculeResult,
} from './types.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const MODELS_DIR = path.resolve(__dirname, '../qsar_models');

let cachedModels: SerializedQsarModel[] | null = null;

function computeValidationWarning(meta: QsarModelMetadata): string | undefined {
  const warnings: string[] = [];
  if (meta.dataset_curation.curated_compounds > 0 && meta.dataset_curation.curated_compounds < 200) {
    warnings.push(`Small curated dataset (n=${meta.dataset_curation.curated_compounds})`);
  }
  if (meta.test_regression.r2 < 0.30) {
    warnings.push(
      `Modest external scaffold regression R²=${meta.test_regression.r2.toFixed(2)}; prioritize classification probability (AUC=${meta.test_classification.roc_auc.toFixed(2)}) and nearest analog`
    );
  }
  if (meta.test_classification.roc_auc < 0.65) {
    warnings.push(`Limited external test discrimination (ROC-AUC=${meta.test_classification.roc_auc.toFixed(2)})`);
  }
  return warnings.length > 0 ? warnings.join(' · ') : undefined;
}

export function loadQsarModels(): SerializedQsarModel[] {
  if (cachedModels) return cachedModels;
  const registryPath = path.join(MODELS_DIR, 'registry.json');
  if (!fs.existsSync(registryPath)) {
    throw new Error('QSAR model registry not found. Run build_qsar_models.ts first.');
  }
  const catalog: QsarModelMetadata[] = JSON.parse(fs.readFileSync(registryPath, 'utf-8'));
  const loaded: SerializedQsarModel[] = [];
  for (const entry of catalog) {
    const modelPath = path.join(MODELS_DIR, `${entry.id}.json`);
    if (fs.existsSync(modelPath)) {
      const parsed = JSON.parse(fs.readFileSync(modelPath, 'utf-8')) as SerializedQsarModel;
      parsed.metadata.engine_source = 'MOLECULARIS Curated Ensemble';
      parsed.metadata.validation_warning = computeValidationWarning(parsed.metadata);
      loaded.push(parsed);
    }
  }
  cachedModels = loaded;
  return loaded;
}

export async function loadAllQsarCatalog(): Promise<QsarModelMetadata[]> {
  const local = loadQsarModels().map((m) => m.metadata);
  const ochem = await getOchemModelsCatalog();
  return [...ochem, ...local];
}

export function getQsarEngineStatuses(ochemReachable = true): QsarEngineCapabilityStatus[] {
  return [
    {
      engine: 'OCHEM Live REST ModelService (ochem.eu)',
      role: 'External Public QSAR Models (AMES Mutagenicity, CYP1A2/2C9/2C19/2D6/3A4, ER/AR Binding, Aquatic Tox, ALOGPS)',
      status: ochemReachable ? 'Active' : 'Partial / Rate-Limited',
      details:
        'Connects live via strict Let\'s Encrypt YE1/Root-YE TLS to https://ochem.eu/modelservice/getPrediction.do & /model/getFeaturedModelIDs.do with SDF ($$$$) batching, asynchronous metaserver polling ("Request until done"), and genuine OCHEM DM/insideAD metrics.',
    },
    {
      engine: 'RDKit WebAssembly Core',
      role: 'Standardization, Salt Stripping, 37 Descriptors, ECFP4/MACCS & Murcko Scaffolds',
      status: 'Active',
      details:
        'Deterministic Node.js RDKit WASM standardization, largest organic parent salt-stripping, 37 descriptors, 1024-bit ECFP4 + 167-bit MACCS keys, and Bemis-Murcko scaffolds.',
    },
    {
      engine: '3D Conformer & MMFF94 Geometry Engine',
      role: 'Explicit-H 3D Embedding, MMFF94 Optimization & Stereochemistry Verification',
      status: 'Active',
      details:
        'Generates 3D coordinates from RDKit-standardized structures using OpenChemLib torsion-library conformer embedding, explicit hydrogens, and MMFF94 force-field minimization with RDKit connectivity/stereochemistry round-trip checks (for visualization only; QSAR predictions use 2D models).',
    },
    {
      engine: 'MOLECULARIS Curated ChEMBL & MoleculeNet Ensembles',
      role: '8 Target-Specific Potency Models (BACE-1, EGFR, COX-2, DRD2, PPARG, JAK2, MCF-7, S. aureus)',
      status: 'Active',
      details:
        '80/20 Bemis-Murcko scaffold-split & 5-fold cross-validated L2-Ridge, Newton-IRLS L2-Logistic, and ECFP4 Tanimoto-kNN ensembles with Hat-matrix leverage AD.',
    },
    {
      engine: 'EBI ChEMBL & NCBI PubChem Library APIs',
      role: 'Biological Target Search & Multi-Thousand Compound Screening Retrieval',
      status: 'Active',
      details:
        'Queries EBI ChEMBL target/activity REST API and PubChem PUG REST / Entrez BioAssay APIs for paginated structure retrieval up to thousands of molecules.',
    },
    {
      engine: 'OCHEM Private Record Browser (molbrowser)',
      role: 'Bulk Experimental Record Export from ochem.eu',
      status: 'Authenticated Session Required',
      details:
        'ochem.eu/molbrowser/show.do redirects anonymous clients (HTTP 302) to /login/show.do. Public OCHEM prediction execution works without login, whereas bulk training-record browsing on ochem.eu requires user authentication.',
    },
    {
      engine: 'Chemprop / DeepChem D-MPNN',
      role: 'Message-Passing Graph Neural Networks',
      status: 'External Runtime Required',
      details:
        'DeepChem/Chemprop D-MPNN requires a Python/PyTorch worker outside the standalone Node.js runtime; neither approximated nor emulated.',
    },
  ];
}

export interface ParsedInputItem {
  rowIndex: number;
  smiles: string;
  name: string;
}

function parseCsvLine(line: string, delimiter: string): string[] {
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
    } else if (ch === delimiter && !inQuotes) {
      cells.push(cur.trim());
      cur = '';
    } else {
      cur += ch;
    }
  }
  cells.push(cur.trim());
  return cells;
}

export function parseCsvDatasetInput(csvText: string): ParsedInputItem[] {
  const lines = csvText.split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (lines.length === 0) return [];

  const firstLine = lines[0];
  const commaCount = (firstLine.match(/,/g) || []).length;
  const tabCount = (firstLine.match(/\t/g) || []).length;
  const semiCount = (firstLine.match(/;/g) || []).length;
  const delimiter = tabCount >= commaCount && tabCount > semiCount ? '\t' : semiCount > commaCount ? ';' : ',';

  const headerCells = parseCsvLine(firstLine, delimiter).map((h) => h.toLowerCase().replace(/^"|"$/g, '').trim());
  const smilesHeaders = ['smiles', 'canonical_smiles', 'mol', 'structure', 'smi', 'input_smiles'];
  const nameHeaders = ['name', 'compound_name', 'compound', 'id', 'compound_id', 'molecule_name', 'title', 'chembl_id'];

  let smilesCol = headerCells.findIndex((h) => smilesHeaders.includes(h));
  let nameCol = headerCells.findIndex((h) => nameHeaders.includes(h));
  const hasHeader = smilesCol !== -1 || nameCol !== -1;

  if (smilesCol === -1) smilesCol = 0;
  if (nameCol === -1 && headerCells.length > 1) {
    nameCol = smilesCol === 0 ? 1 : 0;
  }

  const startIdx = hasHeader ? 1 : 0;
  const items: ParsedInputItem[] = [];

  for (let i = startIdx; i < lines.length; i++) {
    const cols = parseCsvLine(lines[i], delimiter);
    const smi = (cols[smilesCol] || '').replace(/^"|"$/g, '').trim();
    const rawName = nameCol >= 0 ? (cols[nameCol] || '').replace(/^"|"$/g, '').trim() : '';
    if (!smi && !rawName) continue;
    items.push({
      rowIndex: items.length + 1,
      smiles: smi,
      name: rawName || `CSV Row ${i + 1}`,
    });
  }

  return items;
}

export function parseSmilesTextInput(text: string): ParsedInputItem[] {
  const lines = text.split(/\r?\n/);
  const items: ParsedInputItem[] = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line || line.startsWith('#')) continue;
    const parts = line.split(/\s+/);
    const smiles = parts[0];
    const name = parts.length > 1 ? parts.slice(1).join(' ') : `Compound ${items.length + 1}`;
    items.push({
      rowIndex: items.length + 1,
      smiles,
      name,
    });
  }
  return items;
}

function roundConc(val: number): number {
  if (!Number.isFinite(val)) return 0;
  if (val >= 1000) return Number(val.toFixed(0));
  if (val >= 10) return Number(val.toFixed(1));
  if (val >= 0.1) return Number(val.toFixed(2));
  return Number(val.toFixed(4));
}

async function lookupChemblExactMatch(canonicalSmiles: string): Promise<{
  note: string;
  molecule_chembl_id?: string;
  source_url?: string;
} | undefined> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 2000);
  try {
    const url = `https://www.ebi.ac.uk/chembl/api/data/molecule.json?molecule_structures__canonical_smiles=${encodeURIComponent(
      canonicalSmiles
    )}&limit=1`;
    const resp = await fetch(url, { signal: controller.signal });
    if (!resp.ok) return undefined;
    const data: any = await resp.json();
    const hit = data?.molecules?.[0];
    if (!hit?.molecule_chembl_id) return undefined;
    const id = String(hit.molecule_chembl_id);
    const pref = hit.pref_name ? ` (${hit.pref_name})` : '';
    return {
      note: `Exact canonical structure registered in EBI ChEMBL as ${id}${pref}. Note: Registry link is informational only; QSAR values above are computationally predicted.`,
      molecule_chembl_id: id,
      source_url: `https://www.ebi.ac.uk/chembl/compound_report_card/${id}/`,
    };
  } catch {
    return undefined;
  } finally {
    clearTimeout(timeout);
  }
}

export async function depictSmilesForQsar(smiles: string): Promise<{
  canonical_smiles: string;
  inchi: string;
  molblock: string;
  structure_svg: string;
  conformer_3d: Awaited<ReturnType<typeof generate3DConformerFromSmiles>>;
}> {
  const feat = await extractQsarFeaturesFromSmiles(smiles, true);
  const conformer3d = await generate3DConformerFromSmiles({
    canonicalSmiles: feat.canonicalSmiles,
    hasInorganicAtoms: feat.hasInorganicAtoms,
    inorganicElements: feat.inorganicElements,
    hasRadicals: feat.hasRadicals,
  });
  return {
    canonical_smiles: feat.canonicalSmiles,
    inchi: feat.inchi,
    molblock: feat.molblock,
    structure_svg: feat.structureSvg,
    conformer_3d: conformer3d,
  };
}

function convertOchemResultToPrediction(
  modelDef: OchemModelDefinition,
  meta: QsarModelMetadata,
  res: OchemMoleculePredictionResult | undefined,
  skippedReason?: string
): QsarEndpointPrediction {
  const zeroReg = { r2: 0, rmse: 0, mae: 0, pearson_r: 0, n_samples: 0 };
  const zeroClf = {
    roc_auc: 0,
    pr_auc: 0,
    precision: 0,
    recall: 0,
    f1: 0,
    accuracy: 0,
    n_samples: 0,
    n_positive: 0,
    n_negative: 0,
  };

  if (!res || res.status !== 'success' || !res.prediction) {
    const reason = skippedReason || res?.detailMessage || 'OCHEM prediction unavailable for this molecule.';
    return {
      model_id: meta.id,
      model_name: meta.name,
      target_name: meta.target_name,
      target_id: meta.target_id,
      category: meta.category,
      engine_source: 'OCHEM Live Model Service',
      regression_endpoint: meta.regression_endpoint,
      predicted_p_value: 0,
      regression_units: meta.regression_units,
      derived_endpoint: meta.derived_endpoint,
      predicted_concentration: 0,
      derived_units: meta.derived_units,
      uncertainty_sd: 0,
      prediction_interval_95: [0, 0],
      classification_endpoint: meta.classification_endpoint,
      predicted_class: 'Pending / Unavailable',
      probability_active: 0,
      confidence_level: 'Unavailable',
      activity_threshold_label: meta.activity_threshold_label,
      algorithm_used: meta.algorithm,
      cv_regression: zeroReg,
      test_regression: zeroReg,
      cv_classification: zeroClf,
      test_classification: zeroClf,
      applicability_domain: 'Not Computed by OCHEM Model',
      max_tanimoto_ecfp4: 0,
      mean_top5_tanimoto: 0,
      leverage: 0,
      critical_leverage: 0,
      domain_warnings: [reason],
      ochem_model_id: modelDef.ochemId,
      ochem_model_url: res?.modelDescriptionUrl || `https://ochem.eu/model/${modelDef.ochemId}`,
      ochem_status: skippedReason ? 'skipped' : res?.status || 'failed',
      scientific_interpretation: reason,
    };
  }

  const p = res.prediction;
  const val = Number(p.value);
  const rawStr = p.predictedValueString || String(val);
  const lower = rawStr.toLowerCase();

  let domainStatus: QsarDomainStatus = 'Not Computed by OCHEM Model';
  const domainWarnings: string[] = [];
  if (typeof p.insideAD === 'boolean') {
    if (p.insideAD) {
      domainStatus = 'In Domain';
    } else {
      domainStatus = 'Out of Domain';
      domainWarnings.push(
        `OCHEM insideAD=false${typeof p.dm === 'number' ? ` (distance to model DM=${p.dm.toFixed(3)})` : ''}`
      );
    }
  } else {
    domainWarnings.push('OCHEM model does not report a native DM applicability domain flag for this endpoint.');
  }

  let predictedClass: string = rawStr;
  let probActive = 0.5;

  if (modelDef.isClassification) {
    const isPos =
      modelDef.positiveStrings?.some((tok) => lower === tok || (lower.startsWith(tok) && !lower.includes('non'))) ??
      val >= 0.5;
    if (domainStatus === 'Out of Domain') {
      predictedClass = `${rawStr} (Out of Domain)`;
    } else {
      predictedClass = isPos ? `Active (${rawStr})` : `Inactive (${rawStr})`;
    }
    probActive = Number(Math.max(0, Math.min(1, val)).toFixed(3));
  } else {
    const isPos = modelDef.ochemId === 536 ? val >= -4.0 : modelDef.ochemId === 535 ? val >= 0 : val >= 0.5;
    predictedClass = `${val.toFixed(2)} ${p.unit || modelDef.derivedUnits}`;
    probActive = isPos ? 0.75 : 0.25;
  }

  const derivedVal =
    modelDef.ochemId === 3
      ? roundConc(Math.pow(10, -val))
      : modelDef.ochemId === 536
        ? roundConc(Math.pow(10, val) * 180000) // ~mg/L order only not needed if raw logS displayed cleanly
        : Number(val.toFixed(3));

  const ochemAccStr =
    typeof p.accuracy === 'number' && p.accuracy > 0 ? `Est. accuracy=${(p.accuracy * 100).toFixed(1)}%` : undefined;
  const dmStr = typeof p.dm === 'number' && p.dm > 0 ? `DM=${p.dm.toFixed(3)}` : undefined;
  const metaTail = [ochemAccStr, dmStr].filter(Boolean).join(', ');

  return {
    model_id: meta.id,
    model_name: meta.name,
    target_name: meta.target_name,
    target_id: meta.target_id,
    category: meta.category,
    engine_source: 'OCHEM Live Model Service',
    regression_endpoint: meta.regression_endpoint,
    predicted_p_value: Number(val.toFixed(3)),
    regression_units: meta.regression_units,
    derived_endpoint: meta.derived_endpoint,
    predicted_concentration: modelDef.ochemId === 3 ? derivedVal : Number(val.toFixed(3)),
    derived_units: p.unit || meta.derived_units,
    uncertainty_sd: 0,
    prediction_interval_95: [Number(val.toFixed(3)), Number(val.toFixed(3))],
    classification_endpoint: meta.classification_endpoint,
    predicted_class: predictedClass,
    probability_active: probActive,
    confidence_level: domainStatus === 'Out of Domain' ? 'Unreliable' : 'OCHEM Reported',
    activity_threshold_label: meta.activity_threshold_label,
    algorithm_used: meta.algorithm,
    cv_regression: zeroReg,
    test_regression: zeroReg,
    cv_classification: zeroClf,
    test_classification: zeroClf,
    applicability_domain: domainStatus,
    max_tanimoto_ecfp4: 0,
    mean_top5_tanimoto: 0,
    leverage: typeof p.dm === 'number' ? Number(p.dm.toFixed(4)) : 0,
    critical_leverage: 0,
    domain_warnings: domainWarnings,
    ochem_model_id: modelDef.ochemId,
    ochem_model_url: res.modelDescriptionUrl,
    ochem_raw_value: rawStr,
    ochem_dm: p.dm,
    ochem_accuracy: p.accuracy,
    ochem_inside_ad: p.insideAD,
    ochem_status: 'success',
    scientific_interpretation: `Live OCHEM prediction (${p.property}): "${rawStr}"${
      p.unit && p.unit !== 'CLASS' ? ` ${p.unit}` : ''
    }${metaTail ? ` · ${metaTail}` : ''}. Source: ${res.modelDescriptionUrl}.`,
  };
}

export async function runQsarBatchAnalysis(params: {
  text?: string;
  csvText?: string;
  smiles?: string;
  name?: string;
  items?: ParsedInputItem[];
  selectedModelIds?: string[];
  includeChemblLookup?: boolean;
  maxBatchLimit?: number;
  maxOchemCompounds?: number;
  sourceDatabase?: string;
  sourceTargetLabel?: string;
  onProgress?: (info: {
    stage: 'standardizing_local' | 'polling_ochem';
    processed: number;
    total: number;
    stageLabel: string;
    ochemDetail?: string;
  }) => void;
  isCancelled?: () => boolean;
}): Promise<QsarAnalysisResponse> {
  const tStart = Date.now();
  const RDKit = await getRDKitInstance();
  const rdkitVersion = RDKit.version();

  const localModels = loadQsarModels();
  const ochemCatalog = await getOchemModelsCatalog();

  const requestedIds =
    params.selectedModelIds && params.selectedModelIds.length > 0
      ? new Set(params.selectedModelIds)
      : null;

  const localToRun = requestedIds
    ? localModels.filter((m) => requestedIds.has(m.metadata.id))
    : localModels;

  const ochemToRun: Array<{ def: OchemModelDefinition; meta: QsarModelMetadata }> = [];
  for (const def of VERIFIED_OCHEM_MODELS) {
    const shouldInclude = requestedIds ? requestedIds.has(def.id) : Boolean(def.defaultSelected);
    if (shouldInclude) {
      const meta = ochemCatalog.find((c) => c.id === def.id)!;
      ochemToRun.push({ def, meta });
    }
  }

  if (localToRun.length === 0 && ochemToRun.length === 0) {
    throw new Error('No matching QSAR or OCHEM models selected.');
  }

  let items: ParsedInputItem[] = [];
  if (params.items && params.items.length > 0) {
    items = params.items;
  } else if (params.csvText && params.csvText.trim()) {
    items = parseCsvDatasetInput(params.csvText);
  } else if (params.text && params.text.trim()) {
    items = parseSmilesTextInput(params.text);
  } else if (params.smiles && params.smiles.trim()) {
    items = [{ rowIndex: 1, smiles: params.smiles.trim(), name: params.name?.trim() || 'Compound 1' }];
  }

  if (items.length === 0) {
    throw new Error('No molecular entries detected. Provide a SMILES string, list, CSV dataset, or database library.');
  }

  const maxBatch = params.maxBatchLimit ?? 3000;
  const errors: string[] = [];
  if (items.length > maxBatch) {
    errors.push(`Screening input capped at ${maxBatch} compounds (received ${items.length}).`);
    items = items.slice(0, maxBatch);
  }

  // Defer 2D SVG/InChI depictions for bulk screening (> 50 compounds) to keep memory & JSON crisp; fetched lazily on click
  const deferDepictions = items.length > 50;

  const results: QsarMoleculeResult[] = [];
  const validItemsForOchem: Array<{ resultIdx: number; canonicalSmiles: string }> = [];

  let validCount = 0;
  let invalidCount = 0;
  let inDomainCount = 0;
  let borderlineCount = 0;
  let outDomainCount = 0;
  let activePredCount = 0;

  for (let idx = 0; idx < items.length; idx++) {
    if (params.isCancelled?.()) {
      throw new Error('Screening job cancelled by user.');
    }

    const item = items[idx];
    try {
      const feat = await extractQsarFeaturesFromSmiles(item.smiles, !deferDepictions);
      validCount++;
      validItemsForOchem.push({ resultIdx: results.length, canonicalSmiles: feat.canonicalSmiles });

      const overallWarnings: string[] = [];
      if (feat.saltStripped) {
        overallWarnings.push(
          `Counterions/salts stripped (${feat.originalFragmentCount} fragments) -> parent ${feat.canonicalSmiles}`
        );
      }
      if (feat.hasInorganicAtoms) {
        overallWarnings.push(
          `Non-medicinal/inorganic elements (${feat.inorganicElements.join(', ')}); outside organic QSAR training space.`
        );
      }
      if (feat.hasRadicals) {
        overallWarnings.push('Contains unpaired radical electrons; outside closed-shell training space.');
      }
      if (feat.descriptors.molecular_weight < 75 || feat.descriptors.molecular_weight > 1200) {
        overallWarnings.push(
          `MW (${feat.descriptors.molecular_weight} g/mol) outside typical small-molecule QSAR range (75-1200 Da).`
        );
      }
      if (Math.abs(feat.netCharge) >= 2) {
        overallWarnings.push(`Net formal charge ${feat.netCharge > 0 ? `+${feat.netCharge}` : feat.netCharge} may increase error.`);
      }

      const predictions: QsarEndpointPrediction[] = [];
      let anyInDomain = false;
      let anyBorderline = false;

      for (const model of localToRun) {
        const meta = model.metadata;
        const { prediction: ridgePred, leverage } = predictRidgeSample(
          model.fullRidge,
          feat.continuousVector,
          feat.hybridFpBits
        );
        const foldRegPreds = model.foldRidges.map(
          (fm) => predictRidgeSample(fm, feat.continuousVector, feat.hybridFpBits).prediction
        );
        const foldRegSd = stdDev(foldRegPreds);

        const knn = queryTanimotoKnn(feat.packedEcfp4, model.neighborRefs, 7, 3.0);

        const rawPredP = model.blendAlphaReg * ridgePred + (1 - model.blendAlphaReg) * knn.knnPredY;
        const predP = Number(Math.max(1.0, Math.min(12.5, rawPredP)).toFixed(2));

        const fullLogProb = predictLogisticSample(model.fullLogistic, feat.continuousVector, feat.hybridFpBits);
        const foldLogProbs = model.foldLogistics.map((fl) =>
          predictLogisticSample(fl, feat.continuousVector, feat.hybridFpBits)
        );
        const foldClfSd = stdDev(foldLogProbs);
        const rawProb = model.blendAlphaClf * fullLogProb + (1 - model.blendAlphaClf) * knn.knnPredProb;
        const probActive = Number(Math.min(0.99, Math.max(0.01, rawProb)).toFixed(3));

        const domainWarnings: string[] = [];
        const b = meta.descriptor_bounds;
        let outOfBoundsCount = 0;

        if (feat.hasInorganicAtoms) domainWarnings.push(`Non-organic atoms (${feat.inorganicElements.join(', ')})`);
        if (feat.hasRadicals) domainWarnings.push('Free radical centers');
        if (feat.descriptors.molecular_weight < b.mw_min || feat.descriptors.molecular_weight > b.mw_max) {
          outOfBoundsCount++;
          domainWarnings.push(`MW ${feat.descriptors.molecular_weight} outside bounds (${b.mw_min}-${b.mw_max})`);
        }
        if (feat.descriptors.crippen_logp < b.logp_min || feat.descriptors.crippen_logp > b.logp_max) {
          outOfBoundsCount++;
          domainWarnings.push(`LogP ${feat.descriptors.crippen_logp} outside bounds (${b.logp_min}-${b.logp_max})`);
        }
        if (feat.descriptors.tpsa < b.tpsa_min || feat.descriptors.tpsa > b.tpsa_max) {
          outOfBoundsCount++;
          domainWarnings.push(`TPSA ${feat.descriptors.tpsa} outside bounds (${b.tpsa_min}-${b.tpsa_max})`);
        }
        if (leverage > meta.critical_leverage) {
          domainWarnings.push(`Leverage h=${leverage.toFixed(3)} > h*=${meta.critical_leverage.toFixed(3)}`);
        }
        if (knn.maxTanimoto < 0.25) {
          domainWarnings.push(`Low analog similarity (ECFP4 Tanimoto=${knn.maxTanimoto.toFixed(2)})`);
        }

        let domainStatus: QsarDomainStatus = 'In Domain';
        if (
          feat.hasInorganicAtoms ||
          feat.hasRadicals ||
          feat.descriptors.molecular_weight < 75 ||
          feat.descriptors.molecular_weight > 1200 ||
          leverage > 1.5 * meta.critical_leverage ||
          knn.maxTanimoto < 0.22
        ) {
          domainStatus = 'Out of Domain';
        } else if (
          leverage > meta.critical_leverage ||
          knn.maxTanimoto < 0.36 ||
          outOfBoundsCount >= 2
        ) {
          domainStatus = 'Borderline';
        }

        if (domainStatus === 'In Domain') anyInDomain = true;
        else if (domainStatus === 'Borderline') anyBorderline = true;

        const domainMultiplier = domainStatus === 'Out of Domain' ? 1.55 : domainStatus === 'Borderline' ? 1.2 : 1.0;
        const baseVar =
          0.35 * Math.pow(meta.cv_regression.rmse, 2) +
          Math.pow(foldRegSd, 2) +
          Math.pow(0.55 * (1 - knn.maxTanimoto), 2) +
          Math.pow(0.28 * knn.neighborSpreadSd, 2);
        const uncertaintySd = Number(Math.max(0.25, Math.sqrt(baseVar) * domainMultiplier).toFixed(2));
        const ciLow = Number(Math.max(1.0, predP - 1.96 * uncertaintySd).toFixed(2));
        const ciHigh = Number(Math.min(12.5, predP + 1.96 * uncertaintySd).toFixed(2));

        const predictedConcentration =
          meta.derived_units === 'ug/mL'
            ? roundConc(Math.pow(10, 3 - predP))
            : roundConc(Math.pow(10, 9 - predP));

        let predictedClass: QsarEndpointPrediction['predicted_class'];
        let confidenceLevel: QsarEndpointPrediction['confidence_level'];

        if (domainStatus === 'Out of Domain') {
          predictedClass = 'Unreliable (Out of Domain)';
          confidenceLevel = 'Unreliable';
        } else {
          predictedClass = probActive >= 0.5 ? 'Active' : 'Inactive';
          if (predictedClass === 'Active') activePredCount++;

          const margin = Math.abs(probActive - 0.5);
          if (
            domainStatus === 'In Domain' &&
            knn.maxTanimoto >= 0.45 &&
            margin >= 0.18 &&
            foldRegSd <= 0.55 &&
            foldClfSd <= 0.12
          ) {
            confidenceLevel = 'High';
          } else if (domainStatus === 'In Domain' && margin >= 0.08) {
            confidenceLevel = 'Moderate';
          } else if (domainStatus === 'Borderline' && knn.maxTanimoto >= 0.30 && margin >= 0.22) {
            confidenceLevel = 'Moderate';
          } else {
            confidenceLevel = 'Low';
          }
        }

        const interpretation =
          domainStatus === 'Out of Domain'
            ? `Outside ${meta.target_name} applicability domain (${domainWarnings[0] || 'high distance'}); ${meta.regression_endpoint}=${predP} should not be used for quantitative prioritization.`
            : `Predicted ${meta.regression_endpoint}=${predP} ± ${uncertaintySd} (${meta.derived_endpoint} ≈ ${predictedConcentration} ${meta.derived_units}), P(Active)=${(probActive * 100).toFixed(1)}%. Nearest training analog: Tanimoto=${knn.maxTanimoto.toFixed(2)} (exp. ${knn.nearestY.toFixed(2)}).`;

        predictions.push({
          model_id: meta.id,
          model_name: meta.name,
          target_name: meta.target_name,
          target_id: meta.target_id,
          category: meta.category,
          engine_source: 'MOLECULARIS Curated Ensemble',
          regression_endpoint: meta.regression_endpoint,
          predicted_p_value: predP,
          regression_units: meta.regression_units,
          derived_endpoint: meta.derived_endpoint,
          predicted_concentration: predictedConcentration,
          derived_units: meta.derived_units,
          uncertainty_sd: uncertaintySd,
          prediction_interval_95: [ciLow, ciHigh],
          classification_endpoint: meta.classification_endpoint,
          predicted_class: predictedClass,
          probability_active: probActive,
          confidence_level: confidenceLevel,
          activity_threshold_label: meta.activity_threshold_label,
          algorithm_used: meta.algorithm,
          cv_regression: meta.cv_regression,
          test_regression: meta.test_regression,
          cv_classification: meta.cv_classification,
          test_classification: meta.test_classification,
          applicability_domain: domainStatus,
          max_tanimoto_ecfp4: Number(knn.maxTanimoto.toFixed(3)),
          mean_top5_tanimoto: Number(knn.meanTop5Tanimoto.toFixed(3)),
          leverage: Number(leverage.toFixed(4)),
          critical_leverage: meta.critical_leverage,
          domain_warnings: domainWarnings,
          validation_warning: meta.validation_warning,
          nearest_training_analog: knn.nearestSmiles
            ? {
                smiles: knn.nearestSmiles,
                experimental_p_value: Number(knn.nearestY.toFixed(2)),
                tanimoto: Number(knn.maxTanimoto.toFixed(3)),
              }
            : undefined,
          scientific_interpretation: interpretation,
        });
      }

      const overallDomain: QsarDomainStatus = anyInDomain
        ? 'In Domain'
        : anyBorderline
          ? 'Borderline'
          : ochemToRun.length > 0 && localToRun.length === 0
            ? 'In Domain'
            : 'Out of Domain';

      if (localToRun.length > 0) {
        if (overallDomain === 'In Domain') inDomainCount++;
        else if (overallDomain === 'Borderline') borderlineCount++;
        else outDomainCount++;
      }

      const chemblRef =
        params.includeChemblLookup !== false && items.length <= 8 && !feat.hasInorganicAtoms
          ? await lookupChemblExactMatch(feat.canonicalSmiles)
          : undefined;

      const conformer3d = !deferDepictions
        ? await generate3DConformerFromSmiles({
            canonicalSmiles: feat.canonicalSmiles,
            hasInorganicAtoms: feat.hasInorganicAtoms,
            inorganicElements: feat.inorganicElements,
            hasRadicals: feat.hasRadicals,
          })
        : undefined;

      results.push({
        row_index: item.rowIndex,
        compound_name: item.name,
        input_smiles: item.smiles,
        valid_structure: true,
        canonical_smiles: feat.canonicalSmiles,
        inchi: feat.inchi,
        molblock: deferDepictions ? undefined : feat.molblock,
        structure_svg: deferDepictions ? undefined : feat.structureSvg,
        conformer_3d: conformer3d,
        salt_stripped: feat.saltStripped,
        original_fragment_count: feat.originalFragmentCount,
        net_charge: feat.netCharge,
        has_inorganic_atoms: feat.hasInorganicAtoms,
        inorganic_elements: feat.inorganicElements,
        has_radicals: feat.hasRadicals,
        descriptors: feat.descriptors,
        overall_domain_status: overallDomain,
        overall_warnings: overallWarnings,
        predictions,
        experimental_chembl_reference: chemblRef,
      });
    } catch (err: any) {
      invalidCount++;
      const reason = err?.message || 'Invalid molecular syntax';
      if (errors.length < 40) {
        errors.push(`Row ${item.rowIndex} (${item.name}): ${reason}`);
      }
      results.push({
        row_index: item.rowIndex,
        compound_name: item.name,
        input_smiles: item.smiles,
        valid_structure: false,
        validation_error: reason,
        salt_stripped: false,
        original_fragment_count: 0,
        net_charge: 0,
        has_inorganic_atoms: false,
        inorganic_elements: [],
        has_radicals: false,
        overall_domain_status: 'Invalid Structure',
        overall_warnings: [reason],
        predictions: [],
      });
    }

    // Yield to Node event loop & report progress every 20 molecules so large screenings never starve polling
    if ((idx + 1) % 20 === 0 || idx === items.length - 1) {
      params.onProgress?.({
        stage: 'standardizing_local',
        processed: idx + 1,
        total: items.length,
        stageLabel: `Standardized & evaluated local descriptors/QSAR (${idx + 1}/${items.length})`,
      });
      await new Promise((r) => setImmediate(r));
    }
  }

  // Execute Live OCHEM Models in $$$$-separated batches with async polling
  let ochemPredictionsCompleted = 0;
  let ochemAnyReachable = true;

  if (ochemToRun.length > 0 && validItemsForOchem.length > 0) {
    const ochemCap = params.maxOchemCompounds ?? 400;
    const ochemSlice = validItemsForOchem.slice(0, ochemCap);
    const ochemSkipped = validItemsForOchem.slice(ochemCap);

    if (ochemSkipped.length > 0) {
      errors.push(
        `Live OCHEM REST submission ran on the first ${ochemCap} valid structures per selected OCHEM model to respect external metaserver queue limits (${ochemSkipped.length} remaining structures were evaluated locally without OCHEM calls).`
      );
    }

    const smilesBatch = ochemSlice.map((v) => v.canonicalSmiles);
    const maxPollWindow = params.onProgress ? 95000 : validItemsForOchem.length <= 20 ? 50000 : 60000;

    for (let mIdx = 0; mIdx < ochemToRun.length; mIdx++) {
      const { def, meta } = ochemToRun[mIdx];
      const batchOut = await runOchemBatchForModel({
        modelDef: def,
        smilesList: smilesBatch,
        chunkSize: 30,
        maxPollTimeMs: maxPollWindow,
        pollIntervalMs: 2500,
        isCancelled: params.isCancelled,
        onProgress: ({ completedChunks, totalChunks, statusText }) => {
          params.onProgress?.({
            stage: 'polling_ochem',
            processed: completedChunks,
            total: Math.max(1, totalChunks),
            stageLabel: `Executing OCHEM Live QSAR (${mIdx + 1}/${ochemToRun.length})`,
            ochemDetail: statusText,
          });
        },
      });

      let modelSuccesses = 0;
      for (let i = 0; i < ochemSlice.length; i++) {
        const resIdx = ochemSlice[i].resultIdx;
        const rawOchem = batchOut[i];
        const pred = convertOchemResultToPrediction(def, meta, rawOchem);
        if (pred.ochem_status === 'success') {
          modelSuccesses++;
          ochemPredictionsCompleted++;
          if (pred.predicted_class.startsWith('Active') && pred.applicability_domain !== 'Out of Domain') {
            activePredCount++;
          }
        }
        results[resIdx].predictions.unshift(pred);
      }

      if (modelSuccesses === 0 && ochemSlice.length > 0) {
        ochemAnyReachable = false;
        const sampleErr = batchOut[0]?.detailMessage || 'OCHEM task pending/timed out';
        errors.push(`OCHEM Model #${def.ochemId} (${def.name}): ${sampleErr}`);
      }

      for (const skipped of ochemSkipped) {
        const pred = convertOchemResultToPrediction(
          def,
          meta,
          undefined,
          `Skipped external OCHEM call beyond ${ochemCap}-compound live queue cap.`
        );
        results[skipped.resultIdx].predictions.unshift(pred);
      }
    }

    // Recompute overall domain cleanly if ONLY OCHEM models were run
    if (localToRun.length === 0) {
      inDomainCount = 0;
      borderlineCount = 0;
      outDomainCount = 0;
      for (const r of results) {
        if (!r.valid_structure) continue;
        const anyOchemIn = r.predictions.some((p) => p.applicability_domain === 'In Domain');
        const anyOchemOut = r.predictions.some((p) => p.applicability_domain === 'Out of Domain');
        r.overall_domain_status = anyOchemIn
          ? 'In Domain'
          : anyOchemOut
            ? 'Out of Domain'
            : 'Not Computed by OCHEM Model';
        if (r.overall_domain_status === 'In Domain') inDomainCount++;
        else if (r.overall_domain_status === 'Out of Domain') outDomainCount++;
      }
    }
  } else if (ochemToRun.length > 0) {
    const probe = await probeOchemServiceConnectivity();
    ochemAnyReachable = probe.reachable;
  }

  const catalogUsed: QsarModelMetadata[] = [
    ...ochemToRun.map((o) => o.meta),
    ...localToRun.map((l) => l.metadata),
  ];

  const summary: QsarBatchSummary = {
    total_submitted: items.length,
    valid_structures: validCount,
    invalid_structures: invalidCount,
    in_domain_compounds: inDomainCount,
    borderline_compounds: borderlineCount,
    out_of_domain_compounds: outDomainCount,
    active_predictions_count: activePredCount,
    models_executed: catalogUsed.length,
    local_models_executed: localToRun.length,
    ochem_models_executed: ochemToRun.length,
    ochem_predictions_completed: ochemPredictionsCompleted,
    source_database: params.sourceDatabase,
    source_target_label: params.sourceTargetLabel,
    duration_ms: Date.now() - tStart,
  };

  return {
    success: validCount > 0,
    timestamp: new Date().toISOString(),
    rdkit_version: rdkitVersion,
    summary,
    engine_statuses: getQsarEngineStatuses(ochemAnyReachable),
    models_catalog: catalogUsed,
    results,
    errors,
    depictions_deferred: deferDepictions,
  };
}
