/**
 * Lipophilicity Prediction Models (Log Po/w)
 * Strictly implements peer-reviewed mathematical models without fabricated approximations:
 * 1. WLOGP: Wildman & Crippen (1999) atomic contribution method via RDKit CrippenClogP.
 * 2. MLOGP: Moriguchi et al. (1992, 1994) 13-parameter topological method.
 * 3. Mannhold LogP: Mannhold et al. (2009) atom-count benchmark equation.
 *
 * Note on iLOGP, XLOGP3, SILICOS-IT:
 * - iLOGP (Daina et al., 2014) requires 3D GB/SA solvation free energy calculation.
 * - XLOGP3 (Cheng et al., 2007) requires its reference database similarity engine + 87 atom types.
 * - SILICOS-IT requires the proprietary 528-fragment Filter-it descriptor engine.
 * In accordance with scientific transparency standards, these are explicitly reported as
 * unavailable in this 2D RDKit WebAssembly runtime rather than approximated by ad-hoc regressions.
 */

export interface LipophilicityModelEntry {
  key: 'wlogp' | 'mlogp' | 'mannhold' | 'ilogp' | 'xlogp3' | 'silicos_it';
  label: string;
  value: number | null;
  status: 'computed' | 'unavailable';
  model: string;
  reference: string;
  limitations: string;
}

export interface LipophilicityAuditResult {
  wlogp: number;
  mlogp: number;
  mannhold_logp: number;
  ilogp: number | null;
  xlogp3: number | null;
  silicos_it: number | null;
  consensus_logp: number;
  consensus_sd: number;
  computed_count: number;
  models: LipophilicityModelEntry[];
}

function countSubstructMatches(mol: any, RDKit: any, smarts: string): number {
  const q = RDKit.get_qmol(smarts);
  if (!q) return 0;
  try {
    const raw = mol.get_substruct_matches(q);
    if (!raw || raw === '{}' || raw === 'null') return 0;
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.length : 0;
  } catch {
    return 0;
  } finally {
    q.delete();
  }
}

function countUniquePairMatches(mol: any, RDKit: any, smarts: string): number {
  const q = RDKit.get_qmol(smarts);
  if (!q) return 0;
  try {
    const raw = mol.get_substruct_matches(q);
    if (!raw || raw === '{}' || raw === 'null') return 0;
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return 0;
    const seen = new Set<string>();
    for (const m of parsed) {
      if (!m?.atoms || m.atoms.length < 2) continue;
      const a = m.atoms[0];
      const b = m.atoms[m.atoms.length - 1];
      const key = a < b ? `${a}-${b}` : `${b}-${a}`;
      seen.add(key);
    }
    return seen.size;
  } catch {
    return 0;
  } finally {
    q.delete();
  }
}

/**
 * Extracts exact Kekulized unsaturated bond count (double = 1, triple = 2) from RDKit V2000 molblock.
 * Avoids aromatic-bond-halving errors on heterocycles/fused rings (e.g. Indole, Caffeine).
 * Falls back to RDKit JSON bond orders if V3000 or non-standard blocks appear.
 */
function countKekuleUnsaturatedBonds(mol: any, molJson: any): number {
  try {
    const mb = typeof mol.get_molblock === 'function' ? mol.get_molblock() : '';
    if (mb) {
      const lines = mb.split('\n');
      if (lines.length >= 4 && !lines[3].includes('V3000')) {
        const countsLine = lines[3];
        const nAtoms = parseInt(countsLine.slice(0, 3), 10);
        const nBonds = parseInt(countsLine.slice(3, 6), 10);
        if (!Number.isNaN(nAtoms) && !Number.isNaN(nBonds) && nBonds >= 0 && lines.length >= 4 + nAtoms + nBonds) {
          let ub = 0;
          for (let i = 0; i < nBonds; i++) {
            const bLine = lines[4 + nAtoms + i];
            if (!bLine) continue;
            const bType = parseInt(bLine.slice(6, 9), 10);
            if (bType === 2) ub += 1;
            else if (bType === 3) ub += 2;
          }
          return ub;
        }
      }
    }
  } catch {
    // Fall back to JSON approximation below
  }

  const bonds = molJson.molecules?.[0]?.bonds || [];
  const aromBonds = new Set<number>(molJson.molecules?.[0]?.extensions?.[0]?.aromaticBonds || []);
  let ub = Math.floor(aromBonds.size / 2);
  bonds.forEach((b: any, idx: number) => {
    if (aromBonds.has(idx)) return;
    const bo = b.bo !== undefined ? b.bo : 1;
    if (bo === 2) ub += 1;
    else if (bo === 3) ub += 2;
  });
  return ub;
}

/**
 * Moriguchi LogP (Moriguchi et al., Chem. Pharm. Bull. 1992, 40, 127-130; 1994, 42, 976-978)
 */
export function computeMoriguchiLogP(mol: any, RDKit: any, desc: any, molJson: any): number {
  const atoms = molJson.molecules?.[0]?.atoms || [];

  let nC = 0;
  let nF = 0;
  let nCl = 0;
  let nBr = 0;
  let nI = 0;
  let nN = 0;
  let nO = 0;
  let nHet = 0;

  for (const a of atoms) {
    const z = a.z !== undefined ? a.z : 6;
    if (z === 6) nC++;
    else if (z === 9) nF++;
    else if (z === 17) nCl++;
    else if (z === 35) nBr++;
    else if (z === 53) nI++;
    else if (z === 7) nN++;
    else if (z === 8) nO++;
    if (z !== 6 && z !== 1) nHet++;
  }

  // CX: weighted sum of carbon and halogen atoms
  const cx = nC + 0.5 * nF + 1.0 * nCl + 1.5 * nBr + 2.0 * nI;
  // NO: total number of N and O atoms
  const no = nN + nO;

  // UB: unsaturated bonds (double = 1, triple = 2 in exact Kekulized graph)
  const ub = countKekuleUnsaturatedBonds(mol, molJson);

  // PRX: proximity correction between N/O separated by 1 or 2 bonds + amide/sulfonamide correction
  const prx1 = countUniquePairMatches(mol, RDKit, '[#7,#8]~[#7,#8]');
  const prx2 = countUniquePairMatches(mol, RDKit, '[#7,#8]~[!#7;!#8]~[#7,#8]');
  const amideCount = countSubstructMatches(mol, RDKit, '[CX3](=[OX1])[NX3]');
  const sulfonamideCount = countSubstructMatches(mol, RDKit, '[SX4](=[OX1])(=[OX1])[NX3]');
  const prx = 2 * prx1 + 1 * prx2 + amideCount + sulfonamideCount;

  // HB: intramolecular H-bond indicator (ortho-hydroxy/amino aromatic carbonyl or imine/azaheterocycle)
  const hb =
    countSubstructMatches(mol, RDKit, '[OX2H1,NX3H1,NX3H2]-[c]:[c]-[CX3](=[OX1])') > 0 ||
    countSubstructMatches(mol, RDKit, '[OX2H1]-[c]:[c]-[nX2,NX2]') > 0
      ? 1
      : 0;

  // POL: number of aromatic polar substituents
  const polHet = countSubstructMatches(mol, RDKit, '[c]-[!#6;!#1]');
  const polCarbonyl = countSubstructMatches(mol, RDKit, '[c]-[CX3](=[OX1])');
  const polCyano = countSubstructMatches(mol, RDKit, '[c]-[CX2]#[NX1]');
  const pol = polHet + polCarbonyl + polCyano;

  // AMP: amphoteric zwitterionic group (alpha-amino acid excluding amides/lactams, o/m/p-aminobenzoic acid, pyridinecarboxylic acid)
  const hasAlphaAminoAcid =
    countSubstructMatches(
      mol,
      RDKit,
      '[NX3,NX4+;!$(NC=[O,S]);!$(NS=O);!$(Nc)]-[CX4]-[CX3](=[OX1])[OX2H1,OX1-]'
    ) > 0;
  const hasAminobenzoicAcid =
    countSubstructMatches(mol, RDKit, '[NX3H2,NX3H1;!$(NC=O)]-c1ccccc1[CX3](=[OX1])[OX2H1,OX1-]') > 0 ||
    countSubstructMatches(mol, RDKit, '[NX3H2,NX3H1;!$(NC=O)]-c1cc([CX3](=[OX1])[OX2H1,OX1-])ccc1') > 0 ||
    countSubstructMatches(mol, RDKit, '[NX3H2,NX3H1;!$(NC=O)]-c1ccc([CX3](=[OX1])[OX2H1,OX1-])cc1') > 0;
  const hasPyridineCarboxylicAcid =
    countSubstructMatches(mol, RDKit, '[nX2]1[c][c][c][c][c]1-[CX3](=[OX1])[OX2H1,OX1-]') > 0 ||
    countSubstructMatches(mol, RDKit, '[nX2]1[c][c]([CX3](=[OX1])[OX2H1,OX1-])[c][c][c]1') > 0 ||
    countSubstructMatches(mol, RDKit, '[nX2]1[c][c][c]([CX3](=[OX1])[OX2H1,OX1-])[c][c]1') > 0;
  const amp = hasAlphaAminoAcid || hasAminobenzoicAcid || hasPyridineCarboxylicAcid ? 1 : 0;

  // ALK: alkane, alkene, cycloalkane hydrocarbon (only C and H, no aromatic rings)
  const alk = nHet === 0 && (desc.NumAromaticRings || 0) === 0 ? 1 : 0;

  // RNG: presence of ring structure other than benzene (aliphatic or heteroaromatic rings)
  const rng = (desc.NumAliphaticRings || 0) > 0 || (desc.NumAromaticHeterocycles || 0) > 0 ? 1 : 0;

  // QN: quaternary nitrogen
  const qn = countSubstructMatches(mol, RDKit, '[NX4+;H0]') > 0 ? 1 : 0;

  // NO2: nitro groups
  const no2 = countSubstructMatches(mol, RDKit, '[$([NX3](=O)=O),$([NX3+](=O)[O-])]');

  // NCS: isothiocyanate or thiocyanate
  const ncs =
    countSubstructMatches(mol, RDKit, '[NX2]=[CX2]=[SX1]') +
    countSubstructMatches(mol, RDKit, '[SX2][CX1]#[NX1]');

  // BLM: beta-lactam ring
  const blm = countSubstructMatches(mol, RDKit, '[#6r4](=[OX1])1[#6r4][#6r4][#7r4]1') > 0 ? 1 : 0;

  const mlogp =
    -1.041 +
    1.244 * Math.pow(Math.max(0, cx), 0.6) -
    1.017 * Math.pow(Math.max(0, no), 0.9) +
    0.406 * prx -
    0.145 * Math.pow(Math.max(0, ub), 0.8) +
    0.511 * hb +
    0.268 * pol -
    2.215 * amp +
    0.912 * alk -
    0.392 * rng -
    3.684 * qn +
    0.474 * no2 +
    1.582 * ncs +
    0.773 * blm;

  return Number(mlogp.toFixed(2));
}

/**
 * Mannhold LogP (Mannhold et al., J. Pharm. Sci. 2009, 98(3), 861-893)
 * Equation: LogP = 1.46 + 0.11 * NC - 0.11 * NHET
 */
export function computeMannholdLogP(molJson: any): number {
  const atoms = molJson.molecules?.[0]?.atoms || [];
  let nC = 0;
  let nHet = 0;
  for (const a of atoms) {
    const z = a.z !== undefined ? a.z : 6;
    if (z === 6) nC++;
    else if (z !== 1) nHet++;
  }
  return Number((1.46 + 0.11 * nC - 0.11 * nHet).toFixed(2));
}

export function computeAllLipophilicity(
  mol: any,
  RDKit: any,
  desc: any,
  molJson: any,
  hasInorganicOrMetal: boolean
): LipophilicityAuditResult {
  const wlogp = Number(desc.CrippenClogP.toFixed(2));
  const mlogp = computeMoriguchiLogP(mol, RDKit, desc, molJson);
  const mannhold = computeMannholdLogP(molJson);

  const computedVals = [wlogp, mlogp, mannhold];
  const mean = computedVals.reduce((acc, v) => acc + v, 0) / computedVals.length;
  const variance =
    computedVals.reduce((acc, v) => acc + Math.pow(v - mean, 2), 0) / computedVals.length;
  const sd = Math.sqrt(variance);

  const domainCaveat = hasInorganicOrMetal
    ? 'Outside organic training domain (contains inorganic/metallic atoms); atomic parameters may not be parameterized.'
    : '2D neutral/protonation-state estimate; experimental shake-flask/HPLC measurement required for ionized species.';

  const models: LipophilicityModelEntry[] = [
    {
      key: 'wlogp',
      label: 'Log Po/w (WLOGP)',
      value: wlogp,
      status: 'computed',
      model: 'Wildman-Crippen Atomic Contribution (68 atom types)',
      reference: 'Wildman & Crippen (1999), J. Chem. Inf. Comput. Sci. 39, 868-873',
      limitations: domainCaveat
    },
    {
      key: 'mlogp',
      label: 'Log Po/w (MLOGP)',
      value: mlogp,
      status: 'computed',
      model: 'Moriguchi 13-Parameter Topological Method',
      reference: 'Moriguchi et al. (1992, 1994), Chem. Pharm. Bull. 40, 127-130',
      limitations: domainCaveat
    },
    {
      key: 'mannhold',
      label: 'Log Po/w (Mannhold)',
      value: mannhold,
      status: 'computed',
      model: 'Mannhold Carbon/Heteroatom Linear Equation (1.46 + 0.11*NC - 0.11*NHet)',
      reference: 'Mannhold et al. (2009), J. Pharm. Sci. 98(3), 861-893',
      limitations: 'Simple topological count descriptor; does not distinguish branching or polar surface shielding.'
    },
    {
      key: 'ilogp',
      label: 'Log Po/w (iLOGP)',
      value: null,
      status: 'unavailable',
      model: 'Implicit GB/SA Solvation Free Energy (Unavailable in 2D WASM)',
      reference: 'Daina et al. (2014), J. Chem. Inf. Model. 54, 3284-3301',
      limitations: 'Requires 3D force-field Generalized Born/Surface Area solvation simulation (CHARMM/OpenMM).'
    },
    {
      key: 'xlogp3',
      label: 'Log Po/w (XLOGP3)',
      value: null,
      status: 'unavailable',
      model: 'Additive + Reference Similarity DB Method (Unavailable)',
      reference: 'Cheng et al. (2007), J. Chem. Inf. Model. 47, 2140-2148',
      limitations: 'Requires the 8,199-compound XLOGP3 reference similarity database.'
    },
    {
      key: 'silicos_it',
      label: 'Log Po/w (SILICOS-IT)',
      value: null,
      status: 'unavailable',
      model: 'Hybrid Fragmental/Topological Descriptor Engine (Unavailable)',
      reference: 'Silicos-IT / Filter-it Open-Source C++ Engine',
      limitations: 'Requires Silicos-IT 528-fragment parameterization not bundled in RDKit WASM.'
    }
  ];

  return {
    wlogp,
    mlogp,
    mannhold_logp: mannhold,
    ilogp: null,
    xlogp3: null,
    silicos_it: null,
    consensus_logp: Number(mean.toFixed(2)),
    consensus_sd: Number(sd.toFixed(2)),
    computed_count: computedVals.length,
    models
  };
}
