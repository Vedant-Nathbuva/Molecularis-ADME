import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { analyzeMoleculeWASM, parseInputLines } from './server/rdkit_engine.ts';
import { runValidationSuite } from './server/validation_suite.ts';
import {
  depictSmilesForQsar,
  getQsarEngineStatuses,
  loadAllQsarCatalog,
  runQsarBatchAnalysis,
} from './server/qsar/qsar_engine.ts';
import { retrieveCompoundsFromDatabase, searchDatabaseTargets } from './server/qsar/db_retriever.ts';
import { cancelScreeningJob, getScreeningJobStatus, startScreeningJob } from './server/qsar/job_manager.ts';
import { runQsarValidationSuite } from './server/qsar/qsar_validation.ts';
import type { CompoundDatabaseSource } from './server/qsar/types.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = Number(process.env.PORT) || 3000;

app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));

// Serve static assets from public/ folder directly with proper MIME types
app.use(express.static(path.join(__dirname, 'public')));

// Chemical examples library
const PRESET_EXAMPLES = [
  { name: 'Aspirin', smiles: 'CC(=O)Oc1ccccc1C(=O)O', category: 'Analgesic / Anti-inflammatory', mw: 180.16 },
  { name: 'Ibuprofen', smiles: 'CC(C)Cc1ccc(cc1)C(C)C(=O)O', category: 'NSAID', mw: 206.28 },
  { name: 'Paracetamol', smiles: 'CC(=O)Nc1ccc(O)cc1', category: 'Analgesic / Antipyretic', mw: 151.16 },
  { name: 'Caffeine', smiles: 'Cn1c(=O)c2c(ncn2C)n(C)c1=O', category: 'CNS Stimulant', mw: 194.19 },
  { name: 'Atorvastatin', smiles: 'CC(C)c1c(C(=O)Nc2ccccc2)c(-c2ccccc2)c(-c2ccc(F)cc2)n1CC[C@@H](O)C[C@@H](O)CC(=O)O', category: 'Statin / HMG-CoA reductase inhibitor', mw: 558.65 },
  { name: 'Imatinib', smiles: 'Cc1ccc(cc1Nc1nccc(n1)c1cccnc1)NC(=O)c1ccc(cc1)CN1CCN(C)CC1', category: 'Tyrosine kinase inhibitor', mw: 493.62 },
  { name: 'Omeprazole', smiles: 'COc1ccc2[nH]c(nc2c1)S(=O)Cc1ncc(C)c(OC)c1C', category: 'Proton-pump inhibitor', mw: 345.42 },
  { name: 'Metformin', smiles: 'CN(C)C(=N)NC(=N)N', category: 'Biguanide / Antidiabetic', mw: 129.16 },
  { name: 'Salicylic acid', smiles: 'O=C(O)c1ccccc1O', category: 'Keratolytic / Precursor', mw: 138.12 }
];

app.get('/api/examples', (_req, res) => {
  res.json({ success: true, examples: PRESET_EXAMPLES });
});

app.get('/api/validation', async (_req, res) => {
  try {
    const report = await runValidationSuite();
    res.json({ success: true, report });
  } catch (error: any) {
    console.error('Validation suite error:', error);
    res.status(500).json({
      success: false,
      error: error.message || 'Validation suite execution failed.'
    });
  }
});

// Endpoint: Analyze molecules (single or batch) using official RDKit WebAssembly
app.post('/api/analyze', async (req, res) => {
  try {
    const { text, smiles, name } = req.body;
    if (!text && !smiles) {
      return res.status(400).json({ success: false, error: 'Please provide either SMILES or text input.' });
    }

    let itemsToAnalyze: Array<{ smiles: string; name: string }> = [];

    if (text) {
      itemsToAnalyze = parseInputLines(text);
    } else if (smiles) {
      itemsToAnalyze = [{ smiles, name: name || '' }];
    }

    if (itemsToAnalyze.length === 0) {
      return res.status(400).json({ success: false, error: 'No valid molecular structures detected in input.' });
    }

    const output: any[] = [];
    const errors: string[] = [];

    for (let i = 0; i < itemsToAnalyze.length; i++) {
      const item = itemsToAnalyze[i];
      try {
        const result = await analyzeMoleculeWASM(item.smiles, item.name);
        output.push(result);
      } catch (err: any) {
        errors.push(`Line ${i + 1} ('${item.smiles}'): ${err.message || 'Failed to parse molecule.'}`);
      }
    }

    res.json({
      success: output.length > 0,
      data: output,
      errors
    });
  } catch (error: any) {
    console.error('Molecular analysis calculation error:', error);
    res.status(500).json({
      success: false,
      error: error.message || 'Molecular analysis calculation failed.'
    });
  }
});

// QSAR Modeling Engine API Endpoints
app.get('/api/qsar/models', async (_req, res) => {
  try {
    const models = await loadAllQsarCatalog();
    res.json({
      success: true,
      models,
      engine_statuses: getQsarEngineStatuses(true),
    });
  } catch (error: any) {
    console.error('QSAR model catalog error:', error);
    res.status(500).json({
      success: false,
      error: error.message || 'Failed to load QSAR models.',
    });
  }
});

app.get('/api/qsar/validation', async (_req, res) => {
  try {
    const report = await runQsarValidationSuite(true);
    res.json({ success: true, report });
  } catch (error: any) {
    console.error('QSAR validation error:', error);
    res.status(500).json({
      success: false,
      error: error.message || 'QSAR validation failed.',
    });
  }
});

app.get('/api/qsar/db/targets', async (req, res) => {
  try {
    const source = String(req.query.source || 'chembl').toLowerCase() as CompoundDatabaseSource;
    const q = String(req.query.q || '').trim();
    if (!['chembl', 'pubchem', 'ochem'].includes(source)) {
      return res.status(400).json({ success: false, error: 'Unsupported database source. Use chembl, pubchem, or ochem.' });
    }
    const result = await searchDatabaseTargets(source, q);
    res.json(result);
  } catch (error: any) {
    console.error('QSAR database target search error:', error);
    res.status(500).json({
      success: false,
      error: error.message || 'Database target search failed.',
    });
  }
});

app.post('/api/qsar/db/compounds', async (req, res) => {
  try {
    const { source, targetId, maxCompounds } = req.body || {};
    if (!source || !targetId) {
      return res.status(400).json({ success: false, error: 'Both database source and targetId are required.' });
    }
    const compounds = await retrieveCompoundsFromDatabase({
      source: String(source).toLowerCase() as CompoundDatabaseSource,
      targetId: String(targetId),
      maxCompounds: Number(maxCompounds) || 250,
    });
    res.json({
      success: true,
      source,
      targetId,
      count: compounds.length,
      compounds,
    });
  } catch (error: any) {
    console.error('QSAR database compound retrieval error:', error);
    res.status(400).json({
      success: false,
      error: error.message || 'Compound retrieval failed.',
    });
  }
});

app.post('/api/qsar/depict', async (req, res) => {
  try {
    const { smiles } = req.body || {};
    if (!smiles) {
      return res.status(400).json({ success: false, error: 'SMILES string required.' });
    }
    const depicted = await depictSmilesForQsar(String(smiles));
    res.json({ success: true, ...depicted });
  } catch (error: any) {
    res.status(400).json({ success: false, error: error.message || 'Depiction failed.' });
  }
});

app.post('/api/qsar/screen', (req, res) => {
  try {
    const {
      text,
      csvText,
      smiles,
      name,
      selectedModelIds,
      includeChemblLookup,
      dbSource,
      dbTargetId,
      dbTargetLabel,
      dbMaxCompounds,
      maxOchemCompounds,
    } = req.body || {};

    if (!text && !csvText && !smiles && !(dbSource && dbTargetId)) {
      return res.status(400).json({
        success: false,
        error: 'Provide SMILES text, CSV dataset text, single SMILES, or a database target.',
      });
    }

    const job = startScreeningJob({
      text,
      csvText,
      smiles,
      name,
      selectedModelIds: Array.isArray(selectedModelIds) ? selectedModelIds : undefined,
      includeChemblLookup: includeChemblLookup !== false,
      dbSource: dbSource ? (String(dbSource).toLowerCase() as CompoundDatabaseSource) : undefined,
      dbTargetId: dbTargetId ? String(dbTargetId) : undefined,
      dbTargetLabel: dbTargetLabel ? String(dbTargetLabel) : undefined,
      dbMaxCompounds: dbMaxCompounds ? Number(dbMaxCompounds) : undefined,
      maxOchemCompounds: maxOchemCompounds ? Number(maxOchemCompounds) : undefined,
    });

    res.json({ success: true, job });
  } catch (error: any) {
    res.status(400).json({
      success: false,
      error: error.message || 'Failed to queue QSAR screening job.',
    });
  }
});

app.get('/api/qsar/jobs/:jobId', (req, res) => {
  const status = getScreeningJobStatus(req.params.jobId);
  if (!status) {
    return res.status(404).json({ success: false, error: 'Screening job not found or expired.' });
  }
  res.json({ success: true, job: status });
});

app.delete('/api/qsar/jobs/:jobId', (req, res) => {
  const cancelled = cancelScreeningJob(req.params.jobId);
  res.json({ success: cancelled });
});

app.post('/api/qsar/analyze', async (req, res) => {
  try {
    const { text, csvText, smiles, name, selectedModelIds, includeChemblLookup } = req.body || {};
    if (!text && !csvText && !smiles) {
      return res.status(400).json({
        success: false,
        error: 'Provide SMILES text, CSV dataset text, or a single SMILES structure.',
      });
    }

    const result = await runQsarBatchAnalysis({
      text,
      csvText,
      smiles,
      name,
      selectedModelIds: Array.isArray(selectedModelIds) ? selectedModelIds : undefined,
      includeChemblLookup: includeChemblLookup !== false,
      maxBatchLimit: 500,
    });

    res.json(result);
  } catch (error: any) {
    console.error('QSAR prediction error:', error);
    res.status(400).json({
      success: false,
      error: error.message || 'QSAR prediction failed.',
    });
  }
});

// Setup Vite middleware in dev or static files in production
async function startServer() {
  const isDev = process.env.NODE_ENV !== 'production';

  if (isDev) {
    const { createServer } = await import('vite');
    const vite = await createServer({
      server: {
        middlewareMode: true,
        // Disable HMR WebSocket in AI Studio to prevent connection errors
        hmr: false,
        watch: null,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(path.join(__dirname, 'dist')));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(__dirname, 'dist', 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`MOLECULARIS scientific server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
