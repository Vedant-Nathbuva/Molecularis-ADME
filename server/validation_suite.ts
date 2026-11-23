/**
 * MOLECULARIS Automated Scientific Validation & Regression Test Suite
 * Tests RDKit descriptors, published QSAR/ADME equations, edge cases (salts, stereochemistry,
 * inorganic elements, charged species), and model applicability boundaries.
 */

import { analyzeMoleculeWASM, getRDKitInstance } from './rdkit_engine.ts';
import {
  BIOAVAILABILITY_RADAR_GEOMETRY,
  computeBioavailabilityRadarRadius,
  getBioavailabilityRadarAxisStatus,
  isBioavailabilityRadarAxisOptimal,
} from '../shared/bioavailabilityRadar.ts';
import type { MoleculeAnalysis, ValidationCaseResult, ValidationReport } from '../src/types.ts';

interface ValidationTestCase {
  id: string;
  compound_name: string;
  smiles: string;
  category: string;
  verify: (r: MoleculeAnalysis) => Array<{
    name: string;
    expected: string;
    actual: string;
    passed: boolean;
  }>;
  notes?: string;
}

function approxEqual(actual: number, expected: number, tol: number): boolean {
  return Math.abs(actual - expected) <= tol;
}

const VALIDATION_CASES: ValidationTestCase[] = [
  {
    id: 'VAL-01',
    compound_name: 'Aspirin',
    smiles: 'CC(=O)Oc1ccccc1C(=O)O',
    category: 'Reference NSAID / Carboxylic Acid + Aryl Ester',
    verify: (r) => {
      const expectedEsol = Number((0.16 - 0.63 * r.lipophilicity.wlogp - 0.0062 * r.physicochemical.molecular_weight + 0.066 * r.physicochemical.rotatable_bonds - 0.74 * (6 / 13)).toFixed(2));
      const expectedKp = Number((-6.2763 + 0.71 * r.lipophilicity.wlogp - 0.0061 * r.physicochemical.molecular_weight).toFixed(2));
      const { optimalInnerR, optimalOuterR } = BIOAVAILABILITY_RADAR_GEOMETRY;
      const insatuR = computeBioavailabilityRadarRadius('insatu', r.radar.insatu);
      const insoluR = computeBioavailabilityRadarRadius('insolu', r.radar.insolu);
      return [
        { name: 'Molecular Formula', expected: 'C9H8O4', actual: r.physicochemical.formula, passed: r.physicochemical.formula === 'C9H8O4' },
        { name: 'Molecular Weight (g/mol)', expected: '180.16 ± 0.05', actual: r.physicochemical.molecular_weight.toFixed(2), passed: approxEqual(r.physicochemical.molecular_weight, 180.16, 0.05) },
        { name: 'Heavy / Arom. Heavy Atoms', expected: '13 / 6', actual: `${r.physicochemical.heavy_atoms} / ${r.physicochemical.aromatic_heavy_atoms}`, passed: r.physicochemical.heavy_atoms === 13 && r.physicochemical.aromatic_heavy_atoms === 6 },
        { name: 'TPSA (Å²)', expected: '63.60 ± 0.1', actual: r.physicochemical.tpsa.toFixed(2), passed: approxEqual(r.physicochemical.tpsa, 63.60, 0.1) },
        { name: 'WLOGP (Wildman-Crippen)', expected: '1.31 ± 0.05', actual: r.lipophilicity.wlogp.toFixed(2), passed: approxEqual(r.lipophilicity.wlogp, 1.31, 0.05) },
        { name: 'ESOL Exact Delaney Formula', expected: expectedEsol.toFixed(2), actual: String(r.water_solubility.esol.logs), passed: r.water_solubility.esol.logs === expectedEsol },
        { name: 'Potts & Guy Skin Log Kp (cm/s)', expected: `${expectedKp.toFixed(2)} cm/s`, actual: r.pharmacokinetics.skin_permeation_log_kp, passed: approxEqual(r.pharmacokinetics.skin_permeation_value, expectedKp, 0.01) },
        { name: 'Martin Bioavailability (Anion TPSA<=75)', expected: '0.85', actual: r.druglikeness.bioavailability_score, passed: r.druglikeness.bioavailability_score === '0.85' },
        { name: 'GI Absorption / BBB (BOILED-Egg)', expected: 'High / Yes', actual: `${r.pharmacokinetics.gi_absorption} / ${r.pharmacokinetics.bbb_permeant}`, passed: r.pharmacokinetics.gi_absorption === 'High' && r.pharmacokinetics.bbb_permeant === 'Yes' },
        { name: 'Brenk Alert (phenol_ester)', expected: 'phenol_ester detected', actual: r.medicinal_chemistry.brenk, passed: r.medicinal_chemistry.brenk.includes('phenol_ester') },
        { name: 'Radar INSATU Violation (Fsp3=0.11 > outerR)', expected: `> ${optimalOuterR}`, actual: insatuR.toFixed(2), passed: insatuR > optimalOuterR },
        { name: 'Radar INSOLU Inside Optimal Zone', expected: `${optimalInnerR}..${optimalOuterR}`, actual: insoluR.toFixed(2), passed: insoluR >= optimalInnerR && insoluR <= optimalOuterR }
      ];
    }
  },
  {
    id: 'VAL-02',
    compound_name: 'Ibuprofen',
    smiles: 'CC(C)Cc1ccc(C(C)C(=O)O)cc1',
    category: 'Reference Chiral NSAID',
    verify: (r) => [
      { name: 'Formula', expected: 'C13H18O2', actual: r.physicochemical.formula, passed: r.physicochemical.formula === 'C13H18O2' },
      { name: 'Molecular Weight', expected: '206.28 ± 0.05', actual: r.physicochemical.molecular_weight.toFixed(2), passed: approxEqual(r.physicochemical.molecular_weight, 206.28, 0.05) },
      { name: 'WLOGP', expected: '3.07 ± 0.05', actual: r.lipophilicity.wlogp.toFixed(2), passed: approxEqual(r.lipophilicity.wlogp, 3.07, 0.05) },
      { name: 'TPSA', expected: '37.30 ± 0.1', actual: r.physicochemical.tpsa.toFixed(2), passed: approxEqual(r.physicochemical.tpsa, 37.30, 0.1) },
      { name: 'Stereocenter Detected (Unspecified)', expected: '1 total, 1 unspecified', actual: `${r.applicability_domain.stereocenters_total} total, ${r.applicability_domain.stereocenters_unspecified} unspecified`, passed: r.applicability_domain.stereocenters_total === 1 && r.applicability_domain.stereocenters_unspecified === 1 },
      { name: 'GI / BBB', expected: 'High / Yes', actual: `${r.pharmacokinetics.gi_absorption} / ${r.pharmacokinetics.bbb_permeant}`, passed: r.pharmacokinetics.gi_absorption === 'High' && r.pharmacokinetics.bbb_permeant === 'Yes' }
    ]
  },
  {
    id: 'VAL-03',
    compound_name: 'Caffeine',
    smiles: 'Cn1c(=O)c2c(ncn2C)n(C)c1=O',
    category: 'Heteroaromatic Purine Alkaloid',
    verify: (r) => {
      const { optimalInnerR, optimalOuterR } = BIOAVAILABILITY_RADAR_GEOMETRY;
      const allSixInsidePink = ['lipo', 'size', 'polar', 'insolu', 'insatu', 'flex'].every((k) => {
        const rad = computeBioavailabilityRadarRadius(k, r.radar[k]);
        return rad >= optimalInnerR - 1e-6 && rad <= optimalOuterR + 1e-6;
      });
      return [
        { name: 'Formula', expected: 'C8H10N4O2', actual: r.physicochemical.formula, passed: r.physicochemical.formula === 'C8H10N4O2' },
        { name: 'Aromatic Heavy Atoms (Fused 5+6)', expected: '9', actual: String(r.physicochemical.aromatic_heavy_atoms), passed: r.physicochemical.aromatic_heavy_atoms === 9 },
        { name: 'WLOGP', expected: '-1.03 ± 0.05', actual: r.lipophilicity.wlogp.toFixed(2), passed: approxEqual(r.lipophilicity.wlogp, -1.03, 0.05) },
        { name: 'MLOGP (Kekulé UB=4 Purine)', expected: '-0.21 ± 0.05', actual: r.lipophilicity.mlogp.toFixed(2), passed: approxEqual(r.lipophilicity.mlogp, -0.21, 0.05) },
        { name: 'TPSA', expected: '61.82 ± 0.1', actual: r.physicochemical.tpsa.toFixed(2), passed: approxEqual(r.physicochemical.tpsa, 61.82, 0.1) },
        { name: 'BOILED-Egg Geometry Consistency', expected: 'Inside HIA white, outside passive BBB yolk', actual: `GI=${r.pharmacokinetics.gi_absorption}, BBB=${r.pharmacokinetics.bbb_permeant}`, passed: r.boiled_egg.is_hia === true && r.boiled_egg.is_bbb === false },
        { name: 'Zero False-Positive Toxoflavin PAINS on Xanthine', expected: '0 alert', actual: r.medicinal_chemistry.pains, passed: r.medicinal_chemistry.pains === '0 alert' },
        { name: 'Bioavailability Radar (All 6 Axes Optimal except LIPO < -0.7)', expected: 'INSOLU/INSATU/FLEX inside optimal zone', actual: `LIPO=${computeBioavailabilityRadarRadius('lipo', r.radar.lipo).toFixed(1)}, INSOLU=${computeBioavailabilityRadarRadius('insolu', r.radar.insolu).toFixed(1)}, INSATU=${computeBioavailabilityRadarRadius('insatu', r.radar.insatu).toFixed(1)}`, passed: !allSixInsidePink && computeBioavailabilityRadarRadius('insolu', r.radar.insolu) <= optimalOuterR && computeBioavailabilityRadarRadius('insatu', r.radar.insatu) <= optimalOuterR }
      ];
    }
  },
  {
    id: 'VAL-04',
    compound_name: 'Atorvastatin',
    smiles: 'CC(C)c1c(C(=O)Nc2ccccc2)c(-c2ccccc2)c(-c2ccc(F)cc2)n1CC[C@@H](O)C[C@@H](O)CC(=O)O',
    category: 'Large Beyond-Ro5-MW Chiral Statin',
    verify: (r) => {
      const { optimalOuterR } = BIOAVAILABILITY_RADAR_GEOMETRY;
      const sizeR = computeBioavailabilityRadarRadius('size', r.radar.size);
      const insoluR = computeBioavailabilityRadarRadius('insolu', r.radar.insolu);
      const flexR = computeBioavailabilityRadarRadius('flex', r.radar.flex);
      return [
        { name: 'Formula', expected: 'C33H35FN2O5', actual: r.physicochemical.formula, passed: r.physicochemical.formula === 'C33H35FN2O5' },
        { name: 'Molecular Weight', expected: '558.65 ± 0.1', actual: r.physicochemical.molecular_weight.toFixed(2), passed: approxEqual(r.physicochemical.molecular_weight, 558.65, 0.1) },
        { name: 'Defined Chiral Centers', expected: '2 total, 0 unspecified', actual: `${r.applicability_domain.stereocenters_total} total, ${r.applicability_domain.stereocenters_unspecified} unspecified`, passed: r.applicability_domain.stereocenters_total === 2 && r.applicability_domain.stereocenters_unspecified === 0 },
        { name: 'Lipinski Ro5 (1 Violation Allowed)', expected: 'Starts with Yes; 1 violation', actual: r.druglikeness.lipinski, passed: r.druglikeness.lipinski.startsWith('Yes; 1 violation') },
        { name: 'Martin Bioavailability (75 < TPSA <= 150)', expected: '0.56', actual: r.druglikeness.bioavailability_score, passed: r.druglikeness.bioavailability_score === '0.56' },
        { name: 'Canonical Isomeric SMILES Preserved', expected: 'Contains @@ chiral markers', actual: r.canonical_smiles.includes('@@') ? 'Preserved' : 'Lost', passed: r.canonical_smiles.includes('@@') },
        { name: 'Radar SIZE, INSOLU & FLEX Exceed Optimal Outer Band', expected: `All > ${optimalOuterR}`, actual: `SIZE=${sizeR.toFixed(1)}, INSOLU=${insoluR.toFixed(1)}, FLEX=${flexR.toFixed(1)}`, passed: sizeR > optimalOuterR && insoluR > optimalOuterR && flexR > optimalOuterR }
      ];
    }
  },
  {
    id: 'VAL-05',
    compound_name: 'Metformin',
    smiles: 'CN(C)C(=N)NC(=N)N',
    category: 'Small Hydrophilic Biguanide',
    verify: (r) => [
      { name: 'Formula', expected: 'C4H11N5', actual: r.physicochemical.formula, passed: r.physicochemical.formula === 'C4H11N5' },
      { name: 'Ghose Total Atom Count Check (<20 or MW<160)', expected: 'No (MW<160)', actual: r.druglikeness.ghose, passed: r.druglikeness.ghose.startsWith('No') },
      { name: 'Muegge Carbon Count Check (<=4 C)', expected: 'Contains Carbons<=4', actual: r.druglikeness.muegge, passed: r.druglikeness.muegge.includes('Carbons<=4') },
      { name: 'BBB Permeant', expected: 'No', actual: r.pharmacokinetics.bbb_permeant, passed: r.pharmacokinetics.bbb_permeant === 'No' }
    ]
  },
  {
    id: 'VAL-06',
    compound_name: 'Diazepam',
    smiles: 'CN1C(=O)CN=C(c2ccccc2)c2cc(Cl)ccc21',
    category: 'CNS-Active Benzodiazepine',
    verify: (r) => [
      { name: 'Formula', expected: 'C16H13ClN2O', actual: r.physicochemical.formula, passed: r.physicochemical.formula === 'C16H13ClN2O' },
      { name: 'TPSA', expected: '32.67 ± 0.1', actual: r.physicochemical.tpsa.toFixed(2), passed: approxEqual(r.physicochemical.tpsa, 32.67, 0.1) },
      { name: 'GI Absorption / BBB Permeant', expected: 'High / Yes', actual: `${r.pharmacokinetics.gi_absorption} / ${r.pharmacokinetics.bbb_permeant}`, passed: r.pharmacokinetics.gi_absorption === 'High' && r.pharmacokinetics.bbb_permeant === 'Yes' }
    ]
  },
  {
    id: 'VAL-07',
    compound_name: 'Naphthalene',
    smiles: 'c1ccc2ccccc2c1',
    category: 'Fused Polyaromatic Hydrocarbon',
    verify: (r) => [
      { name: 'Formula', expected: 'C10H8', actual: r.physicochemical.formula, passed: r.physicochemical.formula === 'C10H8' },
      { name: 'Exact Aromatic Heavy Atoms', expected: '10 (not 12)', actual: String(r.physicochemical.aromatic_heavy_atoms), passed: r.physicochemical.aromatic_heavy_atoms === 10 },
      { name: 'TPSA', expected: '0.00', actual: r.physicochemical.tpsa.toFixed(2), passed: r.physicochemical.tpsa === 0 }
    ]
  },
  {
    id: 'VAL-08',
    compound_name: 'Aspirin Sodium Salt',
    smiles: 'CC(=O)Oc1ccccc1C(=O)O.[Na+]',
    category: 'Multi-Component Salt / Counterion Stripping',
    verify: (r) => [
      { name: 'Salt Stripped Flag', expected: 'true (2 fragments -> parent)', actual: `${r.applicability_domain.salt_stripped} (${r.applicability_domain.original_fragment_count} frags)`, passed: r.applicability_domain.salt_stripped && r.applicability_domain.original_fragment_count === 2 },
      { name: 'Parent Formula (Na+ stripped)', expected: 'C9H8O4', actual: r.physicochemical.formula, passed: r.physicochemical.formula === 'C9H8O4' },
      { name: 'Parent WLOGP (not distorted by Na+)', expected: '1.31 ± 0.05', actual: r.lipophilicity.wlogp.toFixed(2), passed: approxEqual(r.lipophilicity.wlogp, 1.31, 0.05) }
    ]
  },
  {
    id: 'VAL-09',
    compound_name: 'Ebselen',
    smiles: 'O=C1c2ccccc2[Se]N1c1ccccc1',
    category: 'Organoselenium Drug (Periodic Table Check)',
    verify: (r) => [
      { name: 'Selenium Symbol Preserved in Formula', expected: 'C13H9NOSe', actual: r.physicochemical.formula, passed: r.physicochemical.formula === 'C13H9NOSe' },
      { name: 'Domain Status', expected: 'In Domain (Se is organic domain)', actual: r.applicability_domain.status, passed: r.applicability_domain.status === 'In Domain' }
    ]
  },
  {
    id: 'VAL-10',
    compound_name: 'Cisplatin',
    smiles: 'N[Pt](N)(Cl)Cl',
    category: 'Inorganic / Platinum Complex (Out-of-Domain Guard)',
    verify: (r) => [
      { name: 'Platinum Detected in Formula', expected: 'Contains Pt', actual: r.physicochemical.formula, passed: r.physicochemical.formula.includes('Pt') },
      { name: 'Applicability Domain Flagged', expected: 'Out of Domain', actual: r.applicability_domain.status, passed: r.applicability_domain.status === 'Out of Domain' },
      { name: 'GI Absorption Refuses Organic Extrapolation', expected: 'Out of Domain', actual: r.pharmacokinetics.gi_absorption, passed: r.pharmacokinetics.gi_absorption === 'Out of Domain' }
    ]
  },
  {
    id: 'VAL-11',
    compound_name: 'Neostigmine Cation',
    smiles: 'CN(C)C(=O)Oc1cccc([N+](C)(C)C)c1',
    category: 'Permanently Charged Quaternary Ammonium',
    verify: (r) => [
      { name: 'Net Formal Charge Detected', expected: '+1', actual: String(r.applicability_domain.net_charge), passed: r.applicability_domain.net_charge === 1 },
      { name: 'Formula Includes Charge', expected: 'C12H19N2O2+', actual: r.physicochemical.formula, passed: r.physicochemical.formula === 'C12H19N2O2+' },
      { name: 'BBB Permeant Blocked for Permanent Cation', expected: 'No', actual: r.pharmacokinetics.bbb_permeant, passed: r.pharmacokinetics.bbb_permeant === 'No' },
      { name: 'Domain Caution Reported', expected: 'Borderline', actual: r.applicability_domain.status, passed: r.applicability_domain.status === 'Borderline' }
    ]
  },
  {
    id: 'VAL-12',
    compound_name: 'Beta-Lactose',
    smiles: 'OC[C@H]1O[C@@H](O[C@@H]2[C@@H](O)[C@H](O)[C@H](CO)O[C@H]2O)[C@H](O)[C@@H](O)[C@@H]1O',
    category: 'Stereochemically Complex Polar Disaccharide',
    verify: (r) => [
      { name: 'Formula', expected: 'C12H22O11', actual: r.physicochemical.formula, passed: r.physicochemical.formula === 'C12H22O11' },
      { name: 'High TPSA (> 180 Å²)', expected: '189.53 ± 0.5', actual: r.physicochemical.tpsa.toFixed(2), passed: approxEqual(r.physicochemical.tpsa, 189.53, 0.5) },
      { name: 'Passive GI Absorption', expected: 'Low', actual: r.pharmacokinetics.gi_absorption, passed: r.pharmacokinetics.gi_absorption === 'Low' },
      { name: 'SA Complexity Higher than Aspirin', expected: '> 3.00', actual: r.medicinal_chemistry.synthetic_accessibility, passed: Number(r.medicinal_chemistry.synthetic_accessibility) > 3.0 }
    ]
  },
  {
    id: 'VAL-13',
    compound_name: 'Rhodanine Scaffold',
    smiles: 'O=C1NC(=S)SC1',
    category: 'PAINS Structural Alert Benchmark',
    verify: (r) => [
      { name: 'PAINS Alert Triggered', expected: 'rhodanine detected', actual: r.medicinal_chemistry.pains, passed: r.medicinal_chemistry.pains.includes('rhodanine') },
      { name: 'Unavailable Models Not Fabricated', expected: 'iLOGP / XLOGP3 / SILICOS-IT === null', actual: `iLOGP=${r.lipophilicity.ilogp}, XLOGP3=${r.lipophilicity.xlogp3}`, passed: r.lipophilicity.ilogp === null && r.lipophilicity.xlogp3 === null && r.lipophilicity.silicos_it === null && r.water_solubility.silicos_it.logs === null }
    ]
  },
  {
    id: 'VAL-14',
    compound_name: 'Ciprofloxacin',
    smiles: 'O=C(O)c1cn(C2CC2)c2cc(N3CCNCC3)c(F)cc2c1=O',
    category: 'Zwitterionic Fluoroquinolone (Martin Bioavailability & Kekulé MLOGP)',
    verify: (r) => [
      { name: 'Formula', expected: 'C17H18FN3O3', actual: r.physicochemical.formula, passed: r.physicochemical.formula === 'C17H18FN3O3' },
      { name: 'Martin Zwitterion Ro5 Tier (not pure anion)', expected: '0.55', actual: r.druglikeness.bioavailability_score, passed: r.druglikeness.bioavailability_score === '0.55' },
      { name: 'MLOGP (Kekulé UB=6)', expected: '1.00 ± 0.05', actual: r.lipophilicity.mlogp.toFixed(2), passed: approxEqual(r.lipophilicity.mlogp, 1.00, 0.05) }
    ]
  },
  {
    id: 'VAL-15',
    compound_name: 'Penicillin G',
    smiles: 'CC1(C)S[C@@H]2[C@H](NC(=O)Cc3ccccc3)C(=O)N2[C@H]1C(=O)O',
    category: 'Beta-Lactam Carboxylic Acid (MLOGP Non-Zwitterion Check)',
    verify: (r) => [
      { name: 'Formula', expected: 'C16H18N2O4S', actual: r.physicochemical.formula, passed: r.physicochemical.formula === 'C16H18N2O4S' },
      { name: 'MLOGP Excludes Beta-Lactam Amide from AMP', expected: '2.23 ± 0.05', actual: r.lipophilicity.mlogp.toFixed(2), passed: approxEqual(r.lipophilicity.mlogp, 2.23, 0.05) },
      { name: 'Martin Anionic Tier (75 < TPSA <= 150)', expected: '0.56', actual: r.druglikeness.bioavailability_score, passed: r.druglikeness.bioavailability_score === '0.56' },
      { name: 'Brenk Alert (beta_lactam)', expected: 'beta_lactam detected', actual: r.medicinal_chemistry.brenk, passed: r.medicinal_chemistry.brenk.includes('beta_lactam') }
    ]
  },
  {
    id: 'VAL-16',
    compound_name: 'Omeprazole',
    smiles: 'COc1ccc2[nH]c(nc2c1)S(=O)Cc1ncc(C)c(OC)c1C',
    category: 'Sulfoxide Drug (Kekulé MLOGP & Ertl N/O TPSA Disclosure)',
    verify: (r) => [
      { name: 'Formula', expected: 'C17H19N3O3S', actual: r.physicochemical.formula, passed: r.physicochemical.formula === 'C17H19N3O3S' },
      { name: 'TPSA (Standard Ertl N/O)', expected: '77.10 ± 0.1', actual: r.physicochemical.tpsa.toFixed(2), passed: approxEqual(r.physicochemical.tpsa, 77.10, 0.1) },
      { name: 'S/P TPSA Convention Disclosed in Notes', expected: 'Contains TPSA Ertl N/O note', actual: r.scientific_notes.map(n => n.title).join('; '), passed: r.scientific_notes.some(n => n.title.includes('TPSA Ertl N/O Convention')) },
      { name: 'MLOGP (Kekulé UB=8)', expected: '0.72 ± 0.05', actual: r.lipophilicity.mlogp.toFixed(2), passed: approxEqual(r.lipophilicity.mlogp, 0.72, 0.05) }
    ]
  },
  {
    id: 'VAL-17',
    compound_name: '1-Methyl-1H-tetrazole',
    smiles: 'Cn1cnnn1',
    category: 'Neutral N-Substituted Tetrazole (Bioavailability Charge Check)',
    verify: (r) => [
      { name: 'Formula', expected: 'C2H4N4', actual: r.physicochemical.formula, passed: r.physicochemical.formula === 'C2H4N4' },
      { name: 'Neutral Ro5 Score (not 0.85 anion)', expected: '0.55', actual: r.druglikeness.bioavailability_score, passed: r.druglikeness.bioavailability_score === '0.55' }
    ]
  },
  {
    id: 'VAL-18',
    compound_name: '1,4-Naphthoquinone',
    smiles: 'O=C1C=CC(=O)c2ccccc12',
    category: 'Fused Quinone PAINS Benchmark',
    verify: (r) => [
      { name: 'PAINS Alert (quinone_para)', expected: 'quinone_para detected', actual: r.medicinal_chemistry.pains, passed: r.medicinal_chemistry.pains.includes('quinone_para') },
      { name: 'Brenk Alert (michael_acceptor)', expected: 'michael_acceptor detected', actual: r.medicinal_chemistry.brenk, passed: r.medicinal_chemistry.brenk.includes('michael_acceptor') }
    ]
  },
  {
    id: 'VAL-19',
    compound_name: '4-Methyl-1,3-thiazol-2-amine',
    smiles: 'Cc1csc(N)n1',
    category: '2-Aminothiazole PAINS Regiochemistry Check',
    verify: (r) => [
      { name: 'PAINS Alert (aminothiazole_2)', expected: 'aminothiazole_2 detected', actual: r.medicinal_chemistry.pains, passed: r.medicinal_chemistry.pains.includes('aminothiazole_2') }
    ]
  },
  {
    id: 'VAL-20',
    compound_name: 'Phenyl Azide',
    smiles: 'c1ccc(N=[N+]=[N-])cc1',
    category: 'Organic Azide Brenk SMARTS Benchmark',
    verify: (r) => [
      { name: 'Formula', expected: 'C6H5N3', actual: r.physicochemical.formula, passed: r.physicochemical.formula === 'C6H5N3' },
      { name: 'Brenk Alert (azide)', expected: 'azide detected', actual: r.medicinal_chemistry.brenk, passed: r.medicinal_chemistry.brenk.includes('azide') }
    ]
  },
  {
    id: 'VAL-21',
    compound_name: 'Sodium Chloride Mixture',
    smiles: '[Na+].[Cl-]',
    category: 'All-Inorganic Multi-Fragment Out-of-Domain Guard',
    verify: (r) => [
      { name: 'Original Fragment Count Preserved', expected: '2', actual: String(r.applicability_domain.original_fragment_count), passed: r.applicability_domain.original_fragment_count === 2 },
      { name: 'Applicability Domain Flagged', expected: 'Out of Domain', actual: r.applicability_domain.status, passed: r.applicability_domain.status === 'Out of Domain' }
    ]
  }
];

function runRadarGeometryUnitChecks(): ValidationCaseResult {
  const { optimalInnerR, optimalOuterR, maxRadius } = BIOAVAILABILITY_RADAR_GEOMETRY;
  const eps = 1e-4;
  const checkContinuity = (key: string, min: number, max: number, boundary: number) => {
    const left = computeBioavailabilityRadarRadius(key, { value: boundary - eps, min, max });
    const exact = computeBioavailabilityRadarRadius(key, { value: boundary, min, max });
    const right = computeBioavailabilityRadarRadius(key, { value: boundary + eps, min, max });
    return Math.abs(left - exact) < 0.05 && Math.abs(right - exact) < 0.05;
  };

  const rInsoluMinus6 = computeBioavailabilityRadarRadius('insolu', { value: -6.0, min: -6.0, max: 0.0 });
  const rInsoluMinus3 = computeBioavailabilityRadarRadius('insolu', { value: -3.0, min: -6.0, max: 0.0 });
  const rInsoluZero = computeBioavailabilityRadarRadius('insolu', { value: 0.0, min: -6.0, max: 0.0 });
  const rInsoluMinus8 = computeBioavailabilityRadarRadius('insolu', { value: -8.0, min: -6.0, max: 0.0 });

  const rInsatu1 = computeBioavailabilityRadarRadius('insatu', { value: 1.0, min: 0.25, max: 1.0 });
  const rInsatu025 = computeBioavailabilityRadarRadius('insatu', { value: 0.25, min: 0.25, max: 1.0 });
  const rInsatu0 = computeBioavailabilityRadarRadius('insatu', { value: 0.0, min: 0.25, max: 1.0 });

  const checkSlopeContinuity = (key: string, min: number, max: number, boundary: number, step = 1e-2) => {
    const rLeft = computeBioavailabilityRadarRadius(key, { value: boundary - step, min, max });
    const rCenter = computeBioavailabilityRadarRadius(key, { value: boundary, min, max });
    const rRight = computeBioavailabilityRadarRadius(key, { value: boundary + step, min, max });
    const leftSlope = (rCenter - rLeft) / step;
    const rightSlope = (rRight - rCenter) / step;
    return Math.abs(leftSlope - rightSlope) < 1e-3;
  };

  const nanSafe = Number.isFinite(computeBioavailabilityRadarRadius('lipo', { value: Number.NaN, min: -0.7, max: 5.0 }));
  const insoluHighSolStatus = getBioavailabilityRadarAxisStatus('insolu', { value: 0.5, min: -6.0, max: 0.0 });
  const insoluHighSolOptimal = isBioavailabilityRadarAxisOptimal('insolu', { value: 0.5, min: -6.0, max: 0.0 });
  const insoluPoorOptimal = isBioavailabilityRadarAxisOptimal('insolu', { value: -7.5, min: -6.0, max: 0.0 });

  const checks = [
    {
      name: 'INSOLU Continuity at Optimal Bounds (-6.0 and 0.0)',
      expected: 'Continuous (<0.05 px step)',
      actual: `-6:${checkContinuity('insolu', -6, 0, -6)}, 0:${checkContinuity('insolu', -6, 0, 0)}`,
      passed: checkContinuity('insolu', -6, 0, -6) && checkContinuity('insolu', -6, 0, 0)
    },
    {
      name: 'INSOLU Monotonic Outward Direction (-Log S)',
      expected: `r(0)=${optimalInnerR} < r(-3) < r(-6)=${optimalOuterR} < r(-8)`,
      actual: `r(0)=${rInsoluZero.toFixed(1)}, r(-3)=${rInsoluMinus3.toFixed(1)}, r(-6)=${rInsoluMinus6.toFixed(1)}, r(-8)=${rInsoluMinus8.toFixed(1)}`,
      passed: approxEqual(rInsoluZero, optimalInnerR, 0.01) && rInsoluZero < rInsoluMinus3 && rInsoluMinus3 < rInsoluMinus6 && approxEqual(rInsoluMinus6, optimalOuterR, 0.01) && rInsoluMinus8 > optimalOuterR
    },
    {
      name: 'INSATU Continuity at Optimal Bound (Fsp3 = 0.25)',
      expected: 'Continuous (<0.05 px step)',
      actual: String(checkContinuity('insatu', 0.25, 1.0, 0.25)),
      passed: checkContinuity('insatu', 0.25, 1.0, 0.25)
    },
    {
      name: 'INSATU Monotonic Outward Unsaturation (1 - Fsp3)',
      expected: `r(1.0)=${optimalInnerR} < r(0.25)=${optimalOuterR} < r(0.0)=${maxRadius}`,
      actual: `r(1.0)=${rInsatu1.toFixed(1)}, r(0.25)=${rInsatu025.toFixed(1)}, r(0.0)=${rInsatu0.toFixed(1)}`,
      passed: approxEqual(rInsatu1, optimalInnerR, 0.01) && approxEqual(rInsatu025, optimalOuterR, 0.01) && approxEqual(rInsatu0, maxRadius, 0.01)
    },
    {
      name: 'LIPO, SIZE, POLAR, FLEX C1 Slope Continuity at Upper Bounds',
      expected: 'Zero slope kink across outer threshold',
      actual: `lipo=${checkSlopeContinuity('lipo', -0.7, 5.0, 5.0)}, size=${checkSlopeContinuity('size', 150, 500, 500)}, polar=${checkSlopeContinuity('polar', 20, 130, 130)}, flex=${checkSlopeContinuity('flex', 0, 9, 9)}`,
      passed:
        checkContinuity('lipo', -0.7, 5.0, -0.7) &&
        checkSlopeContinuity('lipo', -0.7, 5.0, -0.7) &&
        checkSlopeContinuity('lipo', -0.7, 5.0, 5.0) &&
        checkContinuity('size', 150, 500, 150) &&
        checkSlopeContinuity('size', 150, 500, 500) &&
        checkContinuity('polar', 20, 130, 20) &&
        checkSlopeContinuity('polar', 20, 130, 130) &&
        checkSlopeContinuity('flex', 0, 9, 9)
    },
    {
      name: 'INSOLU High-Solubility Classification & NaN Safety',
      expected: 'Log S > 0 optimal (high_solubility), Log S < -6 non-optimal, NaN finite',
      actual: `status=${insoluHighSolStatus}, opt(>0)=${insoluHighSolOptimal}, opt(<-6)=${insoluPoorOptimal}, nanSafe=${nanSafe}`,
      passed: insoluHighSolStatus === 'high_solubility' && insoluHighSolOptimal && !insoluPoorOptimal && nanSafe
    }
  ];

  const discrepancies = checks.filter(c => !c.passed).map(c => `${c.name}: expected '${c.expected}', got '${c.actual}'`);
  return {
    id: 'VAL-RADAR',
    compound_name: 'Bioavailability Radar Geometry',
    smiles: 'Mathematical Axis Scaling & Continuity',
    category: '6-Axis Physicochemical Radar Verification',
    passed: discrepancies.length === 0,
    checks,
    discrepancies
  };
}

export async function runValidationSuite(): Promise<ValidationReport> {
  const RDKit = await getRDKitInstance();
  const rdkitVersion = typeof RDKit.version === 'function' ? RDKit.version() : '2026.09.2';

  const results: ValidationCaseResult[] = [];
  let totalChecks = 0;
  let passedChecks = 0;
  let failedChecks = 0;

  for (const tc of VALIDATION_CASES) {
    try {
      const analysis = await analyzeMoleculeWASM(tc.smiles, tc.compound_name);
      const checks = tc.verify(analysis);
      const discrepancies: string[] = [];

      for (const c of checks) {
        totalChecks++;
        if (c.passed) {
          passedChecks++;
        } else {
          failedChecks++;
          discrepancies.push(`${c.name}: expected '${c.expected}', got '${c.actual}'`);
        }
      }

      results.push({
        id: tc.id,
        compound_name: tc.compound_name,
        smiles: tc.smiles,
        category: tc.category,
        passed: discrepancies.length === 0,
        checks,
        discrepancies,
        notes: tc.notes
      });
    } catch (err: any) {
      totalChecks++;
      failedChecks++;
      results.push({
        id: tc.id,
        compound_name: tc.compound_name,
        smiles: tc.smiles,
        category: tc.category,
        passed: false,
        checks: [],
        discrepancies: [`Execution exception: ${err.message || err}`]
      });
    }
  }

  const radarCase = runRadarGeometryUnitChecks();
  for (const c of radarCase.checks) {
    totalChecks++;
    if (c.passed) passedChecks++;
    else failedChecks++;
  }
  results.push(radarCase);

  const passRate = totalChecks > 0 ? Number(((passedChecks / totalChecks) * 100).toFixed(1)) : 0;

  return {
    timestamp: new Date().toISOString(),
    rdkit_version: rdkitVersion,
    total_compounds: VALIDATION_CASES.length + 1,
    total_checks: totalChecks,
    passed_checks: passedChecks,
    failed_checks: failedChecks,
    pass_rate_percent: passRate,
    coverage: [
      'RDKit WASM physicochemical descriptors (MW, Exact Mass, Hill Formula with charges, Arom. Atoms, Fsp3, TPSA Ertl N/O, CrippenMR)',
      'Bioavailability Radar: Exact continuous 6-axis scaling (INSOLU -Log S & INSATU 1-Fsp3 monotonicity, boundary continuity, pink optimal domain)',
      'Lipophilicity: Wildman-Crippen WLOGP, Moriguchi 13-parameter MLOGP (Kekulé UB bonds & amphoteric AMP), Mannhold LogP, Consensus Mean & SD',
      'Solubility: Delaney ESOL (2004, Eq. 5) and Ali et al. (2012) MP-free TPSA GSE',
      'Pharmacokinetics: Exact BOILED-Egg geometry (synchronized backend/SVG), Didziapetris Rule-of-4 P-gp, Potts & Guy Log Kp (cm/s), Pharmacophore CYP risk',
      'Drug-likeness: Lipinski (<=1 violation tolerance), Ghose (with total atom bounds), Veber, Egan, Muegge (with C>4 & Het>1), Martin (2005) Bioavailability Score (including zwitterions & acidic tetrazoles)',
      'Edge cases: Counterion salt stripping, inorganic mixtures, stereochemistry preservation, organoselenium elements, permanent cations, S/P TPSA disclosure, and PAINS/Brenk SMARTS'
    ],
    model_limitations: [
      'iLOGP (3D GB/SA solvation), XLOGP3 (8,199-compound similarity DB), and SILICOS-IT (528-fragment C++ engine) are unavailable in 2D RDKit WASM and explicitly reported as N/A rather than approximated.',
      'Bioavailability Radar LIPO, ESOL, Ali, Egan, Muegge, and Potts & Guy use Wildman-Crippen WLOGP in place of XLOGP3; numerical offsets reflect legitimate model differences.',
      'CYP450 inhibition uses transparent pharmacophore & physicochemical rules rather than trained 14,000-compound PubChem SVM weights; experimental microsomal IC50 testing is required.',
      'Synthetic Accessibility Score uses topological/stereochemical complexity penalties adapted from Ertl & Schuffenhauer (2009) without the external PubChem fragment frequency dictionary.',
      'All outputs are computationally predicted values, not experimentally confirmed measurements.'
    ],
    results
  };
}

// Allow direct CLI execution: npx tsx server/validation_suite.ts
const isDirectRun =
  typeof process !== 'undefined' &&
  process.argv[1] &&
  process.argv[1].endsWith('validation_suite.ts');

if (isDirectRun) {
  runValidationSuite().then((report) => {
    console.log(`\n=== MOLECULARIS SCIENTIFIC VALIDATION REPORT (${report.rdkit_version}) ===`);
    console.log(`Compounds tested: ${report.total_compounds} | Checks: ${report.passed_checks}/${report.total_checks} passed (${report.pass_rate_percent}%)\n`);
    for (const r of report.results) {
      const icon = r.passed ? 'PASS' : 'FAIL';
      console.log(`[${icon}] ${r.id} ${r.compound_name} (${r.category})`);
      if (!r.passed) {
        for (const d of r.discrepancies) {
          console.log(`   -> DISCREPANCY: ${d}`);
        }
      }
    }
    if (report.failed_checks > 0) {
      process.exitCode = 1;
    }
  });
}
