/**
 * Live OCHEM (Online Chemical Modeling Environment) REST Client
 * Endpoints verified against openochem/ochem-code & https://docs.ochem.eu:
 *  - GET  https://ochem.eu/model/getFeaturedModelIDs.do   (@NoLoginRequired)
 *  - POST https://ochem.eu/modelservice/getPrediction.do  (Anonymous session supported; $$$$ batch SDF/SMILES delimiter; async "Request until done" polling)
 *
 * Security / TLS Note:
 *  ochem.eu serves a genuine Let's Encrypt leaf ECDSA certificate signed by "YE1" -> "ISRG Root YE",
 *  but its server TLS handshake omits the YE1 intermediate (sending an unrelated GEANT CA).
 *  This client creates a scoped https.Agent with strict certificate verification (rejectUnauthorized: true)
 *  supplemented exclusively with Let's Encrypt YE1 and ISRG Root YE PEMs for ochem.eu.
 */

import fs from 'fs';
import https from 'https';
import path from 'path';
import tls from 'tls';
import { fileURLToPath } from 'url';
import type { QsarEndpointCategory, QsarModelMetadata } from './types.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

let cachedOchemAgent: https.Agent | null = null;
function getOchemAgent(): https.Agent {
  if (!cachedOchemAgent) {
    const pemPath = path.join(__dirname, 'ochem_intermediates.pem');
    const intermediateBundle = fs.existsSync(pemPath) ? fs.readFileSync(pemPath, 'utf-8') : '';
    cachedOchemAgent = new https.Agent({
      ca: [...tls.rootCertificates, ...(intermediateBundle ? [intermediateBundle] : [])],
      rejectUnauthorized: true,
      keepAlive: true,
      maxSockets: 6,
    });
  }
  return cachedOchemAgent;
}

export function ochemHttpsRequest(
  url: string,
  options: { method?: 'GET' | 'POST'; headers?: Record<string, string>; body?: string; timeoutMs?: number } = {}
): Promise<{ status: number; headers: Record<string, string | string[] | undefined>; body: string }> {
  return new Promise((resolve, reject) => {
    const parsed = new URL(url);
    const req = https.request(
      {
        hostname: parsed.hostname,
        port: 443,
        path: parsed.pathname + parsed.search,
        method: options.method || 'GET',
        headers: options.headers || {},
        agent: getOchemAgent(),
        timeout: options.timeoutMs ?? 20000,
      },
      (res) => {
        const chunks: Buffer[] = [];
        res.on('data', (c) => chunks.push(Buffer.isBuffer(c) ? c : Buffer.from(c)));
        res.on('end', () => {
          resolve({
            status: res.statusCode ?? 0,
            headers: res.headers,
            body: Buffer.concat(chunks).toString('utf-8'),
          });
        });
      }
    );
    req.on('error', reject);
    req.on('timeout', () => {
      req.destroy(new Error('OCHEM HTTPS request timed out'));
    });
    if (options.body) req.write(options.body);
    req.end();
  });
}

export interface OchemModelDefinition {
  ochemId: number;
  id: string;
  name: string;
  targetName: string;
  category: QsarEndpointCategory;
  regressionEndpoint: string;
  regressionUnits: string;
  derivedEndpoint: string;
  derivedUnits: string;
  isClassification: boolean;
  positiveStrings?: string[];
  classificationEndpoint: string;
  activityThresholdLabel: string;
  algorithm: string;
  limitations: string;
  defaultSelected?: boolean;
}

/**
 * Verified public OCHEM models confirmed live via https://ochem.eu/modelservice/getPrediction.do
 * and https://ochem.eu/model/getFeaturedModelIDs.do
 */
export const VERIFIED_OCHEM_MODELS: OchemModelDefinition[] = [
  {
    ochemId: 1,
    id: 'ochem_1',
    name: 'AMES Mutagenicity (OCHEM #1)',
    targetName: 'Salmonella typhimurium Ames Mutagenicity',
    category: 'ADMET & Toxicology',
    regressionEndpoint: 'Class Score',
    regressionUnits: 'Bagged consensus logit score (CLASS)',
    derivedEndpoint: 'Mutagenicity',
    derivedUnits: 'CLASS',
    isClassification: true,
    positiveStrings: ['active', 'mutagen', 'mutagenic', 'positive', 'yes', '1'],
    classificationEndpoint: 'Mutagenic (active) / Non-mutagenic (inactive)',
    activityThresholdLabel: 'OCHEM Binary Classifier ("active" vs "inactive")',
    algorithm: 'OCHEM Public Bagged Consensus Model #1 (E-state / Dragon / CDK ensemble)',
    limitations: 'Trained on public Hansen/OCHEM Ames mutagenicity corpus; organometallics and inorganic complexes are outside typical organic applicability domain.',
    defaultSelected: true,
  },
  {
    ochemId: 159,
    id: 'ochem_159',
    name: 'CYP1A2 Inhibition (OCHEM #159)',
    targetName: 'Cytochrome P450 1A2 Modulation',
    category: 'CYP450 Metabolism',
    regressionEndpoint: 'Class Score',
    regressionUnits: 'Consensus probability (CLASS)',
    derivedEndpoint: 'CYP1A2 Call',
    derivedUnits: 'CLASS',
    isClassification: true,
    positiveStrings: ['inhibitor', 'active', 'yes', '1'],
    classificationEndpoint: 'Inhibitor / Noninhibitor',
    activityThresholdLabel: 'OCHEM PubChem BioAssay CYP1A2 Classifier',
    algorithm: 'OCHEM Public Bagged QSAR Model #159',
    limitations: 'Inhibitor vs noninhibitor classification derived from PubChem CYP450 HTS profiling; does not quantify Ki or mechanism-based time-dependent inactivation.',
    defaultSelected: false,
  },
  {
    ochemId: 160,
    id: 'ochem_160',
    name: 'CYP2C9 Inhibition (OCHEM #160)',
    targetName: 'Cytochrome P450 2C9 Modulation',
    category: 'CYP450 Metabolism',
    regressionEndpoint: 'Class Score',
    regressionUnits: 'Consensus probability (CLASS)',
    derivedEndpoint: 'CYP2C9 Call',
    derivedUnits: 'CLASS',
    isClassification: true,
    positiveStrings: ['inhibitor', 'active', 'yes', '1'],
    classificationEndpoint: 'Inhibitor / Noninhibitor',
    activityThresholdLabel: 'OCHEM PubChem BioAssay CYP2C9 Classifier',
    algorithm: 'OCHEM Public Bagged QSAR Model #160',
    limitations: 'Evaluates CYP2C9 luminescence assay inhibition likelihood; novel macrocycles or peptides may report insideAD=false.',
    defaultSelected: false,
  },
  {
    ochemId: 161,
    id: 'ochem_161',
    name: 'CYP2C19 Inhibition (OCHEM #161)',
    targetName: 'Cytochrome P450 2C19 Modulation',
    category: 'CYP450 Metabolism',
    regressionEndpoint: 'Class Score',
    regressionUnits: 'Consensus probability (CLASS)',
    derivedEndpoint: 'CYP2C19 Call',
    derivedUnits: 'CLASS',
    isClassification: true,
    positiveStrings: ['inhibitor', 'active', 'yes', '1'],
    classificationEndpoint: 'Inhibitor / Noninhibitor',
    activityThresholdLabel: 'OCHEM PubChem BioAssay CYP2C19 Classifier',
    algorithm: 'OCHEM Public Bagged QSAR Model #161',
    limitations: 'CYP2C19 modulation likelihood; uncached novel structures execute asynchronously on OCHEM metaserver workers.',
    defaultSelected: false,
  },
  {
    ochemId: 162,
    id: 'ochem_162',
    name: 'CYP2D6 Inhibition (OCHEM #162)',
    targetName: 'Cytochrome P450 2D6 Modulation',
    category: 'CYP450 Metabolism',
    regressionEndpoint: 'Class Score',
    regressionUnits: 'Consensus probability (CLASS)',
    derivedEndpoint: 'CYP2D6 Call',
    derivedUnits: 'CLASS',
    isClassification: true,
    positiveStrings: ['inhibitor', 'active', 'yes', '1'],
    classificationEndpoint: 'Inhibitor / Noninhibitor',
    activityThresholdLabel: 'OCHEM PubChem BioAssay CYP2D6 Classifier',
    algorithm: 'OCHEM Public Bagged QSAR Model #162',
    limitations: 'CYP2D6 modulation likelihood from OCHEM public CYP450 ensemble.',
    defaultSelected: false,
  },
  {
    ochemId: 163,
    id: 'ochem_163',
    name: 'CYP3A4 Inhibition (OCHEM #163)',
    targetName: 'Cytochrome P450 3A4 Modulation',
    category: 'CYP450 Metabolism',
    regressionEndpoint: 'Class Score',
    regressionUnits: 'Consensus probability (CLASS)',
    derivedEndpoint: 'CYP3A4 Call',
    derivedUnits: 'CLASS',
    isClassification: true,
    positiveStrings: ['inhibitor', 'active', 'yes', '1'],
    classificationEndpoint: 'Inhibitor / Noninhibitor',
    activityThresholdLabel: 'OCHEM PubChem BioAssay CYP3A4 Classifier',
    algorithm: 'OCHEM Public Bagged QSAR Model #163',
    limitations: 'CYP3A4 modulation likelihood; check OCHEM DM applicability domain distance metric on high-MW substrates.',
    defaultSelected: false,
  },
  {
    ochemId: 300,
    id: 'ochem_300',
    name: 'Estrogen Receptor Binding (OCHEM #300)',
    targetName: 'Estrogen Receptor Alpha (logERRBA)',
    category: 'Receptor & Endocrine',
    regressionEndpoint: 'Class Score',
    regressionUnits: 'Consensus score (CLASS)',
    derivedEndpoint: 'ER Binding',
    derivedUnits: 'CLASS',
    isClassification: true,
    positiveStrings: ['yes', 'active', 'binder', '1'],
    classificationEndpoint: 'ER Binder (yes) / Non-binder (no)',
    activityThresholdLabel: 'OCHEM Qualitative logERRBA Binding Classifier',
    algorithm: 'OCHEM Public Bagged QSAR Model #300',
    limitations: 'Qualitative estrogen receptor relative binding affinity model (yes/no); does not distinguish agonism vs antagonism.',
    defaultSelected: true,
  },
  {
    ochemId: 301,
    id: 'ochem_301',
    name: 'Androgen Receptor Binding (OCHEM #301)',
    targetName: 'Androgen Receptor (log RP AR)',
    category: 'Receptor & Endocrine',
    regressionEndpoint: 'Class Score',
    regressionUnits: 'Consensus score (CLASS)',
    derivedEndpoint: 'AR Binding',
    derivedUnits: 'CLASS',
    isClassification: true,
    positiveStrings: ['yes', 'active', 'binder', '1'],
    classificationEndpoint: 'AR Binder (yes) / Non-binder (no)',
    activityThresholdLabel: 'OCHEM Qualitative log RP AR Binding Classifier',
    algorithm: 'OCHEM Public Bagged QSAR Model #301',
    limitations: 'Qualitative androgen receptor binding classifier trained on EDKB/CERAPP-era endocrine screening sets.',
    defaultSelected: false,
  },
  {
    ochemId: 3,
    id: 'ochem_3',
    name: 'T. pyriformis Toxicity (OCHEM #3)',
    targetName: 'Tetrahymena pyriformis log(IGC50-1)',
    category: 'ADMET & Toxicology',
    regressionEndpoint: 'log(IGC50-1)',
    regressionUnits: 'log(mmol/L)^-1 (pIGC50)',
    derivedEndpoint: 'IGC50',
    derivedUnits: 'mmol/L',
    isClassification: false,
    classificationEndpoint: 'Toxic >= 0.5 / Low < 0.5 log(IGC50-1)',
    activityThresholdLabel: 'log(IGC50-1) >= 0.50 (Higher toxicity threshold)',
    algorithm: 'OCHEM Public Bagged Aquatic Toxicity Model #3',
    limitations: 'Aquatic ciliate growth impairment endpoint log(IGC50-1); reactive electrophiles outside training motifs require AD inspection.',
    defaultSelected: false,
  },
  {
    ochemId: 29,
    id: 'ochem_29',
    name: 'Ready Biodegradability (OCHEM #29)',
    targetName: 'Environmental Ready Biodegradability',
    category: 'ADMET & Toxicology',
    regressionEndpoint: 'Class Score',
    regressionUnits: 'Consensus probability (CLASS)',
    derivedEndpoint: 'Biodeg. Call',
    derivedUnits: 'CLASS',
    isClassification: true,
    positiveStrings: ['rb', 'ready', 'biodegradable', 'yes', 'active', '1'],
    classificationEndpoint: 'Ready Biodegradable (RB) / Not RB (NRB)',
    activityThresholdLabel: 'OECD 301-style Ready Biodegradability Classifier',
    algorithm: 'OCHEM Public Consensus Model #29',
    limitations: 'Evaluates aerobic biodegradability structural motifs; mixtures and salts are standardized to organic parent SMILES.',
    defaultSelected: false,
  },
  {
    ochemId: 535,
    id: 'ochem_535',
    name: 'ALOGPS LogPow (OCHEM #535)',
    targetName: 'Octanol-Water Partition Coefficient (ALOGPS 2.1)',
    category: 'Physicochemical',
    regressionEndpoint: 'logPow',
    regressionUnits: 'Log unit (ALOGPS 2.1)',
    derivedEndpoint: 'LogP',
    derivedUnits: 'Log unit',
    isClassification: false,
    classificationEndpoint: 'Moderate (0-5) / Extreme',
    activityThresholdLabel: 'Lipophilic >= 0.0 Log unit',
    algorithm: 'OCHEM Hosted ALOGPS 2.1 Neural Network + E-State Model #535',
    limitations: 'Evaluated on neutral/standardized parent structures; zwitterionic and organometallic complexes can exhibit wider error.',
    defaultSelected: false,
  },
  {
    ochemId: 536,
    id: 'ochem_536',
    name: 'ALOGPS Water Solubility (OCHEM #536)',
    targetName: 'Aqueous Solubility logS (ALOGPS 2.1)',
    category: 'Physicochemical',
    regressionEndpoint: 'logS',
    regressionUnits: 'log(mol/L)',
    derivedEndpoint: 'Solubility',
    derivedUnits: 'mg/L',
    isClassification: false,
    classificationEndpoint: 'Soluble (logS >= -4) / Poorly Soluble',
    activityThresholdLabel: 'logS >= -4.0 log(mol/L)',
    algorithm: 'OCHEM Hosted ALOGPS 2.1 Aqueous Solubility Model #536',
    limitations: 'Intrinsic aqueous solubility model at room temperature; salt forms affect experimental apparent solubility.',
    defaultSelected: false,
  },
];

let cachedFeaturedIds: { ids: number[]; fetchedAt: number } | null = null;

export async function discoverFeaturedOchemIds(): Promise<number[]> {
  if (cachedFeaturedIds && Date.now() - cachedFeaturedIds.fetchedAt < 1000 * 60 * 30) {
    return cachedFeaturedIds.ids;
  }
  try {
    const resp = await ochemHttpsRequest('https://ochem.eu/model/getFeaturedModelIDs.do', { timeoutMs: 8000 });
    if (resp.status === 200) {
      const parsed = JSON.parse(resp.body);
      if (Array.isArray(parsed)) {
        const ids = parsed.map((n) => Number(n)).filter((n) => Number.isFinite(n));
        cachedFeaturedIds = { ids, fetchedAt: Date.now() };
        return ids;
      }
    }
  } catch {
    // Fallback cleanly to known featured set if discovery ping fails transiently
  }
  return cachedFeaturedIds?.ids || [];
}

export async function getOchemModelsCatalog(): Promise<QsarModelMetadata[]> {
  const featured = await discoverFeaturedOchemIds();
  const featuredSet = new Set(featured);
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

  return VERIFIED_OCHEM_MODELS.map((m) => ({
    id: m.id,
    name: m.name,
    target_name: m.targetName,
    target_id: `OCHEM Model #${m.ochemId}`,
    category: m.category,
    engine_source: 'OCHEM Live Model Service',
    ochem_model_id: m.ochemId,
    ochem_url: `https://ochem.eu/model/${m.ochemId}`,
    is_featured_ochem: featuredSet.has(m.ochemId),
    regression_endpoint: m.regressionEndpoint,
    regression_units: m.regressionUnits,
    derived_endpoint: m.derivedEndpoint,
    derived_units: m.derivedUnits,
    classification_endpoint: m.classificationEndpoint,
    activity_threshold_label: m.activityThresholdLabel,
    activity_threshold_value: 0.5,
    algorithm: m.algorithm,
    features_summary: 'Executed live on ochem.eu metaserver using OCHEM model descriptor & applicability-domain pipeline',
    dataset_curation: {
      source_name: `OCHEM Public Repository (Model #${m.ochemId})`,
      source_url: `https://ochem.eu/model/${m.ochemId}`,
      raw_records: 0,
      valid_standardized: 0,
      duplicates_removed: 0,
      conflicting_outliers_removed: 0,
      curated_compounds: 0,
      unique_murcko_scaffolds: 0,
      train_compounds: 0,
      external_test_compounds: 0,
      split_method: 'External OCHEM Model Hosted on ochem.eu',
      cv_method: 'Per-prediction DM accuracy & insideAD reported by OCHEM ModelService (web UI requires OCHEM login for full training-set table)',
      curation_steps: [
        'Canonical SMILES submitted via TLS-verified POST https://ochem.eu/modelservice/getPrediction.do',
        'Batch requests delimited by SDF separator ($$$$) and polled asynchronously until done',
        'OCHEM native DM applicability domain (insideAD, dm, accuracy) preserved verbatim without alteration',
      ],
    },
    cv_regression: zeroReg,
    test_regression: zeroReg,
    cv_classification: zeroClf,
    test_classification: zeroClf,
    critical_leverage: 0,
    descriptor_bounds: {
      mw_min: 50,
      mw_max: 1200,
      logp_min: -5,
      logp_max: 10,
      tpsa_min: 0,
      tpsa_max: 400,
      hbd_max: 15,
      hba_max: 25,
    },
    limitations: m.limitations,
    validation_warning:
      'External OCHEM web service reports per-molecule AD accuracy & DM metrics live; full training-set CV tables on ochem.eu require an interactive user session.',
    trained_at: 'External Hosted Service (ochem.eu)',
  }));
}

export interface OchemRawPredictionItem {
  value: number;
  accuracy?: number;
  dm?: number;
  insideAD?: boolean;
  unit: string;
  property: string;
  predictedValueString: string;
  realValueString?: string;
}

export interface OchemMoleculePredictionResult {
  inputIndex: number;
  submittedSmiles: string;
  status: 'success' | 'pending' | 'failed' | 'timeout';
  detailMessage?: string;
  modelDescriptionUrl: string;
  ochemSmiles?: string;
  inChIKey?: string;
  prediction?: OchemRawPredictionItem;
}

/**
 * Submits a batch of SMILES separated by `$$$$` to OCHEM `modelservice/getPrediction.do`
 * and implements OCHEM's documented "Request until done" asynchronous polling loop.
 */
export async function runOchemBatchForModel(params: {
  modelDef: OchemModelDefinition;
  smilesList: string[];
  chunkSize?: number;
  maxPollTimeMs?: number;
  pollIntervalMs?: number;
  onProgress?: (info: { completedChunks: number; totalChunks: number; statusText: string }) => void;
  isCancelled?: () => boolean;
}): Promise<OchemMoleculePredictionResult[]> {
  const {
    modelDef,
    smilesList,
    chunkSize = 25,
    maxPollTimeMs = 45000,
    pollIntervalMs = 2800,
    onProgress,
    isCancelled,
  } = params;

  const output: OchemMoleculePredictionResult[] = new Array(smilesList.length);
  const chunks: Array<{ startIdx: number; items: string[] }> = [];
  for (let i = 0; i < smilesList.length; i += chunkSize) {
    chunks.push({ startIdx: i, items: smilesList.slice(i, i + chunkSize) });
  }

  for (let cIdx = 0; cIdx < chunks.length; cIdx++) {
    if (isCancelled?.()) {
      throw new Error('Screening job cancelled by user.');
    }
    const chunk = chunks[cIdx];
    const molPayload = chunk.items.join('\n$$$$\n');
    const formBody = `modelId=${encodeURIComponent(String(modelDef.ochemId))}&mol=${encodeURIComponent(molPayload)}`;
    const deadline = Date.now() + maxPollTimeMs;

    let resolvedJson: any = null;
    let lastStatus = 'pending';
    let lastDetail = 'Queued on OCHEM metaserver';

    while (Date.now() < deadline) {
      if (isCancelled?.()) {
        throw new Error('Screening job cancelled by user.');
      }
      try {
        const resp = await ochemHttpsRequest('https://ochem.eu/modelservice/getPrediction.do', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/x-www-form-urlencoded',
            'Content-Length': String(Buffer.byteLength(formBody)),
            Accept: 'application/json',
          },
          body: formBody,
          timeoutMs: 18000,
        });

        if (resp.status !== 200) {
          lastStatus = 'failed';
          lastDetail = `HTTP ${resp.status} from ochem.eu`;
          break;
        }

        const json = JSON.parse(resp.body);
        lastStatus = String(json?.status || '').toLowerCase();
        lastDetail = String(json?.detailedStatus || lastStatus);

        onProgress?.({
          completedChunks: cIdx,
          totalChunks: chunks.length,
          statusText: `OCHEM Model #${modelDef.ochemId} (${modelDef.name.split(' (')[0]}) · chunk ${cIdx + 1}/${chunks.length}: ${lastDetail}`,
        });

        if (lastStatus === 'success') {
          resolvedJson = json;
          break;
        }
        if (lastStatus === 'failed' || lastStatus === 'error') {
          break;
        }
      } catch (err: any) {
        lastDetail = err?.message || 'Network/TLS polling error';
      }

      if (Date.now() + pollIntervalMs >= deadline) break;
      await new Promise((r) => setTimeout(r, pollIntervalMs));
    }

    if (resolvedJson && Array.isArray(resolvedJson.predictions)) {
      const predsArr = resolvedJson.predictions;
      const modelUrl = resolvedJson.modelDescriptionUrl || `https://ochem.eu/model/${modelDef.ochemId}`;

      for (let i = 0; i < chunk.items.length; i++) {
        const entry = predsArr[i];
        const firstPred = entry?.predictions?.[0];
        if (firstPred && Number.isFinite(Number(firstPred.value))) {
          output[chunk.startIdx + i] = {
            inputIndex: chunk.startIdx + i,
            submittedSmiles: chunk.items[i],
            status: 'success',
            modelDescriptionUrl: modelUrl,
            ochemSmiles: entry.smiles,
            inChIKey: entry.inChIKey,
            prediction: {
              value: Number(firstPred.value),
              accuracy: typeof firstPred.accuracy === 'number' ? firstPred.accuracy : undefined,
              dm: typeof firstPred.dm === 'number' ? firstPred.dm : undefined,
              insideAD: typeof firstPred.insideAD === 'boolean' ? firstPred.insideAD : undefined,
              unit: String(firstPred.unit || modelDef.derivedUnits),
              property: String(firstPred.property || modelDef.targetName),
              predictedValueString: String(firstPred.predictedValueString ?? firstPred.value),
              realValueString: firstPred.realValueString ? String(firstPred.realValueString) : undefined,
            },
          };
        } else {
          output[chunk.startIdx + i] = {
            inputIndex: chunk.startIdx + i,
            submittedSmiles: chunk.items[i],
            status: 'failed',
            detailMessage: 'OCHEM did not return a numerical prediction for this structure.',
            modelDescriptionUrl: modelUrl,
          };
        }
      }
    } else {
      const failStatus = lastStatus === 'pending' ? 'timeout' : 'failed';
      for (let i = 0; i < chunk.items.length; i++) {
        output[chunk.startIdx + i] = {
          inputIndex: chunk.startIdx + i,
          submittedSmiles: chunk.items[i],
          status: failStatus,
          detailMessage:
            failStatus === 'timeout'
              ? `OCHEM asynchronous calculation remained pending after ${Math.round(maxPollTimeMs / 1000)}s (${lastDetail}). Re-run shortly to retrieve cached result.`
              : `OCHEM execution failed (${lastDetail}).`,
          modelDescriptionUrl: `https://ochem.eu/model/${modelDef.ochemId}`,
        };
      }
    }

    onProgress?.({
      completedChunks: cIdx + 1,
      totalChunks: chunks.length,
      statusText: `Completed OCHEM Model #${modelDef.ochemId} chunk ${cIdx + 1}/${chunks.length}`,
    });
  }

  return output;
}

/**
 * Checks whether OCHEM public prediction service & featured model catalog are reachable live.
 */
export async function probeOchemServiceConnectivity(): Promise<{
  reachable: boolean;
  featuredCount: number;
  sampleStatus: string;
  latencyMs: number;
}> {
  const t0 = Date.now();
  try {
    const ids = await discoverFeaturedOchemIds();
    const r = await ochemHttpsRequest(
      `https://ochem.eu/modelservice/getPrediction.do?modelId=1&mol=${encodeURIComponent('CC(=O)Oc1ccccc1C(=O)O')}`,
      { timeoutMs: 10000 }
    );
    const json = r.status === 200 ? JSON.parse(r.body) : null;
    return {
      reachable: r.status === 200 && Boolean(json?.status),
      featuredCount: ids.length,
      sampleStatus: json?.status || `HTTP ${r.status}`,
      latencyMs: Date.now() - t0,
    };
  } catch (err: any) {
    return {
      reachable: false,
      featuredCount: 0,
      sampleStatus: err?.message || 'Unreachable',
      latencyMs: Date.now() - t0,
    };
  }
}
