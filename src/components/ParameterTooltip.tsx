import React, { useState } from 'react';

interface TooltipProps {
  title: string;
  description: string;
  reference?: string;
  equation?: string;
  range?: string;
}

export const PARAMETER_EXPLANATIONS: Record<string, TooltipProps> = {
  // Physicochemical
  formula: {
    title: "Molecular Formula",
    description: "Elemental composition of the molecule in Hill system order (Carbon, Hydrogen, followed by alphabetical elements)."
  },
  molecular_weight: {
    title: "Molecular Weight (MW)",
    description: "Sum of atomic weights of all atoms in the molecule in g/mol. Crucial for drug delivery, absorption, and bioavailability.",
    range: "150 – 500 g/mol for optimal oral bioavailability (Lipinski / SwissADME)."
  },
  heavy_atoms: {
    title: "Number of Heavy Atoms",
    description: "Total count of non-hydrogen atoms (C, N, O, S, halogens, etc.)."
  },
  aromatic_heavy_atoms: {
    title: "Aromatic Heavy Atoms",
    description: "Number of non-hydrogen atoms participating in an aromatic conjugated ring system (e.g. benzene ring = 6)."
  },
  fraction_csp3: {
    title: "Fraction Csp3",
    description: "Ratio of sp3-hybridized carbons to the total carbon count. Reflects molecular 3D spatial complexity and saturation.",
    reference: "Lovering et al., J. Med. Chem. 2009, 52, 6752–6756.",
    range: "≥ 0.25 (preferred for clinical candidates to avoid flat promiscuous binders)."
  },
  rotatable_bonds: {
    title: "Rotatable Bonds",
    description: "Number of single non-ring bonds, bound to non-hydrogen heavy atoms, excluding amide C-N bonds with high rotational barrier.",
    range: "≤ 9 (Veber rule ≤ 10) for good oral bioavailability."
  },
  h_bond_acceptors: {
    title: "H-Bond Acceptors (HBA)",
    description: "Total number of nitrogen and oxygen atoms capable of accepting hydrogen bonds (O + N count).",
    range: "≤ 10 for Lipinski Rule of 5."
  },
  h_bond_donors: {
    title: "H-Bond Donors (HBD)",
    description: "Total number of OH and NH groups capable of donating a hydrogen bond.",
    range: "≤ 5 for Lipinski Rule of 5."
  },
  molar_refractivity: {
    title: "Molar Refractivity (MR)",
    description: "Measure of the total polarizability of a mole of a substance, calculated using Wildman-Crippen atomic contribution method.",
    reference: "Crippen et al., J. Chem. Inf. Comput. Sci. 1999.",
    range: "40 – 130 cm³/mol for Ghose drug-likeness."
  },
  tpsa: {
    title: "Topological Polar Surface Area (TPSA)",
    description: "Surface sum over all polar atoms (primarily oxygen, nitrogen, and their attached hydrogens) in Å².",
    reference: "Ertl et al., J. Med. Chem. 2000, 43, 3714–3717.",
    range: "20 – 130 Å² (Veber: ≤ 140 Å²; BBB penetration: < 79 Å²)."
  },

  // Lipophilicity
  ilogp: {
    title: "iLOGP (Implicit LogP)",
    description: "Solvation free energy in n-octanol/water via 3D Generalized Born + solvent-accessible surface area (GB/SA) continuum calculations.",
    reference: "Daina, Michielin, Zoete, J. Chem. Inf. Model. 2014, 54, 3284–3286.",
    range: "Unavailable in 2D RDKit WASM (requires 3D QM/GBSA coordinates); reported honestly as N/A."
  },
  xlogp3: {
    title: "XLOGP3",
    description: "Knowledge-based atom-additive LogP corrected by similarity lookup against an external 8,199-compound experimental training library.",
    reference: "Cheng et al., J. Chem. Inf. Model. 2007, 47, 2140–2148.",
    range: "Unavailable without external XLOGP3 training database; reported honestly as N/A."
  },
  wlogp: {
    title: "WLOGP (Wildman-Crippen LogP)",
    description: "Exact 68-atom-type Crippen-Wildman atomic contribution method implemented natively in RDKit.",
    reference: "Wildman & Crippen, J. Chem. Inf. Comput. Sci. 1999, 39, 868–873."
  },
  mlogp: {
    title: "MLOGP (Moriguchi LogP)",
    description: "Topological 13-parameter linear regression equation used in Lipinski's original Rule of 5 evaluation.",
    reference: "Moriguchi et al., Chem. Pharm. Bull. 1992, 40, 127–130; ibid. 1994, 42, 976–978.",
    range: "MLOGP <= 4.15 for Lipinski Rule of 5 compliance."
  },
  mannhold: {
    title: "Mannhold LogP",
    description: "Atom-ratio topological equation using carbon vs. heteroatom counts: LogP = 1.46 + 0.11*nC - 0.11*nHet.",
    reference: "Mannhold et al., J. Pharm. Sci. 2009, 98, 861–893."
  },
  silicos_it: {
    title: "SILICOS-IT LogP",
    description: "Hybrid 27-fragmental + 7-topological descriptor model from the proprietary Filter-it C++ engine.",
    reference: "Silicos-it Filter-it; Daina et al., Sci. Rep. 2017, 7, 42717.",
    range: "Unavailable outside Filter-it engine; reported honestly as N/A."
  },
  consensus_logp: {
    title: "Consensus Log Po/w (Mean ± SD)",
    description: "Arithmetic mean and standard deviation across the 3 independently computed RDKit/topological lipophilicity models (WLOGP, MLOGP, Mannhold LogP)."
  },

  // Water Solubility
  esol: {
    title: "Log S (ESOL)",
    description: "Delaney quantitative structure-property model predicting aqueous molar solubility directly from 2D structure.",
    equation: "Log S = 0.16 - 0.63 WLOGP - 0.0062 MW + 0.066 RB - 0.74 (Arom/Heavy)",
    reference: "Delaney, J. Chem. Inf. Comput. Sci. 2004, 44, 1000–1005.",
    range: "Soluble: -4 to -2; Very soluble: -2 to 0; Highly soluble: > 0."
  },
  ali: {
    title: "Log S (Ali, MP-free TPSA)",
    description: "Melting-point-free General Solubility Equation calibrated with LogP and TPSA.",
    equation: "Log S = 0.5136 - 1.0378 WLOGP - 0.0046 TPSA",
    reference: "Ali et al., J. Chem. Inf. Model. 2012, 52, 420–428."
  },
  silicos_sol: {
    title: "Log S (SILICOS-IT)",
    description: "Proprietary fragment-based aqueous solubility descriptor from Silicos-it Filter-it; unavailable in open-source RDKit WASM."
  },
  solubility_class: {
    title: "Solubility Classification",
    description: "Qualitative aqueous solubility scale: Insoluble (< -10), Poorly soluble (-10 to -6), Moderately soluble (-6 to -4), Soluble (-4 to -2), Very soluble (-2 to 0), Highly soluble (> 0)."
  },

  // Pharmacokinetics
  gi_absorption: {
    title: "GI Absorption (Gastrointestinal)",
    description: "Passive human intestinal absorption (HIA) evaluated via the exact BOILED-Egg white ellipse in WLOGP vs. TPSA space.",
    reference: "Daina & Zoete, ChemMedChem 2016, 11, 1117–1121."
  },
  bbb_permeant: {
    title: "BBB Permeant (Blood-Brain Barrier)",
    description: "Passive blood-brain barrier permeation evaluated via the exact BOILED-Egg yolk ellipse in WLOGP vs. TPSA space.",
    reference: "Daina & Zoete, ChemMedChem 2016, 11, 1117–1121."
  },
  pgp_substrate: {
    title: "P-glycoprotein (P-gp) Substrate",
    description: "Rule-based classification using Didziapetris 'Rule of 4' (N+O >= 8, MW > 400 vs. N+O <= 4, MW < 400) for ABCB1 efflux likelihood.",
    reference: "Didziapetris et al., J. Drug Target. 2003, 11, 391–406."
  },
  cyp_inhibition: {
    title: "Cytochrome P450 (CYP) Inhibition Risk",
    description: "Transparent pharmacophore and physicochemical risk screen (aromaticity, lipophilicity, basic amines, acidic groups, MW). Not an experimentally confirmed IC50.",
    reference: "Veith et al., Nat. Biotechnol. 2009, 27, 98–99; Lewis et al. (2004)."
  },
  skin_permeation: {
    title: "Skin Permeation (Log Kp)",
    description: "Potts & Guy linear correlation for human stratum corneum permeability converted from cm/h to cm/s (-3.5563 offset).",
    equation: "Log Kp = -6.28 + 0.71 WLOGP - 0.0061 MW (cm/s)",
    reference: "Potts & Guy, Pharm. Res. 1992, 9, 663–669.",
    range: "More negative values indicate lower transdermal permeation."
  },

  // Drug-likeness
  lipinski: {
    title: "Lipinski's Rule of 5 (Pfizer)",
    description: "Oral drug-likeness criteria: MW <= 500, MLOGP <= 4.15, HBD <= 5, HBA (N+O) <= 10. Passes with 0 or 1 violation.",
    reference: "Lipinski et al., Adv. Drug Deliv. Rev. 1997, 23, 3–25."
  },
  ghose: {
    title: "Ghose Filter (Amgen)",
    description: "Physicochemical bounds: 160 <= MW <= 480, -0.4 <= WLOGP <= 5.6, 40 <= MR <= 130, and 20 <= total atoms <= 70.",
    reference: "Ghose et al., J. Comb. Chem. 1999, 1, 55–68."
  },
  veber: {
    title: "Veber Rule (GSK)",
    description: "Oral bioavailability criteria: Rotatable bonds <= 10 and TPSA <= 140 Å².",
    reference: "Veber et al., J. Med. Chem. 2002, 45, 2615–2623."
  },
  egan: {
    title: "Egan Rule (Pharmacia)",
    description: "Passive intestinal absorption model: WLOGP <= 5.88 and TPSA <= 131.6 Å².",
    reference: "Egan et al., J. Med. Chem. 2000, 43, 3867–3877."
  },
  muegge: {
    title: "Muegge Filter (Bayer)",
    description: "Pharmacophore filter: 200 <= MW <= 600, -2 <= WLOGP <= 5, TPSA <= 150, Rings <= 7, Carbons > 4, Heteroatoms > 1, RB <= 15, HBA <= 10, HBD <= 5.",
    reference: "Muegge et al., J. Med. Chem. 2001, 44, 1841–1846."
  },
  bioavailability_score: {
    title: "Abbott Bioavailability Score",
    description: "Probability of >=10% oral bioavailability in rat: anions use TPSA tiers (<=75: 0.85, 75-150: 0.56, >150: 0.11); neutral/cationic use <=1 Ro5 violation (0.55) vs >=2 (0.17).",
    reference: "Martin, J. Med. Chem. 2005, 48, 3164–3170."
  },

  // Medicinal Chemistry
  pains: {
    title: "PAINS Alerts (Pan-Assay Interference)",
    description: "SMARTS screen for frequent-hitter assay-interfering substructures (rhodanines, quinones, catechols, toxoflavins, Michael acceptors).",
    reference: "Baell & Holloway, J. Med. Chem. 2010, 53, 2719–2740."
  },
  brenk: {
    title: "Brenk Structural Alerts",
    description: "SMARTS screen for chemically reactive, unstable, or potentially toxic moieties (acyl halides, epoxides, nitro aromatics, Michael acceptors, phenol esters).",
    reference: "Brenk et al., ChemMedChem 2008, 3, 435–444."
  },
  leadlikeness: {
    title: "Lead-likeness Filter",
    description: "Fragment/lead optimization criteria: 250 <= MW <= 350, WLOGP <= 3.5, Rotatable bonds <= 7.",
    reference: "Teague et al., Angew. Chem. Int. Ed. 1999, 38, 3743–3748."
  },
  synthetic_accessibility: {
    title: "Synthetic Accessibility (SA) Score",
    description: "Topological complexity estimate from 1 (simple) to 10 (complex) weighting stereocenters, spiro/bridgehead atoms, macrocycles, rings, and heavy atom size.",
    reference: "Complexity rules adapted from Ertl & Schuffenhauer, J. Cheminform. 2009, 1, 8."
  }
};

export const InfoTooltip: React.FC<{ paramKey: string; align?: 'left' | 'right' }> = ({
  paramKey,
  align = 'left',
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const info = PARAMETER_EXPLANATIONS[paramKey];

  if (!info) return null;

  return (
    <span className="relative inline-flex items-center ml-1 text-[#5d788c]">
      <button
        type="button"
        className="w-3.5 h-3.5 rounded-full inline-flex items-center justify-center text-[9.5px] font-medium text-[#476478] hover:text-[#0f767a] bg-[#e0eff3]/85 hover:bg-[#cde6ec] transition-colors focus:outline-none cursor-pointer"
        onMouseEnter={() => setIsOpen(true)}
        onMouseLeave={() => setIsOpen(false)}
        onClick={(e) => {
          e.stopPropagation();
          setIsOpen(!isOpen);
        }}
        aria-label={`Info about ${info.title}`}
      >
        ?
      </button>

      {isOpen && (
        <span
          className={`absolute z-50 top-0 w-64 p-2.5 bg-[#0c2235]/95 backdrop-blur-md border border-[#2a546a]/85 text-white font-sans text-[11.5px] leading-relaxed rounded-lg shadow-xl pointer-events-none ${
            align === 'right' ? 'right-5' : 'left-5'
          }`}
          role="tooltip"
        >
          <strong className="block font-semibold text-[12px] text-white border-b border-[#25495c] pb-1 mb-1.5">
            {info.title}
          </strong>
          <span className="block text-slate-200 mb-1">{info.description}</span>
          {info.equation && (
            <span className="block font-mono text-[11px] text-teal-200 bg-[#153149] p-1 rounded my-1">
              {info.equation}
            </span>
          )}
          {info.range && (
            <span className="block text-[11px] text-emerald-300 mt-1">
              <strong>Benchmark:</strong> {info.range}
            </span>
          )}
          {info.reference && (
            <span className="block text-[10.5px] text-slate-400 italic mt-1 border-t border-[#1c3d51] pt-1">
              Ref: {info.reference}
            </span>
          )}
        </span>
      )}
    </span>
  );
};
