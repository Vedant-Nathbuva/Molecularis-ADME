/**
 * MOLECULARIS QSAR Validation & Benchmarking Suite
 * Verifies:
 *  - Local curated model registry integrity & honest validation metrics
 *  - Positive-control drugs, salt stripping, Cisplatin OOD guard, CSV parser & invalid SMILES isolation
 *  - Live OCHEM ModelService connectivity & real external prediction/AD retrieval (model #1 AMES)
 *  - Honest external framework disclosures (Chemprop, OCHEM Browser vs OCHEM ModelService)
 */

import { getQsarEngineStatuses, loadQsarModels, runQsarBatchAnalysis } from './qsar_engine.ts';

export interface QsarValidationCheck {
  name: string;
  expected: string;
  actual: string;
  passed: boolean;
}

export interface QsarValidationReport {
  timestamp: string;
  total_checks: number;
  passed_checks: number;
  failed_checks: number;
  pass_rate_percent: number;
  checks: QsarValidationCheck[];
  models_summary: Array<{
    id: string;
    name: string;
    curated_n: number;
    cv_r2: number;
    cv_rmse: number;
    cv_roc_auc: number;
    ext_r2: number;
    ext_rmse: number;
    ext_roc_auc: number;
    validation_warning?: string;
  }>;
}

export async function runQsarValidationSuite(includeLiveOchem = true): Promise<QsarValidationReport> {
  const models = loadQsarModels();
  const statuses = getQsarEngineStatuses(true);
  const checks: QsarValidationCheck[] = [];

  // 1. Catalog & Model Integrity Checks
  checks.push({
    name: 'Trained Curated Model Count',
    expected: '>= 8 curated multi-endpoint models',
    actual: `${models.length} models loaded`,
    passed: models.length >= 8,
  });

  for (const m of models) {
    const meta = m.metadata;
    checks.push({
      name: `${meta.id} — Scaffold Split & CV Integrity`,
      expected: 'Train+Test > 100, CV AUC > 0.65 & ExtTest Pearson r > 0.35',
      actual: `n=${meta.dataset_curation.curated_compounds}, CV r=${meta.cv_regression.pearson_r}, CV AUC=${meta.cv_classification.roc_auc}, Ext r=${meta.test_regression.pearson_r}, Ext AUC=${meta.test_classification.roc_auc}`,
      passed:
        meta.dataset_curation.curated_compounds >= 100 &&
        meta.cv_classification.roc_auc >= 0.65 &&
        meta.test_regression.pearson_r >= 0.35,
    });
  }

  // 2. Scientific Reference & Edge-Case Inference Suite (Curated Local Models)
  const localIds = models.map((m) => m.metadata.id);
  const refRun = await runQsarBatchAnalysis({
    includeChemblLookup: false,
    selectedModelIds: localIds,
    text: [
      'COc1cc2ncnc(Nc3ccc(F)c(Cl)c3)c2cc1OCCCN1CCOCC1 Gefitinib',
      'CC(C)N1CCC(CC1)c1nc(-c2ccc(F)cc2)c(-c2ccncc2)[nH]1.[H]Cl KinaseSaltControl',
      'O=[Pt](=O)(N)N Cisplatin_OOD',
      'INVALID_SMILES_@@@ BadEntry',
    ].join('\n'),
  });

  const gefitinib = refRun.results[0];
  const gefEgfr = gefitinib.predictions.find((p) => p.model_id === 'egfr_pic50');
  checks.push({
    name: 'Positive Control: Gefitinib EGFR Inhibition (CHEMBL203)',
    expected: 'Valid structure, Active / High potency (pIC50 >= 6.0)',
    actual: gefEgfr
      ? `pIC50=${gefEgfr.predicted_p_value}, class=${gefEgfr.predicted_class}, AD=${gefEgfr.applicability_domain}`
      : 'Missing EGFR prediction',
    passed: Boolean(gefitinib.valid_structure && gefEgfr && gefEgfr.predicted_p_value >= 6.0),
  });

  const saltRes = refRun.results[1];
  checks.push({
    name: 'Salt-Stripping Standardization',
    expected: 'salt_stripped=true & HCl counterion removed',
    actual: `salt_stripped=${saltRes.salt_stripped}, frags=${saltRes.original_fragment_count}, smiles=${saltRes.canonical_smiles}`,
    passed: Boolean(saltRes.valid_structure && saltRes.salt_stripped && !saltRes.canonical_smiles?.includes('.')),
  });

  const cisplatin = refRun.results[2];
  const cisPredsOod = cisplatin.predictions.every(
    (p) => p.applicability_domain === 'Out of Domain' && p.predicted_class === 'Unreliable (Out of Domain)'
  );
  checks.push({
    name: 'Inorganic / Organometallic Out-of-Domain Guard (Cisplatin)',
    expected: 'has_inorganic_atoms=true & all endpoints Out of Domain',
    actual: `inorganic=${cisplatin.inorganic_elements.join(',')}, status=${cisplatin.overall_domain_status}`,
    passed: Boolean(cisplatin.valid_structure && cisplatin.has_inorganic_atoms && cisPredsOod),
  });

  checks.push({
    name: '3D Conformer & MMFF94 Optimization (Gefitinib)',
    expected: 'status=generated, minimized=true, stereochemistry_preserved=true',
    actual: gefitinib.conformer_3d
      ? `status=${gefitinib.conformer_3d.status}, minimized=${gefitinib.conformer_3d.minimized}, E=${gefitinib.conformer_3d.energy_kcal_mol} kcal/mol`
      : 'Missing 3D conformer',
    passed: Boolean(
      gefitinib.conformer_3d?.status === 'generated' &&
        gefitinib.conformer_3d.minimized &&
        gefitinib.conformer_3d.stereochemistry_preserved &&
        gefitinib.conformer_3d.molblock_3d
    ),
  });

  checks.push({
    name: '3D Conformer Inorganic Safeguard (Cisplatin)',
    expected: 'status=unavailable with scientific failure reason (no substitution)',
    actual: `status=${cisplatin.conformer_3d?.status}, reason=${cisplatin.conformer_3d?.failure_reason?.slice(0, 60)}`,
    passed: Boolean(cisplatin.conformer_3d?.status === 'unavailable' && cisplatin.conformer_3d?.failure_reason),
  });

  const invalidRes = refRun.results[3];
  checks.push({
    name: 'Invalid SMILES Graceful Isolation',
    expected: 'valid_structure=false without aborting batch',
    actual: `valid=${invalidRes.valid_structure}, error=${invalidRes.validation_error}`,
    passed: !invalidRes.valid_structure && Boolean(invalidRes.validation_error),
  });

  // 3. CSV Batch Upload Parser Verification
  const csvRun = await runQsarBatchAnalysis({
    includeChemblLookup: false,
    selectedModelIds: localIds,
    csvText: [
      'Compound_ID,SMILES,Notes',
      'Celecoxib,"Cc1ccc(-c2cc(C(F)(F)F)nn2-c2ccc(S(N)(=O)=O)cc2)cc1",COX2_control',
      'Ciprofloxacin,"O=C(O)c1cn(C2CC2)c2cc(N3CCNCC3)c(F)cc2c1=O",Antibacterial_control',
    ].join('\n'),
  });

  const celecoxibCox2 = csvRun.results[0]?.predictions.find((p) => p.model_id === 'cox2_pic50');
  const ciproSaureus = csvRun.results[1]?.predictions.find((p) => p.model_id === 'saureus_pmic');
  checks.push({
    name: 'CSV Upload Parser + COX-2 Control (Celecoxib)',
    expected: 'CSV parsed cleanly, Celecoxib pIC50 >= 5.5',
    actual: celecoxibCox2
      ? `name=${csvRun.results[0].compound_name}, pIC50=${celecoxibCox2.predicted_p_value}`
      : 'Missing prediction',
    passed: Boolean(csvRun.results[0]?.compound_name === 'Celecoxib' && celecoxibCox2 && celecoxibCox2.predicted_p_value >= 5.5),
  });

  checks.push({
    name: 'Antibacterial Control: Ciprofloxacin vs S. aureus',
    expected: 'Valid MIC prediction in ug/mL',
    actual: ciproSaureus
      ? `pMIC=${ciproSaureus.predicted_p_value} (${ciproSaureus.predicted_concentration} ug/mL)`
      : 'Missing prediction',
    passed: Boolean(ciproSaureus && Number.isFinite(ciproSaureus.predicted_concentration) && ciproSaureus.predicted_concentration > 0),
  });

  // 4. Live OCHEM Batch Execution Verification (Aspirin + 1-Nitropyrene on AMES Model #1)
  if (includeLiveOchem) {
    const ochemRun = await runQsarBatchAnalysis({
      includeChemblLookup: false,
      selectedModelIds: ['ochem_1'],
      text: [
        'CC(=O)Oc1ccccc1C(=O)O Aspirin',
        'O=[N+]([O-])c1ccc2ccc3cccc4ccc1c2c34 1-Nitropyrene',
      ].join('\n'),
    });
    const aspPred = ochemRun.results[0]?.predictions[0];
    const pyrenePred = ochemRun.results[1]?.predictions[0];
    const ochemOk = Boolean(
      aspPred?.ochem_status === 'success' &&
        pyrenePred?.ochem_status === 'success' &&
        aspPred?.ochem_raw_value?.toLowerCase() === 'inactive' &&
        pyrenePred?.ochem_raw_value?.toLowerCase() === 'active'
    );
    checks.push({
      name: 'Live OCHEM Batch Prediction (AMES Model #1: Aspirin vs 1-Nitropyrene)',
      expected: 'Aspirin=inactive & 1-Nitropyrene=active with native OCHEM insideAD',
      actual: `Aspirin=${aspPred?.ochem_raw_value} (AD=${aspPred?.ochem_inside_ad}), 1-Nitropyrene=${pyrenePred?.ochem_raw_value} (AD=${pyrenePred?.ochem_inside_ad})`,
      passed: ochemOk,
    });
  }

  // 5. Transparent Engine Disclosure Check
  const hasOchemActive = statuses.some(
    (s) => s.engine.includes('OCHEM Live REST') && s.status === 'Active'
  );
  const hasHonestChemprop = statuses.some(
    (s) => s.engine.includes('Chemprop') && s.status === 'External Runtime Required'
  );
  checks.push({
    name: 'Transparent External Engine Statuses (OCHEM Live Active & Chemprop)',
    expected: 'OCHEM ModelService=Active, Chemprop=External Runtime Required',
    actual: statuses.map((s) => `${s.engine}: ${s.status}`).join(' | '),
    passed: hasOchemActive && hasHonestChemprop,
  });

  const passedCount = checks.filter((c) => c.passed).length;
  return {
    timestamp: new Date().toISOString(),
    total_checks: checks.length,
    passed_checks: passedCount,
    failed_checks: checks.length - passedCount,
    pass_rate_percent: Number(((passedCount / Math.max(1, checks.length)) * 100).toFixed(1)),
    checks,
    models_summary: models.map((m) => ({
      id: m.metadata.id,
      name: m.metadata.name,
      curated_n: m.metadata.dataset_curation.curated_compounds,
      cv_r2: m.metadata.cv_regression.r2,
      cv_rmse: m.metadata.cv_regression.rmse,
      cv_roc_auc: m.metadata.cv_classification.roc_auc,
      ext_r2: m.metadata.test_regression.r2,
      ext_rmse: m.metadata.test_regression.rmse,
      ext_roc_auc: m.metadata.test_classification.roc_auc,
      validation_warning: m.metadata.validation_warning,
    })),
  };
}

if (process.argv[1] && process.argv[1].endsWith('qsar_validation.ts')) {
  runQsarValidationSuite(true)
    .then((rep) => {
      console.log('\n=== MOLECULARIS QSAR VALIDATION REPORT ===');
      console.log(`Passed: ${rep.passed_checks}/${rep.total_checks} (${rep.pass_rate_percent}%)`);
      for (const c of rep.checks) {
        console.log(`[${c.passed ? 'PASS' : 'FAIL'}] ${c.name}: ${c.actual}`);
      }
      if (rep.failed_checks > 0) process.exit(1);
    })
    .catch((err) => {
      console.error('QSAR Validation crashed:', err);
      process.exit(1);
    });
}
