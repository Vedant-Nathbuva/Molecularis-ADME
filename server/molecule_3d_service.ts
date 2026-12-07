/**
 * MOLECULARIS 3D Molecular Graph, SDF/MOL Parser, Functional Group Detector,
 * and MMFF94s Geometry Optimization Service (RDKit WASM + OpenChemLib).
 */

import { createRequire } from 'module';
import { getRDKitInstance } from './rdkit_engine.ts';
import { KNOWN_COMPOUNDS, ORGANIC_MEDICINAL_ELEMENTS, PERIODIC_TABLE } from './chemistry_constants.ts';
import type {
  Atom3D,
  Bond3D,
  FunctionalGroupHit,
  GeometrySourceType,
  MolecularProfileData,
} from '../src/types.ts';

const require = createRequire(import.meta.url);
const OCL = require('openchemlib');
if (OCL?.Resources?.registerFromNodejs) {
  OCL.Resources.registerFromNodejs();
}

const MMFF94_SUPPORTED_ELEMENTS = new Set([
  'H', 'C', 'N', 'O', 'S', 'P', 'F', 'Cl', 'Br', 'I', 'B',
]);

interface FunctionalGroupPattern {
  id: string;
  name: string;
  category: string;
  smarts: string;
  description: string;
}

const FUNCTIONAL_GROUP_PATTERNS: FunctionalGroupPattern[] = [
  {
    id: 'carboxylic_acid',
    name: 'Carboxylic Acid',
    category: 'Acidic / Ionizable',
    smarts: '[CX3](=O)[OX2H1,OX1-]',
    description: 'Ionizable acidic group (pKa ~3–5); increases polarity/PSA and favors CYP2C9 or anionic OATP interactions.',
  },
  {
    id: 'ester',
    name: 'Ester',
    category: 'Carbonyl',
    smarts: '[CX3](=O)[OX2H0][#6]',
    description: 'H-bond acceptor linker susceptible to plasma/hepatic esterase hydrolysis (common prodrug motif).',
  },
  {
    id: 'amide',
    name: 'Amide',
    category: 'Carbonyl / Peptide',
    smarts: '[CX3](=[OX1])[NX3;!$([N][S]=O)]',
    description: 'Planar H-bond donor/acceptor linker with restricted C–N bond rotation and high metabolic stability.',
  },
  {
    id: 'sulfonamide',
    name: 'Sulfonamide',
    category: 'Sulfur / Polar',
    smarts: '[SX4](=[OX1])(=[OX1])[NX3]',
    description: 'Polar tetrahedral H-bond pharmacophore contributing significant polar surface area and potential carbonic anhydrase / CYP2C9 binding.',
  },
  {
    id: 'sulfone_sulfoxide',
    name: 'Sulfone / Sulfoxide',
    category: 'Sulfur / Polar',
    smarts: '[$([SX4](=[OX1])(=[OX1])([#6])[#6]),$([SX3](=[OX1])([#6])[#6])]',
    description: 'Strongly polar S=O acceptor motif modulating solubility and CYP-mediated redox metabolism.',
  },
  {
    id: 'phenol',
    name: 'Phenol',
    category: 'Hydroxyl / Aromatic',
    smarts: '[OX2H1][c]',
    description: 'Weakly acidic aromatic hydroxyl H-bond donor/acceptor; primary site for Phase II glucuronidation/sulfation.',
  },
  {
    id: 'alcohol',
    name: 'Aliphatic Hydroxyl',
    category: 'Hydroxyl',
    smarts: '[OX2H1][CX4]',
    description: 'Hydrogen-bond donor and acceptor improving aqueous solubility; potential site for oxidation or conjugation.',
  },
  {
    id: 'ketone',
    name: 'Ketone',
    category: 'Carbonyl',
    smarts: '[CX3](=[OX1])([#6])[#6]',
    description: 'Hydrogen-bond acceptor carbonyl; susceptible to enzymatic carbonyl reduction.',
  },
  {
    id: 'aldehyde',
    name: 'Aldehyde',
    category: 'Reactive Carbonyl',
    smarts: '[CX3H1](=[OX1])[#6]',
    description: 'Electrophilic carbonyl capable of reversible Schiff-base formation with biological amines.',
  },
  {
    id: 'ether',
    name: 'Ether',
    category: 'Oxygen Linker',
    smarts: '[OD2]([#6;!$(C=O)])[#6;!$(C=O)]',
    description: 'Modest H-bond acceptor modulating lipophilicity and conformational flexibility; susceptible to O-dealkylation.',
  },
  {
    id: 'aliphatic_amine',
    name: 'Aliphatic Amine',
    category: 'Basic Nitrogen',
    smarts: '[NX3,NX4+;!$(NC=[O,S]);!$(Nc);!$(NS=O);!$(NP=O);!$(N=C);!$(N[O,N])]',
    description: 'Protonatable basic center at physiological pH; drives volume of distribution, hERG/CYP2D6 affinity, and P-gp recognition.',
  },
  {
    id: 'aromatic_amine',
    name: 'Aniline / Aromatic Amine',
    category: 'Polar Aromatic',
    smarts: '[NX3;!$(NC=O);!$(NS=O)][c]',
    description: 'Resonance-attenuated basicity H-bond donor/acceptor; watch for N-hydroxylation/acetylation metabolism.',
  },
  {
    id: 'aryl_halide',
    name: 'Aryl Halide',
    category: 'Halogen',
    smarts: '[c][F,Cl,Br,I]',
    description: 'Metabolically blocks CYP oxidative hydroxylation at aryl positions and increases lipophilicity.',
  },
  {
    id: 'trifluoromethyl',
    name: 'Trifluoromethyl (-CF3)',
    category: 'Fluorinated',
    smarts: '[CX4](F)(F)F',
    description: 'Strongly electron-withdrawing, lipophilic metabolic blocker lowering adjacent amine/acid pKa.',
  },
  {
    id: 'nitro',
    name: 'Nitro Group',
    category: 'Polar / Alert',
    smarts: '[$([NX3](=O)=O),$([NX3+](=O)[O-])]',
    description: 'Strongly electron-withdrawing group associated with nitroreductase mutagenicity alerts.',
  },
  {
    id: 'nitrile',
    name: 'Nitrile (-C≡N)',
    category: 'Polar Linear',
    smarts: '[CX2]#[NX1]',
    description: 'Compact linear polar H-bond acceptor lowering LogP with minimal molecular weight penalty.',
  },
  {
    id: 'heteroaromatic_ring',
    name: 'Heteroaromatic Ring',
    category: 'Aromatic Heterocycle',
    smarts: '[a;!c]',
    description: 'Aromatic ring containing N/O/S heteroatoms; influences polarity, hinge H-bonding, and potential CYP heme coordination.',
  },
  {
    id: 'aromatic_ring',
    name: 'Aromatic Carbon Core',
    category: 'Aromatic / Hydrophobic',
    smarts: 'c1ccccc1',
    description: 'Planar π-conjugated benzene ring driving hydrophobic interactions, π-stacking, and reduced Fsp3.',
  },
];

export function detectFunctionalGroups(rdkitMol: any, RDKit: any): FunctionalGroupHit[] {
  const hits: FunctionalGroupHit[] = [];

  for (const pat of FUNCTIONAL_GROUP_PATTERNS) {
    const q = RDKit.get_qmol(pat.smarts);
    if (!q) continue;
    try {
      const raw = rdkitMol.get_substruct_matches(q);
      if (!raw || raw === '[]' || raw === 'null') continue;
      const parsed = JSON.parse(raw);
      const matches = Array.isArray(parsed) ? parsed : [parsed];
      const atomSet = new Set<number>();
      const bondSet = new Set<number>();
      for (const m of matches) {
        if (Array.isArray(m?.atoms)) {
          for (const a of m.atoms) {
            if (typeof a === 'number') atomSet.add(a);
          }
        }
        if (Array.isArray(m?.bonds)) {
          for (const b of m.bonds) {
            if (typeof b === 'number') bondSet.add(b);
          }
        }
      }
      if (atomSet.size > 0) {
        hits.push({
          id: pat.id,
          name: matches.length > 1 ? `${pat.name} (×${matches.length})` : pat.name,
          category: pat.category,
          atomIndices: Array.from(atomSet).sort((a, b) => a - b),
          bondIndices: Array.from(bondSet).sort((a, b) => a - b),
          description: pat.description,
        });
      }
    } catch {
      // ignore invalid match parsing
    } finally {
      q.delete();
    }
  }

  return hits;
}

function centerAtoms3D(atoms: Atom3D[]): Atom3D[] {
  if (atoms.length === 0) return atoms;
  let sx = 0;
  let sy = 0;
  let sz = 0;
  for (const a of atoms) {
    sx += a.x;
    sy += a.y;
    sz += a.z;
  }
  const cx = sx / atoms.length;
  const cy = sy / atoms.length;
  const cz = sz / atoms.length;
  return atoms.map((a) => ({
    ...a,
    x: Number((a.x - cx).toFixed(4)),
    y: Number((a.y - cy).toFixed(4)),
    z: Number((a.z - cz).toFixed(4)),
  }));
}

function formatFloat10(val: number): string {
  const safe = Number.isFinite(val) ? val : 0;
  return safe.toFixed(4).padStart(10, ' ');
}

function formatInt3(val: number): string {
  return String(Math.round(val)).padStart(3, ' ');
}

export function atomsBondsToMolfileV2000(
  atoms: Atom3D[],
  bonds: Bond3D[],
  title = 'MOLECULARIS_3D'
): string {
  const cleanTitle = (title || 'MOLECULARIS_3D').slice(0, 72);
  const lines: string[] = [
    cleanTitle,
    '  MOLECULARIS 3D Workspace',
    '',
    `${formatInt3(atoms.length)}${formatInt3(bonds.length)}  0  0  0  0  0  0  0  0999 V2000`,
  ];

  const idToIndex = new Map<number, number>();
  atoms.forEach((atom, idx) => {
    idToIndex.set(atom.id, idx + 1);
    const sym = (atom.element || 'C').slice(0, 3).padEnd(3, ' ');
    let chgCode = 0;
    if (atom.formalCharge === 3) chgCode = 1;
    else if (atom.formalCharge === 2) chgCode = 2;
    else if (atom.formalCharge === 1) chgCode = 3;
    else if (atom.formalCharge === -1) chgCode = 5;
    else if (atom.formalCharge === -2) chgCode = 6;
    else if (atom.formalCharge === -3) chgCode = 7;

    lines.push(
      `${formatFloat10(atom.x)}${formatFloat10(atom.y)}${formatFloat10(atom.z)} ${sym} 0${formatInt3(chgCode)}  0  0  0  0  0  0  0  0  0  0`
    );
  });

  for (const bond of bonds) {
    const idxA = idToIndex.get(bond.a);
    const idxB = idToIndex.get(bond.b);
    if (!idxA || !idxB) continue;
    const order = bond.order === 2 ? 2 : bond.order === 3 ? 3 : 1;
    lines.push(`${formatInt3(idxA)}${formatInt3(idxB)}${formatInt3(order)}  0  0  0  0`);
  }

  const charged = atoms
    .map((a, idx) => ({ idx: idx + 1, chg: a.formalCharge }))
    .filter((c) => c.chg !== 0);
  if (charged.length > 0) {
    for (let i = 0; i < charged.length; i += 8) {
      const chunk = charged.slice(i, i + 8);
      const pairs = chunk.map((c) => ` ${formatInt3(c.idx)} ${formatInt3(c.chg)}`).join('');
      lines.push(`M  CHG${formatInt3(chunk.length)}${pairs}`);
    }
  }

  lines.push('M  END');
  return lines.join('\n') + '\n';
}

function extractOclGraph(oclMol: any): { atoms: Atom3D[]; bonds: Bond3D[]; hasNonZeroZ: boolean } {
  oclMol.ensureHelperArrays(OCL.Molecule.cHelperNeighbours);
  const nAtoms = oclMol.getAllAtoms();
  const nBonds = oclMol.getAllBonds();

  const atoms: Atom3D[] = [];
  let maxAbsZ = 0;
  for (let i = 0; i < nAtoms; i++) {
    const z = oclMol.getAtomZ(i) || 0;
    maxAbsZ = Math.max(maxAbsZ, Math.abs(z));
    atoms.push({
      id: i,
      element: oclMol.getAtomLabel(i) || 'C',
      x: Number((oclMol.getAtomX(i) || 0).toFixed(4)),
      y: Number((oclMol.getAtomY(i) || 0).toFixed(4)),
      z: Number(z.toFixed(4)),
      formalCharge: oclMol.getAtomCharge(i) || 0,
      implicitHs: oclMol.getImplicitHydrogens ? (oclMol.getImplicitHydrogens(i) || 0) : 0,
      isAromatic: oclMol.isAromaticAtom ? Boolean(oclMol.isAromaticAtom(i)) : false,
    });
  }

  const bonds: Bond3D[] = [];
  for (let b = 0; b < nBonds; b++) {
    const rawOrder = oclMol.getBondOrder(b);
    const order: 1 | 2 | 3 = rawOrder === 2 ? 2 : rawOrder === 3 ? 3 : 1;
    bonds.push({
      id: b,
      a: oclMol.getBondAtom(0, b),
      b: oclMol.getBondAtom(1, b),
      order,
      isAromatic: oclMol.isAromaticBond ? Boolean(oclMol.isAromaticBond(b)) : false,
    });
  }

  return { atoms: centerAtoms3D(atoms), bonds, hasNonZeroZ: maxAbsZ > 1e-3 };
}

function generateConformer3DWithOCL(oclMol: any): { oclMol3D: any; usedFallback2D: boolean } {
  try {
    const gen = new OCL.ConformerGenerator(1);
    gen.initializeConformers(oclMol);
    const conf = gen.getNextConformerAsMolecule(oclMol);
    if (conf && conf.getAllAtoms() > 0) {
      return { oclMol3D: conf, usedFallback2D: false };
    }
  } catch {
    // Fallback below if OpenChemLib conformer generator fails on exotic scaffold
  }

  const copy = oclMol.getCompactCopy();
  try {
    copy.ensureHelperArrays(OCL.Molecule.cHelperCoords);
  } catch {
    // keep coordinates as is
  }
  return { oclMol3D: copy, usedFallback2D: true };
}

function buildFormulaFromRdkitJson(molJson: any): {
  formula: string;
  netCharge: number;
  inorganicElements: string[];
  hasInorganicAtoms: boolean;
  hasRadicals: boolean;
} {
  const atoms = molJson.molecules?.[0]?.atoms || [];
  const counts: Record<string, number> = {};
  let netCharge = 0;
  let hasRadicals = false;
  const inorganicSet = new Set<string>();

  for (const atom of atoms) {
    const z = atom.z !== undefined ? atom.z : 6;
    const sym = PERIODIC_TABLE[z] || `E${z}`;
    if (z === 1) {
      counts['H'] = (counts['H'] || 0) + 1;
    } else {
      counts[sym] = (counts[sym] || 0) + 1;
    }
    const impHs = atom.impHs || 0;
    if (impHs > 0) {
      counts['H'] = (counts['H'] || 0) + impHs;
    }
    if (atom.chg) netCharge += atom.chg;
    if (atom.nRad && atom.nRad > 0) hasRadicals = true;
    if (!ORGANIC_MEDICINAL_ELEMENTS.has(sym)) {
      inorganicSet.add(sym);
    }
  }

  let formula = '';
  if (counts['C']) {
    formula += `C${counts['C'] > 1 ? counts['C'] : ''}`;
    delete counts['C'];
  }
  if (counts['H']) {
    formula += `H${counts['H'] > 1 ? counts['H'] : ''}`;
    delete counts['H'];
  }
  for (const sym of Object.keys(counts).sort()) {
    formula += `${sym}${counts[sym] > 1 ? counts[sym] : ''}`;
  }
  if (netCharge !== 0) {
    const absChg = Math.abs(netCharge);
    const sign = netCharge > 0 ? '+' : '-';
    formula += absChg === 1 ? sign : `${absChg}${sign}`;
  }

  return {
    formula: formula || 'Unknown',
    netCharge,
    inorganicElements: Array.from(inorganicSet),
    hasInorganicAtoms: inorganicSet.size > 0,
    hasRadicals,
  };
}

function buildProfileFromGraphAndMolblock(
  rdkitMol: any,
  RDKit: any,
  atoms3d: Atom3D[],
  bonds3d: Bond3D[],
  molblock3d: string,
  compoundName: string,
  geometrySource: GeometrySourceType,
  extra?: {
    initialEnergyKcalMol?: number | null;
    minimizedEnergyKcalMol?: number | null;
    optimizationWarning?: string | null;
  }
): MolecularProfileData {
  let molNoH: any = null;
  try {
    const stripped = typeof rdkitMol.remove_hs === 'function' ? rdkitMol.remove_hs() : null;
    if (stripped) {
      const candidate = RDKit.get_mol(stripped);
      if (candidate && candidate.is_valid()) {
        molNoH = candidate;
      } else if (candidate) {
        candidate.delete();
      }
    }
  } catch {
    // fallback to rdkitMol below
  }
  const propMol = molNoH || rdkitMol;

  let canonicalSmiles = '';
  let desc: any = {};
  let molJson: any = {};
  let svg2d = '';
  let meta: ReturnType<typeof buildFormulaFromRdkitJson>;
  try {
    canonicalSmiles = propMol.get_smiles();
    desc = JSON.parse(propMol.get_descriptors());
    molJson = JSON.parse(propMol.get_json());
    meta = buildFormulaFromRdkitJson(molJson);
    svg2d = propMol.get_svg(320, 240);
  } finally {
    if (molNoH) molNoH.delete();
  }

  const functionalGroups = detectFunctionalGroups(rdkitMol, RDKit);

  const resolvedName =
    compoundName.trim() ||
    KNOWN_COMPOUNDS[canonicalSmiles] ||
    (canonicalSmiles.length > 26 ? `${canonicalSmiles.slice(0, 23)}...` : canonicalSmiles);

  const molblockWithTitle = molblock3d.trimEnd() + '\n';
  const sdf3d = `${molblockWithTitle}> <CANONICAL_SMILES>\n${canonicalSmiles}\n\n> <GEOMETRY_SOURCE>\n${geometrySource}\n\n$$$$\n`;

  const geometryDisclaimer =
    geometrySource === 'Imported 3D Coordinates (.mol/.sdf)'
      ? 'Coordinates preserved from user-supplied .mol/.sdf file. Verify independently whether your input file contains experimental X-ray/NMR or computational coordinates.'
      : geometrySource === 'MMFF94s Force-Field Minimized (Computed)'
      ? 'Computational MMFF94s vacuum force-field minimum — NOT an experimental X-ray crystal or NMR solution structure.'
      : geometrySource === 'Interactive 3D Workspace Edit'
      ? 'Interactive 3D construction/edited geometry — run MMFF94s optimization to relax bond lengths and conformational strain.'
      : 'Computed 3D conformer generated via OpenChemLib (MMFF/torsion rules) — NOT an experimental X-ray crystal or NMR structure.';

  return {
    compoundName: resolvedName,
    canonicalSmiles,
    formula: meta.formula,
    molecularWeight: Number((desc.amw || 0).toFixed(2)),
    exactMass: Number((desc.exactmw || 0).toFixed(4)),
    atomCount: atoms3d.length,
    heavyAtomCount: desc.NumHeavyAtoms || atoms3d.filter((a) => a.element !== 'H').length,
    bondCount: bonds3d.length,
    formalCharge: meta.netCharge,
    tpsa: Number((desc.tpsa || 0).toFixed(2)),
    wlogp: Number((desc.CrippenClogP || 0).toFixed(2)),
    hbd: desc.lipinskiHBD ?? 0,
    hba: desc.lipinskiHBA ?? 0,
    rotatableBonds: desc.NumRotatableBonds ?? 0,
    ringCount: desc.NumRings ?? 0,
    aromaticRingCount: desc.NumAromaticRings ?? 0,
    fractionCsp3: Number((desc.FractionCSP3 || 0).toFixed(2)),
    functionalGroups,
    atoms3d,
    bonds3d,
    molblock3d: molblockWithTitle,
    sdf3d,
    svg2d,
    hasInorganicAtoms: meta.hasInorganicAtoms,
    inorganicElements: meta.inorganicElements,
    hasRadicals: meta.hasRadicals,
    geometrySource,
    geometryDisclaimer,
    initialEnergyKcalMol: extra?.initialEnergyKcalMol ?? null,
    minimizedEnergyKcalMol: extra?.minimizedEnergyKcalMol ?? null,
    optimizationWarning: extra?.optimizationWarning ?? null,
  };
}

function splitSdfRecords(rawText: string): Array<{ molblock: string; name: string }> {
  const normalized = rawText.replace(/\r\n/g, '\n');
  const chunks = normalized
    .split(/\$\$\$\$/)
    .map((c) => c.trimStart())
    .filter((c) => c.includes('M  END'));

  if (chunks.length === 0 && normalized.includes('M  END')) {
    chunks.push(normalized);
  }

  return chunks.map((chunk, idx) => {
    const endIdx = chunk.indexOf('M  END');
    const molblock = chunk.slice(0, endIdx + 'M  END'.length) + '\n';
    const firstLine = chunk.split('\n')[0]?.trim() || '';
    const nameMatch = chunk.match(/>\s*<(?:NAME|COMPOUND_NAME|TITLE|ID|GENERIC_NAME)>\s*\n([^\n]+)/i);
    const name = nameMatch?.[1]?.trim() || firstLine || `Imported_${idx + 1}`;
    return { molblock, name };
  });
}

export async function parseInputTo3DProfile(params: {
  smiles?: string;
  molOrSdf?: string;
  name?: string;
}): Promise<{
  profile: MolecularProfileData;
  importedEntries?: Array<{ name: string; smiles: string }>;
}> {
  const RDKit = await getRDKitInstance();
  const requestedName = (params.name || '').trim();

  // Case 1: .mol or .sdf file import
  if (params.molOrSdf && params.molOrSdf.trim()) {
    const records = splitSdfRecords(params.molOrSdf);
    if (records.length === 0) {
      throw new Error('Could not find a valid MDL MOL/SDF structure block (missing M  END terminator).');
    }

    const importedEntries: Array<{ name: string; smiles: string }> = [];
    for (const rec of records.slice(0, 100)) {
      const m = RDKit.get_mol(rec.molblock);
      if (m && m.is_valid()) {
        importedEntries.push({ name: rec.name, smiles: m.get_smiles() });
        m.delete();
      } else if (m) {
        m.delete();
      }
    }

    const first = records[0];
    let oclMol: any;
    try {
      oclMol = OCL.Molecule.fromMolfile(first.molblock);
    } catch (err: any) {
      throw new Error(`Invalid MOL/SDF geometry block: ${err?.message || 'parse failed'}`);
    }

    const extracted = extractOclGraph(oclMol);
    let finalAtoms = extracted.atoms;
    let finalBonds = extracted.bonds;
    let finalMolblock = first.molblock;
    let source: GeometrySourceType = 'Imported 3D Coordinates (.mol/.sdf)';
    let optWarn: string | null = null;

    if (!extracted.hasNonZeroZ) {
      const { oclMol3D, usedFallback2D } = generateConformer3DWithOCL(oclMol);
      const genExtracted = extractOclGraph(oclMol3D);
      finalAtoms = genExtracted.atoms;
      finalBonds = genExtracted.bonds;
      finalMolblock = atomsBondsToMolfileV2000(finalAtoms, finalBonds, first.name);
      source = 'Computed 3D Conformer (OpenChemLib)';
      if (usedFallback2D) {
        optWarn = 'Input .mol/.sdf had flat 2D coordinates and 3D conformer generation fell back to planar coordinates.';
      }
    } else {
      finalMolblock = atomsBondsToMolfileV2000(finalAtoms, finalBonds, first.name);
    }

    const rdkitMol = RDKit.get_mol(finalMolblock);
    if (!rdkitMol || !rdkitMol.is_valid()) {
      if (rdkitMol) rdkitMol.delete();
      throw new Error('RDKit could not sanitize the imported MOL/SDF molecular graph.');
    }

    try {
      const profile = buildProfileFromGraphAndMolblock(
        rdkitMol,
        RDKit,
        finalAtoms,
        finalBonds,
        finalMolblock,
        requestedName || first.name,
        source,
        { optimizationWarning: optWarn }
      );
      return { profile, importedEntries };
    } finally {
      rdkitMol.delete();
    }
  }

  // Case 2: SMILES string input
  const rawSmiles = (params.smiles || '').trim();
  if (!rawSmiles) {
    throw new Error('Please provide a SMILES string or a .mol/.sdf file.');
  }

  const rdkitSeed = RDKit.get_mol(rawSmiles);
  if (!rdkitSeed || !rdkitSeed.is_valid()) {
    if (rdkitSeed) rdkitSeed.delete();
    throw new Error(`Invalid SMILES string: '${rawSmiles}' could not be parsed by RDKit.`);
  }

  const canonical = rdkitSeed.get_smiles();
  rdkitSeed.delete();

  let oclMol: any;
  try {
    oclMol = OCL.Molecule.fromSmiles(canonical);
  } catch (err: any) {
    throw new Error(`3D builder could not initialize SMILES '${canonical}': ${err?.message || 'parse failed'}`);
  }

  const { oclMol3D, usedFallback2D } = generateConformer3DWithOCL(oclMol);
  const { atoms, bonds } = extractOclGraph(oclMol3D);
  const title = requestedName || KNOWN_COMPOUNDS[canonical] || KNOWN_COMPOUNDS[rawSmiles] || canonical;
  const molblock3d = atomsBondsToMolfileV2000(atoms, bonds, title);

  const rdkitMol = RDKit.get_mol(molblock3d);
  if (!rdkitMol || !rdkitMol.is_valid()) {
    if (rdkitMol) rdkitMol.delete();
    throw new Error(`RDKit validation failed for 3D structure of '${canonical}'.`);
  }

  try {
    const profile = buildProfileFromGraphAndMolblock(
      rdkitMol,
      RDKit,
      atoms,
      bonds,
      molblock3d,
      requestedName || KNOWN_COMPOUNDS[canonical] || KNOWN_COMPOUNDS[rawSmiles] || '',
      'Computed 3D Conformer (OpenChemLib)',
      {
        optimizationWarning: usedFallback2D
          ? '3D conformer generator could not construct full 3D torsions for this scaffold; coordinates remain approximate.'
          : null,
      }
    );
    return { profile };
  } finally {
    rdkitMol.delete();
  }
}

export async function analyzeEdited3DGraph(params: {
  atoms: Atom3D[];
  bonds: Bond3D[];
  name?: string;
}): Promise<MolecularProfileData> {
  if (!Array.isArray(params.atoms) || params.atoms.length === 0) {
    throw new Error('3D workspace contains no atoms.');
  }

  const RDKit = await getRDKitInstance();
  const centeredAtoms = centerAtoms3D(params.atoms);
  const molblock3d = atomsBondsToMolfileV2000(centeredAtoms, params.bonds || [], params.name || 'Workspace_Molecule');

  const rdkitMol = RDKit.get_mol(molblock3d);
  if (!rdkitMol || !rdkitMol.is_valid()) {
    if (rdkitMol) rdkitMol.delete();
    throw new Error('Current 3D atomic connectivity/valence cannot be sanitized into a valid chemical structure.');
  }

  try {
    return buildProfileFromGraphAndMolblock(
      rdkitMol,
      RDKit,
      centeredAtoms,
      params.bonds || [],
      molblock3d,
      params.name || '',
      'Interactive 3D Workspace Edit'
    );
  } finally {
    rdkitMol.delete();
  }
}

export async function optimize3DGeometryMMFF94(params: {
  atoms?: Atom3D[];
  bonds?: Bond3D[];
  smiles?: string;
  name?: string;
}): Promise<MolecularProfileData> {
  const RDKit = await getRDKitInstance();

  let workingMolblock = '';
  if (Array.isArray(params.atoms) && params.atoms.length > 0) {
    workingMolblock = atomsBondsToMolfileV2000(params.atoms, params.bonds || [], params.name || 'Workspace_Molecule');
  } else if (params.smiles && params.smiles.trim()) {
    const parsed = await parseInputTo3DProfile({ smiles: params.smiles, name: params.name });
    workingMolblock = parsed.profile.molblock3d;
  } else {
    throw new Error('No molecular structure provided for MMFF94s geometry optimization.');
  }

  // Validate chemistry & check unsupported elements/radicals BEFORE calling MMFF94
  const checkMol = RDKit.get_mol(workingMolblock);
  if (!checkMol || !checkMol.is_valid()) {
    if (checkMol) checkMol.delete();
    throw new Error('Cannot optimize invalid valence/connectivity. Fix valence errors in the 3D editor first.');
  }

  try {
    const molJson = JSON.parse(checkMol.get_json());
    const meta = buildFormulaFromRdkitJson(molJson);

    const unsupported = Array.from(
      new Set(
        (molJson.molecules?.[0]?.atoms || [])
          .map((a: any) => PERIODIC_TABLE[a.z ?? 6] || `E${a.z}`)
          .filter((el: string) => !MMFF94_SUPPORTED_ELEMENTS.has(el))
      )
    );

    if (unsupported.length > 0) {
      throw new Error(
        `MMFF94s geometry optimization is not supported for element(s): ${unsupported.join(', ')}. MMFF94s is parameterized only for closed-shell organic/medicinal molecules (C, H, N, O, S, P, F, Cl, Br, I, B).`
      );
    }
    if (meta.hasRadicals) {
      throw new Error(
        'MMFF94s force-field optimization does not support open-shell radicals with unpaired electrons.'
      );
    }

    // Check disconnected fragments — warn or handle gracefully
    const canonical = checkMol.get_smiles();
    if (canonical.includes('.')) {
      throw new Error(
        'MMFF94s optimization requires a single connected molecule. Remove disconnected fragments or bond them before minimizing.'
      );
    }
  } finally {
    checkMol.delete();
  }

  let oclMol: any;
  try {
    oclMol = OCL.Molecule.fromMolfile(workingMolblock);
  } catch (err: any) {
    throw new Error(`Failed to initialize OpenChemLib molecule for MMFF94s: ${err?.message || 'invalid molfile'}`);
  }

  // Verify every heavy atom has explicit hydrogens already in 3D; if missing, initialize conformer hydrogens cleanly
  oclMol.ensureHelperArrays(OCL.Molecule.cHelperNeighbours);
  let hasMissingImplicitH = false;
  for (let i = 0; i < oclMol.getAtoms(); i++) {
    if ((oclMol.getImplicitHydrogens?.(i) || 0) > 0) {
      hasMissingImplicitH = true;
      break;
    }
  }
  if (hasMissingImplicitH) {
    // Generate full explicit-H conformer coordinates when bare heavy atoms lack 3D hydrogens
    const { oclMol3D } = generateConformer3DWithOCL(oclMol);
    oclMol = oclMol3D;
  }

  let initialEnergy = 0;
  let minimizedEnergy = 0;
  try {
    const ff = new OCL.ForceFieldMMFF94(oclMol, 'MMFF94s');
    initialEnergy = Number(ff.getTotalEnergy().toFixed(2));
    const status = ff.minimise();
    minimizedEnergy = Number(ff.getTotalEnergy().toFixed(2));
    if (typeof status === 'number' && status !== 0 && !Number.isFinite(minimizedEnergy)) {
      throw new Error(`MMFF94s minimizer returned non-convergent status code ${status}.`);
    }
  } catch (err: any) {
    throw new Error(`MMFF94s force-field optimization failed: ${err?.message || 'unsupported atom typing or valence'}`);
  }

  const { atoms, bonds } = extractOclGraph(oclMol);
  const molblock3d = atomsBondsToMolfileV2000(atoms, bonds, params.name || 'MMFF94s_Optimized');

  const rdkitMol = RDKit.get_mol(molblock3d);
  if (!rdkitMol || !rdkitMol.is_valid()) {
    if (rdkitMol) rdkitMol.delete();
    throw new Error('Post-optimization structure verification failed in RDKit.');
  }

  try {
    return buildProfileFromGraphAndMolblock(
      rdkitMol,
      RDKit,
      atoms,
      bonds,
      molblock3d,
      params.name || '',
      'MMFF94s Force-Field Minimized (Computed)',
      {
        initialEnergyKcalMol: initialEnergy,
        minimizedEnergyKcalMol: minimizedEnergy,
      }
    );
  } finally {
    rdkitMol.delete();
  }
}
