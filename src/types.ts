export type ValidationStatus = 'Computationally Predicted';

export interface ScientificProvenance {
  parameter: string;
  value: string;
  unit: string;
  model: string;
  reference: string;
  confidence: 'Deterministic (Exact Graph/RDKit)' | 'Empirical QSAR' | 'Rule-based / Pharmacophore' | 'Heuristic Complexity' | 'Unavailable';
  limitations: string;
  validation_type: ValidationStatus;
}

export interface ScientificNote {
  level: 'info' | 'caution' | 'limitation';
  title: string;
  detail: string;
}

export interface ApplicabilityDomainInfo {
  status: 'In Domain' | 'Borderline' | 'Out of Domain';
  reasons: string[];
  salt_stripped: boolean;
  original_fragment_count: number;
  original_smiles: string;
  net_charge: number;
  has_inorganic_atoms: boolean;
  inorganic_elements: string[];
  has_radicals: boolean;
  stereocenters_total: number;
  stereocenters_unspecified: number;
}

export interface PhysicochemicalProperties {
  formula: string;
  molecular_weight: number;
  exact_mass: number;
  heavy_atoms: number;
  total_atoms: number;
  aromatic_heavy_atoms: number;
  fraction_csp3: number;
  rotatable_bonds: number;
  h_bond_acceptors: number; // Lipinski N+O count
  h_bond_acceptors_rdkit: number; // RDKit topological HBA
  h_bond_donors: number;
  molar_refractivity: number;
  tpsa: number;
  num_rings: number;
  num_aromatic_rings: number;
}

export interface LipophilicityModelDetail {
  key: 'wlogp' | 'mlogp' | 'mannhold' | 'ilogp' | 'xlogp3' | 'silicos_it';
  label: string;
  value: number | null;
  status: 'computed' | 'unavailable';
  model: string;
  reference: string;
  limitations: string;
}

export interface LipophilicityResults {
  wlogp: number;
  mlogp: number;
  mannhold_logp: number;
  ilogp: number | null;
  xlogp3: number | null;
  silicos_it: number | null;
  consensus_logp: number;
  consensus_sd: number;
  computed_count: number;
  models: LipophilicityModelDetail[];
}

export interface SolubilityModel {
  logs: number | null;
  solubility: string;
  class_name: string;
  status: 'computed' | 'unavailable';
  model: string;
  reference: string;
  limitations: string;
}

export interface WaterSolubilityResults {
  esol: SolubilityModel;
  ali: SolubilityModel;
  silicos_it: SolubilityModel;
}

export interface CypPredictionDetail {
  isoform: string;
  prediction: 'High Risk (Likely)' | 'Moderate Risk (Borderline)' | 'Low Risk (Unlikely)' | 'Indeterminate';
  rationale: string;
  confidence: string;
}

export interface PharmacokineticsResults {
  gi_absorption: string;
  gi_rationale: string;
  bbb_permeant: string;
  bbb_rationale: string;
  pgp_substrate: string;
  pgp_rationale: string;
  cyp1a2_inhibitor: string;
  cyp2c19_inhibitor: string;
  cyp2c9_inhibitor: string;
  cyp2d6_inhibitor: string;
  cyp3a4_inhibitor: string;
  cyp_details: CypPredictionDetail[];
  skin_permeation_log_kp: string;
  skin_permeation_value: number;
  skin_permeation_in_domain: boolean;
}

export interface DruglikenessResults {
  lipinski: string;
  ghose: string;
  veber: string;
  egan: string;
  muegge: string;
  bioavailability_score: string;
  bioavailability_rationale: string;
}

export interface MedicinalChemistryResults {
  pains: string;
  pains_details: string[];
  brenk: string;
  brenk_details: string[];
  leadlikeness: string;
  synthetic_accessibility: string;
  sa_rationale: string;
}

export interface RadarAxis {
  name: string;
  value: number;
  min: number;
  max: number;
  unit: string;
  descriptor_used: string;
}

export interface BoiledEggData {
  tpsa: number;
  wlogp: number;
  is_hia: boolean;
  is_bbb: boolean;
  pgp_substrate: string;
  marker_color: string;
}

export interface MoleculeAnalysis {
  compound_name: string;
  input_smiles: string;
  canonical_smiles: string;
  inchi?: string;
  molblock?: string;
  structure_svg: string;
  applicability_domain: ApplicabilityDomainInfo;
  scientific_notes: ScientificNote[];
  physicochemical: PhysicochemicalProperties;
  lipophilicity: LipophilicityResults;
  water_solubility: WaterSolubilityResults;
  pharmacokinetics: PharmacokineticsResults;
  druglikeness: DruglikenessResults;
  medicinal_chemistry: MedicinalChemistryResults;
  radar: Record<string, RadarAxis>;
  boiled_egg: BoiledEggData;
  provenance: ScientificProvenance[];
}

export interface AnalysisResponse {
  success: boolean;
  data: MoleculeAnalysis[];
  errors?: string[];
  error?: string;
}

export interface CompoundPreset {
  name: string;
  smiles: string;
  category: string;
  mw: number;
}

export interface ValidationCaseResult {
  id: string;
  compound_name: string;
  smiles: string;
  category: string;
  passed: boolean;
  checks: Array<{
    name: string;
    expected: string;
    actual: string;
    passed: boolean;
  }>;
  discrepancies: string[];
  notes?: string;
}

export interface ValidationReport {
  timestamp: string;
  rdkit_version: string;
  total_compounds: number;
  total_checks: number;
  passed_checks: number;
  failed_checks: number;
  pass_rate_percent: number;
  coverage: string[];
  model_limitations: string[];
  results: ValidationCaseResult[];
}
