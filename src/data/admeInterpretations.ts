import type { MoleculeAnalysis } from '../types';

export interface ScientificInterpretationBlock {
  title: string;
  whatItRepresents: string;
  whyItMatters: string;
  influencingFeatures: string;
  moleculeInsight: string;
}

export function buildPhysicochemicalInterpretation(mol: MoleculeAnalysis): ScientificInterpretationBlock {
  const { molecular_weight: mw, tpsa, h_bond_donors: hbd, h_bond_acceptors: hba, fraction_csp3: fsp3, rotatable_bonds: rb } =
    mol.physicochemical;
  const logp = mol.lipophilicity.consensus_logp;
  const esol = mol.water_solubility.esol.logs;

  return {
    title: 'Physicochemical & Solubility Interpretation',
    whatItRepresents:
      'Molecular size, n-octanol/water partitioning (Log Po/w), aqueous solubility (Log S), polar surface area (TPSA), H-bonding counts, and sp3 saturation.',
    whyItMatters:
      'Governs passive membrane permeation, dissolution rate, non-specific binding, and target selectivity.',
    influencingFeatures:
      'Aromatic rings and halogens increase LogP and lower Log S; hydroxyls, acids, and heterocycles raise TPSA and HBD/HBA.',
    moleculeInsight:
      `MW ${mw.toFixed(1)} g/mol, TPSA ${tpsa.toFixed(1)} Å², Consensus LogP ${logp.toFixed(2)}, HBD/HBA ${hbd}/${hba}, ${rb} rotatable bonds, Fsp3 ${fsp3.toFixed(2)}; ESOL classifies solubility as ${mol.water_solubility.esol.class_name.toLowerCase()} (Log S = ${esol !== null ? esol.toFixed(2) : 'N/A'}).`,
  };
}

export function buildAbsorptionInterpretation(mol: MoleculeAnalysis): ScientificInterpretationBlock {
  const { gi_absorption, skin_permeation_log_kp } = mol.pharmacokinetics;
  const { tpsa } = mol.physicochemical;
  const { wlogp } = mol.lipophilicity;

  return {
    title: 'Oral & Dermal Absorption',
    whatItRepresents:
      'Passive intestinal absorption (BOILED-Egg HIA), rat oral bioavailability score (Martin 2005), and skin permeability (Potts & Guy Log Kp).',
    whyItMatters:
      'Determines whether oral dosing can achieve systemic exposure without specialized formulation or prodrug modification.',
    influencingFeatures:
      'TPSA ≤ 131–140 Å², moderate WLOGP (-0.4 to 5.6), and ≤ 10 rotatable bonds favor passive gut uptake.',
    moleculeInsight:
      `Predicted GI absorption: ${gi_absorption} (TPSA ${tpsa.toFixed(1)} Å², WLOGP ${wlogp.toFixed(2)}); Bioavailability Score ${mol.druglikeness.bioavailability_score}; Skin Log Kp ${skin_permeation_log_kp}.`,
  };
}

export function buildDistributionInterpretation(mol: MoleculeAnalysis): ScientificInterpretationBlock {
  const { bbb_permeant, pgp_substrate } = mol.pharmacokinetics;
  const { net_charge } = mol.applicability_domain;
  const { tpsa } = mol.physicochemical;

  return {
    title: 'Distribution, BBB & Efflux',
    whatItRepresents:
      'Passive blood-brain barrier permeation (BOILED-Egg yolk) and P-glycoprotein (ABCB1) efflux propensity (Rule of 4).',
    whyItMatters:
      'CNS candidates require brain penetration with low P-gp efflux, while peripheral agents benefit from restricted BBB entry.',
    influencingFeatures:
      'Neutral charge and TPSA < 79 Å² favor passive BBB entry; (N+O) ≥ 8 and MW > 400 increase P-gp efflux likelihood.',
    moleculeInsight:
      `BBB permeant: ${bbb_permeant}; P-gp substrate: ${pgp_substrate} (charge ${net_charge > 0 ? `+${net_charge}` : net_charge}, TPSA ${tpsa.toFixed(1)} Å²). Plasma protein binding and Vd require experimental determination.`,
  };
}

export function buildMetabolismInterpretation(mol: MoleculeAnalysis): ScientificInterpretationBlock {
  const highRisk = mol.pharmacokinetics.cyp_details
    .filter((d) => d.prediction.startsWith('High Risk'))
    .map((d) => d.isoform);
  const modRisk = mol.pharmacokinetics.cyp_details
    .filter((d) => d.prediction.startsWith('Moderate Risk'))
    .map((d) => d.isoform);

  const summary =
    highRisk.length > 0
      ? `Elevated pharmacophore risk flagged for ${highRisk.join(', ')}${modRisk.length > 0 ? ` (borderline: ${modRisk.join(', ')})` : ''}.`
      : modRisk.length > 0
      ? `Moderate risk flagged for ${modRisk.join(', ')}; no high-risk isoforms.`
      : 'Low rule-based inhibition risk across CYP1A2, CYP2C19, CYP2C9, CYP2D6, and CYP3A4.';

  return {
    title: 'CYP450 Metabolism Risk',
    whatItRepresents:
      'Qualitative pharmacophore screening for inhibition across the five major hepatic Cytochrome P450 enzymes.',
    whyItMatters:
      'CYP inhibition drives clinical drug-drug interactions and altered systemic exposure of co-administered drugs.',
    influencingFeatures:
      'Planar polyaromatics affect CYP1A2; acidic aromatics affect CYP2C9; basic amines match CYP2D6; large lipophilic scaffolds drive CYP3A4.',
    moleculeInsight: `${summary} Reflects structural risk rules rather than measured IC50 values.`,
  };
}

export function buildExcretionInterpretation(mol: MoleculeAnalysis): ScientificInterpretationBlock {
  const { pgp_substrate } = mol.pharmacokinetics;
  const { molecular_weight: mw } = mol.physicochemical;
  const { consensus_logp: logp } = mol.lipophilicity;

  return {
    title: 'Excretion & Clearance Scope',
    whatItRepresents:
      'Active P-gp efflux classification alongside physicochemical drivers of renal versus biliary elimination.',
    whyItMatters:
      'Clearance and half-life control clinical dosing interval and steady-state trough concentrations.',
    influencingFeatures:
      'Low MW and low LogP favor renal filtration; higher MW (> 400 g/mol) and transporter recognition favor hepatobiliary clearance.',
    moleculeInsight:
      `P-gp efflux screen: ${pgp_substrate} (MW ${mw.toFixed(1)} g/mol, LogP ${logp.toFixed(2)}). Quantitative renal clearance, hepatic CLint, and half-life are not modeled from 2D topology.`,
  };
}

export function buildDruglikenessInterpretation(mol: MoleculeAnalysis): ScientificInterpretationBlock {
  return {
    title: 'Drug-Likeness & Medicinal Chemistry',
    whatItRepresents:
      'Composite filtering across Lipinski, Ghose, Veber, Egan, and Muegge rules plus PAINS/Brenk alerts and synthetic complexity.',
    whyItMatters:
      'Identifies oral developability bottlenecks, assay-interfering substructures, or reactive motifs early in lead optimization.',
    influencingFeatures:
      'Balanced MW ≤ 500, MLOGP ≤ 4.15, TPSA ≤ 140 Å², and absence of reactive warheads support oral progression.',
    moleculeInsight:
      `Lipinski: ${mol.druglikeness.lipinski}; Veber: ${mol.druglikeness.veber}; PAINS: ${mol.medicinal_chemistry.pains}; Brenk: ${mol.medicinal_chemistry.brenk}; SA score: ${mol.medicinal_chemistry.synthetic_accessibility}/10.`,
  };
}
