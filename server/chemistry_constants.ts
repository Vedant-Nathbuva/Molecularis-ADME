/**
 * Chemistry Reference Constants: Complete Periodic Table (Z = 1..118),
 * Organic Medicinal Chemistry Element Domain, and Curated PAINS / Brenk SMARTS Alerts.
 */

export const PERIODIC_TABLE: Record<number, string> = {
  1: 'H', 2: 'He', 3: 'Li', 4: 'Be', 5: 'B', 6: 'C', 7: 'N', 8: 'O', 9: 'F', 10: 'Ne',
  11: 'Na', 12: 'Mg', 13: 'Al', 14: 'Si', 15: 'P', 16: 'S', 17: 'Cl', 18: 'Ar',
  19: 'K', 20: 'Ca', 21: 'Sc', 22: 'Ti', 23: 'V', 24: 'Cr', 25: 'Mn', 26: 'Fe',
  27: 'Co', 28: 'Ni', 29: 'Cu', 30: 'Zn', 31: 'Ga', 32: 'Ge', 33: 'As', 34: 'Se',
  35: 'Br', 36: 'Kr', 37: 'Rb', 38: 'Sr', 39: 'Y', 40: 'Zr', 41: 'Nb', 42: 'Mo',
  43: 'Tc', 44: 'Ru', 45: 'Rh', 46: 'Pd', 47: 'Ag', 48: 'Cd', 49: 'In', 50: 'Sn',
  51: 'Sb', 52: 'Te', 53: 'I', 54: 'Xe', 55: 'Cs', 56: 'Ba', 57: 'La', 58: 'Ce',
  59: 'Pr', 60: 'Nd', 61: 'Pm', 62: 'Sm', 63: 'Eu', 64: 'Gd', 65: 'Tb', 66: 'Dy',
  67: 'Ho', 68: 'Er', 69: 'Tm', 70: 'Yb', 71: 'Lu', 72: 'Hf', 73: 'Ta', 74: 'W',
  75: 'Re', 76: 'Os', 77: 'Ir', 78: 'Pt', 79: 'Au', 80: 'Hg', 81: 'Tl', 82: 'Pb',
  83: 'Bi', 84: 'Po', 85: 'At', 86: 'Rn', 87: 'Fr', 88: 'Ra', 89: 'Ac', 90: 'Th',
  91: 'Pa', 92: 'U', 93: 'Np', 94: 'Pu', 95: 'Am', 96: 'Cm', 97: 'Bk', 98: 'Cf',
  99: 'Es', 100: 'Fm', 101: 'Md', 102: 'No', 103: 'Lr', 104: 'Rf', 105: 'Db',
  106: 'Sg', 107: 'Bh', 108: 'Hs', 109: 'Mt', 110: 'Ds', 111: 'Rg', 112: 'Cn',
  113: 'Nh', 114: 'Fl', 115: 'Mc', 116: 'Lv', 117: 'Ts', 118: 'Og'
};

// Standard medicinal chemistry organic elements validated for ADME QSAR applicability domain
export const ORGANIC_MEDICINAL_ELEMENTS = new Set<string>([
  'H', 'B', 'C', 'N', 'O', 'F', 'Si', 'P', 'S', 'Cl', 'Se', 'Br', 'I'
]);

export const KNOWN_COMPOUNDS: Record<string, string> = {
  'CC(=O)Oc1ccccc1C(=O)O': 'Aspirin',
  'CC(=O)OC1=CC=CC=C1C(=O)O': 'Aspirin',
  'CC(C)Cc1ccc(C(C)C(=O)O)cc1': 'Ibuprofen',
  'CC(C)Cc1ccc(cc1)C(C)C(=O)O': 'Ibuprofen',
  'CC(=O)Nc1ccc(O)cc1': 'Paracetamol',
  'Cn1c(=O)c2c(ncn2C)n(C)c1=O': 'Caffeine',
  'CN1C=NC2=C1C(=O)N(C(=O)N2C)C': 'Caffeine',
  'c1ccccc1': 'Benzene',
  'c1ccc2ccccc2c1': 'Naphthalene',
  'O=C(O)c1ccccc1O': 'Salicylic acid',
  'COc1ccc2[nH]c(nc2c1)S(=O)Cc1ncc(C)c(OC)c1C': 'Omeprazole',
  'CN1CCN(CC1)c1c(F)cc2c(=O)c(C(=O)O)cn(C3CC3)c2c1': 'Ciprofloxacin',
  'O=C(O)c1cn(C2CC2)c2cc(N3CCNCC3)c(F)cc2c1=O': 'Ciprofloxacin',
  'CN(C)C(=N)NC(=N)N': 'Metformin',
  'CN1C(=O)CN=C(c2ccccc2)c2cc(Cl)ccc21': 'Diazepam',
  'O=C1c2ccccc2[Se]N1c1ccccc1': 'Ebselen',
  'CN(C)C(=O)Oc1cccc([N+](C)(C)C)c1': 'Neostigmine'
};

export interface SmartsAlert {
  name: string;
  smarts: string;
  rationale: string;
}

/**
 * Curated Brenk Structural Alerts (Brenk et al., 2008, ChemMedChem 3, 435-444)
 * Covers reactive warheads, unstable functional groups, and toxicophores.
 */
export const BRENK_PATTERNS: SmartsAlert[] = [
  { name: 'phenol_ester', smarts: 'c[OX2][CX3](=[OX1])', rationale: 'Hydrolytically labile aryl ester' },
  { name: 'nitro_group', smarts: '[$([NX3](=O)=O),$([NX3+](=O)[O-])]', rationale: 'Potential mutagenicity / nitroreduction toxicity' },
  { name: 'nitroso_group', smarts: '[NX2]=[OX1]', rationale: 'Reactive nitroso moiety' },
  { name: 'aliphatic_halide', smarts: '[CX4][Cl,Br,I]', rationale: 'Potential alkylating agent' },
  { name: 'acid_halide', smarts: '[CX3](=[OX1])[F,Cl,Br,I]', rationale: 'Highly reactive acyl halide' },
  { name: 'sulfonyl_halide', smarts: '[SX4](=[OX1])(=[OX1])[F,Cl,Br,I]', rationale: 'Reactive sulfonylating electrophile' },
  { name: 'anhydride', smarts: '[CX3](=[OX1])[OX2][CX3](=[OX1])', rationale: 'Hydrolytically unstable carboxylic anhydride' },
  { name: 'aldehyde', smarts: '[CX3H1](=O)[#6]', rationale: 'Electrophilic carbonyl (Schiff base / covalent binding)' },
  { name: 'michael_acceptor', smarts: '[CX3]=[CX3][CX3](=[OX1])', rationale: 'Conjugated enone / Michael electrophile' },
  { name: 'hydrazine', smarts: '[NX3][NX3]', rationale: 'Hydrazine / hydrazide toxicity liability' },
  { name: 'azide', smarts: '[$([NX2]=[NX2+]=[NX1-]),$([NX2][NX2+]#[NX1]),$([NX1]=[NX2+]=[NX1-])]', rationale: 'Labile / reactive azide group' },
  { name: 'isocyanate', smarts: '[NX2]=[CX2]=[OX1]', rationale: 'Reactive electrophilic isocyanate' },
  { name: 'isothiocyanate', smarts: '[NX2]=[CX2]=[SX1]', rationale: 'Covalent modifier / isothiocyanate' },
  { name: 'epoxide', smarts: '[OX2]1[CX4][CX4]1', rationale: 'Strained alkylating oxirane' },
  { name: 'aziridine', smarts: '[NX3]1[CX4][CX4]1', rationale: 'Strained alkylating aziridine' },
  { name: 'peroxide', smarts: '[OX2][OX2]', rationale: 'Unstable peroxide O-O bond' },
  { name: 'disulfide', smarts: '[SX2][SX2]', rationale: 'Redox-labile disulfide bridge' },
  { name: 'thiol', smarts: '[SX2H1]', rationale: 'Free nucleophilic thiol (oxidative / disulfide interference)' },
  { name: 'thiourea', smarts: '[NX3][CX3](=[SX1])[NX3]', rationale: 'Metabolically labile thiourea' },
  { name: 'beta_lactam', smarts: '[#6r4](=[OX1])1[#6r4][#6r4][#7r4]1', rationale: 'Reactive 4-membered beta-lactam ring' },
  { name: 'conjugated_polyene', smarts: 'C=CC=CC=CC=C', rationale: 'Light-sensitive / metabolically labile polyene' },
  { name: 'phosphoramide', smarts: '[PX4](=[OX1])([NX3])[NX3]', rationale: 'Labile phosphorus-nitrogen moiety' },
  { name: 'triple_bond_terminal', smarts: '[CX2]#[CX2H1]', rationale: 'Terminal alkyne (potential mechanism-based CYP inactivation)' }
];

/**
 * Curated PAINS Structural Alerts (Baell & Holloway, 2010, J. Med. Chem. 53, 2719-2740)
 * Covers major high-frequency Pan-Assay Interference Compounds (PAINS) chemotypes.
 */
export const PAINS_PATTERNS: SmartsAlert[] = [
  { name: 'quinone_para', smarts: '[#6X3](=[OX1])1[#6X3]:,=[#6X3][#6X3](=[OX1])[#6X3]:,=[#6X3]1', rationale: 'Redox-active para-quinone' },
  { name: 'quinone_ortho', smarts: '[#6X3](=[OX1])1[#6X3](=[OX1])[#6X3]:,=[#6X3][#6X3]:,=[#6X3]1', rationale: 'Redox-active ortho-quinone' },
  { name: 'catechol', smarts: 'c1c([OX2H1])c([OX2H1])ccc1', rationale: 'Metal-chelating / redox-cycling catechol' },
  { name: 'hydroquinone', smarts: 'c1([OX2H1])ccc([OX2H1])cc1', rationale: 'Redox-cycling hydroquinone' },
  { name: 'rhodanine', smarts: 'O=C1NC(=S)SC1', rationale: 'Promiscuous rhodanine core' },
  { name: 'ene_rhodanine', smarts: 'O=C1NC(=S)SC1=[#6]', rationale: 'Exocyclic ene-rhodanine Michael acceptor' },
  { name: 'ene_five_het', smarts: '[#6X3](=[OX1])1[#7X3][#6X3](=[OX1,SX1])[#6,#7,#8,#16][#6X3]1=[#6]', rationale: 'Five-membered heterocyclic ene-dione/thione' },
  { name: 'anilines_di_substituted', smarts: 'c[NX3](c)c', rationale: 'Triarylamine / diphenylamine electron-rich system' },
  { name: 'mannich_phenol', smarts: 'c1([OX2H1])c([CH2][NX3])cccc1', rationale: 'ortho-Hydroxy Mannich base (quinone methide precursor)' },
  { name: 'hydroxyphenyl_hydrazone', smarts: 'c1([OX2H1])c([CH]=[NX2][NX3])cccc1', rationale: 'Salicylaldehyde hydrazone chelator' },
  { name: 'acylhydrazone', smarts: '[CX3](=[OX1])[NX3][NX2]=[CX3]', rationale: 'Hydrolytically / metal-chelating acylhydrazone' },
  { name: 'aminothiazole_2', smarts: 'c1([NX3H2])nccs1', rationale: '2-Aminothiazole frequent hitter motif' },
  { name: 'curcuminoid', smarts: '[$(O=C(C=Cc1ccccc1)CC(=O)C=Cc1ccccc1),$(O=C(C=Cc1ccccc1)C=C(O)C=Cc1ccccc1)]', rationale: 'Diarylheptanoid / curcuminoid PAINS motif' },
  { name: 'barbiturate_5_ene', smarts: 'O=C1NC(=O)NC(=O)C1=[#6]', rationale: '5-Alkylidene barbiturate electrophile' },
  { name: 'cyanopyridone', smarts: '[$(O=c1[nH,n]cccc1C#N),$(O=c1[nH,n]ccc(C#N)c1)]', rationale: 'Electron-deficient cyanopyridone aggregator/reactor' },
  { name: 'toxoflavin_like', smarts: '[$(O=c1[#7]c(=O)c2ncn[#7]c2[#7]1),$(O=c1[#7]c(=O)c2nn[#6]c2[#7]1)]', rationale: 'Redox-cycling pyrimidotriazinedione core' },
  { name: 'indole_3_ene_keto', smarts: 'c1ccc2[nH]cc(C=CC=O)c2c1', rationale: 'Indolyl-alkenyl-carbonyl electrophile' }
];
