import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { analyzeMoleculeWASM, parseInputLines } from './server/rdkit_engine.ts';
import { runValidationSuite } from './server/validation_suite.ts';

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
