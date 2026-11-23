export type QsarEndpointCategory =
  | 'Enzyme Inhibition'
  | 'Receptor Binding'
  | 'Nuclear Receptor Agonism'
  | 'Anticancer Activity'
  | 'Antibacterial Activity'
  | 'Kinase Binding'
  | 'ADMET & Toxicology'
  | 'CYP450 Metabolism'
  | 'Receptor & Endocrine'
  | 'Physicochemical';

export type QsarDomainStatus =
  | 'In Domain'
  | 'Borderline'
  | 'Out of Domain'
  | 'Not Computed by OCHEM Model';

export type QsarEngineSource =
  | 'MOLECULARIS Curated Ensemble'
  | 'OCHEM Live Model Service';

export interface QsarRegressionMetrics {
  r2: number;
  rmse: number;
  mae: number;
  pearson_r: number;
  n_samples: number;
}

export interface QsarClassificationMetrics {
  roc_auc: number;
  pr_auc: number;
  precision: number;
  recall: number;
  f1: number;
  accuracy: number;
  n_samples: number;
  n_positive: number;
  n_negative: number;
}

export interface QsarDatasetCurationSummary {
  source_name: string;
  source_url: string;
  raw_records: number;
  valid_standardized: number;
  duplicates_removed: number;
  conflicting_outliers_removed: number;
  curated_compounds: number;
  unique_murcko_scaffolds: number;
  train_compounds: number;
  external_test_compounds: number;
  split_method: 'Bemis-Murcko Scaffold Split (80/20)' | 'External OCHEM Model Hosted on ochem.eu';
  cv_method: string;
  curation_steps: string[];
}

export interface QsarModelMetadata {
  id: string;
  name: string;
  target_name: string;
  target_id: string;
  category: QsarEndpointCategory;
  engine_source?: QsarEngineSource;
  ochem_model_id?: number;
  ochem_url?: string;
  is_featured_ochem?: boolean;
  regression_endpoint: string; // e.g., 'pIC50', 'pKi', 'pEC50', 'pKd', 'pMIC', or OCHEM property unit
  regression_units: string;    // e.g., 'pIC50 (-log10 IC50 M)'
  derived_endpoint: string;    // e.g., 'IC50', 'Ki', 'EC50', 'Kd', 'MIC'
  derived_units: string;       // e.g., 'nM' or 'ug/mL'
  classification_endpoint: string;
  activity_threshold_label: string;
  activity_threshold_value: number;
  algorithm: string;
  features_summary: string;
  dataset_curation: QsarDatasetCurationSummary;
  cv_regression: QsarRegressionMetrics;
  test_regression: QsarRegressionMetrics;
  cv_classification: QsarClassificationMetrics;
  test_classification: QsarClassificationMetrics;
  critical_leverage: number; // h* = 3*(p+1)/n
  descriptor_bounds: {
    mw_min: number;
    mw_max: number;
    logp_min: number;
    logp_max: number;
    tpsa_min: number;
    tpsa_max: number;
    hbd_max: number;
    hba_max: number;
  };
  limitations: string;
  validation_warning?: string;
  trained_at: string;
}

export interface QsarEndpointPrediction {
  model_id: string;
  model_name: string;
  target_name: string;
  target_id: string;
  category: QsarEndpointCategory;
  engine_source: QsarEngineSource;
  // Regression output
  regression_endpoint: string;
  predicted_p_value: number;
  regression_units: string;
  derived_endpoint: string;
  predicted_concentration: number;
  derived_units: string;
  uncertainty_sd: number;
  prediction_interval_95: [number, number];
  // Classification output
  classification_endpoint: string;
  predicted_class: 'Active' | 'Inactive' | 'Unreliable (Out of Domain)' | 'Pending / Unavailable' | string;
  probability_active: number;
  confidence_level: 'High' | 'Moderate' | 'Low' | 'Unreliable' | 'OCHEM Reported' | 'Unavailable';
  activity_threshold_label: string;
  // Model metadata & validation
  algorithm_used: string;
  cv_regression: QsarRegressionMetrics;
  test_regression: QsarRegressionMetrics;
  cv_classification: QsarClassificationMetrics;
  test_classification: QsarClassificationMetrics;
  // Applicability domain
  applicability_domain: QsarDomainStatus;
  max_tanimoto_ecfp4: number;
  mean_top5_tanimoto: number;
  leverage: number;
  critical_leverage: number;
  domain_warnings: string[];
  validation_warning?: string;
  nearest_training_analog?: {
    smiles: string;
    experimental_p_value: number;
    tanimoto: number;
  };
  // OCHEM native execution metadata (populated strictly from OCHEM live REST JSON)
  ochem_model_id?: number;
  ochem_model_url?: string;
  ochem_raw_value?: string;
  ochem_dm?: number;
  ochem_accuracy?: number;
  ochem_inside_ad?: boolean;
  ochem_status?: 'success' | 'pending' | 'failed' | 'timeout' | 'skipped';
  scientific_interpretation: string;
}

export interface QsarMoleculeDescriptors {
  formula: string;
  molecular_weight: number;
  exact_mass: number;
  crippen_logp: number;
  tpsa: number;
  hbd: number;
  hba: number;
  rotatable_bonds: number;
  heavy_atoms: number;
  aromatic_rings: number;
  fraction_csp3: number;
  molar_refractivity: number;
  labute_asa: number;
  murcko_scaffold: string;
}

export interface QsarEngineCapabilityStatus {
  engine: string;
  role: string;
  status: 'Active' | 'External Runtime Required' | 'Authenticated Session Required' | 'Partial / Rate-Limited';
  details: string;
}

export interface Qsar3DConformer {
  status: 'generated' | 'unavailable';
  molblock_3d?: string;
  method: string;
  atom_count?: number;
  heavy_atom_count?: number;
  explicit_h_count?: number;
  initial_energy_kcal_mol?: number;
  energy_kcal_mol?: number;
  minimized?: boolean;
  stereochemistry_preserved?: boolean;
  provenance_note: string;
  failure_reason?: string;
}

export interface QsarMoleculeResult {
  row_index: number;
  compound_name: string;
  input_smiles: string;
  valid_structure: boolean;
  validation_error?: string;
  canonical_smiles?: string;
  inchi?: string;
  molblock?: string;
  structure_svg?: string;
  conformer_3d?: Qsar3DConformer;
  salt_stripped: boolean;
  original_fragment_count: number;
  net_charge: number;
  has_inorganic_atoms: boolean;
  inorganic_elements: string[];
  has_radicals: boolean;
  descriptors?: QsarMoleculeDescriptors;
  overall_domain_status: QsarDomainStatus | 'Invalid Structure';
  overall_warnings: string[];
  predictions: QsarEndpointPrediction[];
  experimental_chembl_reference?: {
    note: string;
    molecule_chembl_id?: string;
    source_url?: string;
  };
}

export interface QsarBatchSummary {
  total_submitted: number;
  valid_structures: number;
  invalid_structures: number;
  in_domain_compounds: number;
  borderline_compounds: number;
  out_of_domain_compounds: number;
  active_predictions_count: number;
  models_executed: number;
  local_models_executed: number;
  ochem_models_executed: number;
  ochem_predictions_completed: number;
  source_database?: string;
  source_target_label?: string;
  duration_ms?: number;
}

export interface QsarAnalysisResponse {
  success: boolean;
  timestamp: string;
  rdkit_version: string;
  summary: QsarBatchSummary;
  engine_statuses: QsarEngineCapabilityStatus[];
  models_catalog: QsarModelMetadata[];
  results: QsarMoleculeResult[];
  errors: string[];
  depictions_deferred?: boolean;
}

export type CompoundDatabaseSource = 'chembl' | 'pubchem' | 'ochem';

export interface QsarDatabaseTargetHit {
  source: CompoundDatabaseSource;
  target_id: string;
  name: string;
  organism?: string;
  target_type?: string;
  record_count_hint?: number;
  source_url: string;
}

export interface QsarDatabaseSearchResponse {
  success: boolean;
  source: CompoundDatabaseSource;
  query: string;
  accessible: boolean;
  access_note: string;
  targets: QsarDatabaseTargetHit[];
}

export interface QsarRetrievedCompound {
  smiles: string;
  name: string;
  source_id: string;
  source_db: CompoundDatabaseSource;
}

export interface QsarScreeningJobStatus {
  job_id: string;
  status: 'queued' | 'retrieving_db' | 'standardizing_local' | 'polling_ochem' | 'completed' | 'failed' | 'cancelled';
  stage_label: string;
  processed: number;
  total: number;
  percent: number;
  ochem_detail?: string;
  started_at: string;
  updated_at: string;
  error?: string;
  result?: QsarAnalysisResponse;
}
