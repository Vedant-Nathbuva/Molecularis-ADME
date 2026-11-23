/**
 * RDKit WASM Feature Extraction, Salt-Stripping Standardization & Bemis-Murcko Scaffold Engine
 * Independent from ADME endpoints so QSAR screening stays modular and decoupled.
 */

import { getRDKitInstance } from '../rdkit_engine.ts';
import { ORGANIC_MEDICINAL_ELEMENTS, PERIODIC_TABLE } from '../chemistry_constants.ts';
import { packBitsToUint32 } from './ml_core.ts';
import type { QsarMoleculeDescriptors } from './types.ts';

export const QSAR_CONTINUOUS_DESCRIPTOR_NAMES = [
  'exactmw',
  'amw',
  'CrippenClogP',
  'CrippenMR',
  'tpsa',
  'labuteASA',
  'FractionCSP3',
  'NumRotatableBonds',
  'NumHBD',
  'NumHBA',
  'lipinskiHBA',
  'lipinskiHBD',
  'NumHeavyAtoms',
  'NumHeteroatoms',
  'NumAmideBonds',
  'NumRings',
  'NumAromaticRings',
  'NumAliphaticRings',
  'NumSaturatedRings',
  'NumHeterocycles',
  'NumAromaticHeterocycles',
  'NumSpiroAtoms',
  'NumBridgeheadAtoms',
  'chi0v',
  'chi1v',
  'chi2v',
  'chi3v',
  'chi0n',
  'chi1n',
  'chi2n',
  'kappa1',
  'kappa2',
  'kappa3',
  'hallKierAlpha',
  'Phi',
  'AromaticFraction',
  'HeteroatomFraction',
] as const;

export interface ExtractedQsarFeatures {
  canonicalSmiles: string;
  inchi: string;
  molblock: string;
  structureSvg: string;
  saltStripped: boolean;
  originalFragmentCount: number;
  netCharge: number;
  hasInorganicAtoms: boolean;
  inorganicElements: string[];
  hasRadicals: boolean;
  murckoScaffold: string;
  descriptors: QsarMoleculeDescriptors;
  continuousVector: number[];
  hybridFpBits: Uint8Array; // 1024 ECFP4 + 167 MACCS = 1191 binary features
  packedEcfp4: number[];    // 32 uint32 words for fast exact Tanimoto similarity
}

function selectParentFragmentForQsar(RDKit: any, inputMol: any): {
  analysisMol: any;
  ownsAnalysisMol: boolean;
  saltStripped: boolean;
  originalFragmentCount: number;
} {
  let detectedCount = 1;
  try {
    const frags = inputMol.get_frags();
    if (!frags || !frags.molList) {
      return { analysisMol: inputMol, ownsAnalysisMol: false, saltStripped: false, originalFragmentCount: 1 };
    }
    const count = frags.molList.size();
    detectedCount = count;
    if (count <= 1) {
      frags.molList.delete();
      return { analysisMol: inputMol, ownsAnalysisMol: false, saltStripped: false, originalFragmentCount: 1 };
    }

    let bestIdx = -1;
    let bestScore = -1;
    const fragMols: any[] = [];

    for (let i = 0; i < count; i++) {
      const fMol = frags.molList.at(i);
      fragMols.push(fMol);
      try {
        const fDesc = JSON.parse(fMol.get_descriptors());
        const fJson = JSON.parse(fMol.get_json());
        const atoms = fJson.molecules?.[0]?.atoms || [];
        const hasCarbon = atoms.some((a: any) => (a.z !== undefined ? a.z : 6) === 6);
        const heavy = fDesc.NumHeavyAtoms || atoms.length;
        const score = (hasCarbon ? 10000 : 0) + heavy;
        if (score > bestScore) {
          bestScore = score;
          bestIdx = i;
        }
      } catch {
        // skip invalid fragment
      }
    }

    if (bestIdx >= 0 && bestScore >= 10000) {
      const parentSmiles = fragMols[bestIdx].get_smiles();
      const parentMol = RDKit.get_mol(parentSmiles);
      for (const fm of fragMols) fm.delete();
      frags.molList.delete();
      if (parentMol && parentMol.is_valid()) {
        return {
          analysisMol: parentMol,
          ownsAnalysisMol: true,
          saltStripped: true,
          originalFragmentCount: count,
        };
      }
      if (parentMol) parentMol.delete();
    } else {
      for (const fm of fragMols) fm.delete();
      frags.molList.delete();
    }
  } catch {
    // fallback
  }
  return { analysisMol: inputMol, ownsAnalysisMol: false, saltStripped: false, originalFragmentCount: detectedCount };
}

/**
 * Deterministic Bemis-Murcko Scaffold extraction from RDKit molecular graph JSON + Molblock.
 * Iteratively prunes acyclic degree-1 terminal heavy atoms until only rings and inter-ring linkers remain,
 * then canonicalizes the resulting scaffold graph via RDKit.
 */
export function extractMurckoScaffold(RDKit: any, molJson: any, molblock: string): string {
  const molObj = molJson?.molecules?.[0];
  const atoms: any[] = molObj?.atoms || [];
  const bonds: any[] = molObj?.bonds || [];
  const ext = molObj?.extensions?.[0] || {};
  const atomRings: number[][] = Array.isArray(ext.atomRings) ? ext.atomRings : [];

  if (atoms.length === 0 || atomRings.length === 0) {
    return 'ACYCLIC';
  }

  const ringAtomSet = new Set<number>();
  for (const ring of atomRings) {
    if (Array.isArray(ring)) {
      for (const idx of ring) ringAtomSet.add(idx);
    }
  }
  if (ringAtomSet.size === 0) return 'ACYCLIC';

  const nAtoms = atoms.length;
  const adj: Array<Array<{ nbr: number; bo: number }>> = Array.from({ length: nAtoms }, () => []);
  for (const bond of bonds) {
    const [a, b] = bond.atoms || [];
    if (a === undefined || b === undefined) continue;
    const bo = bond.bo || 1;
    adj[a].push({ nbr: b, bo });
    adj[b].push({ nbr: a, bo });
  }

  // Iterative degree-1 leaf pruning of non-ring atoms (preserves rings + all linker paths between rings)
  const kept = new Array<boolean>(nAtoms).fill(true);
  let changed = true;
  while (changed) {
    changed = false;
    for (let i = 0; i < nAtoms; i++) {
      if (!kept[i] || ringAtomSet.has(i)) continue;
      let deg = 0;
      for (const edge of adj[i]) {
        if (kept[edge.nbr]) deg++;
      }
      if (deg <= 1) {
        kept[i] = false;
        changed = true;
      }
    }
  }

  const keptIndices: number[] = [];
  const indexMap = new Map<number, number>();
  for (let i = 0; i < nAtoms; i++) {
    if (kept[i]) {
      indexMap.set(i, keptIndices.length + 1); // V2000 1-based index
      keptIndices.push(i);
    }
  }
  if (keptIndices.length === 0) return 'ACYCLIC';

  // Parse coordinates from V2000 molblock if available for cleaner canonical scaffold molblock
  const molLines = molblock.split(/\r?\n/);
  const keptBonds: Array<{ a1: number; a2: number; bo: number }> = [];
  for (const bond of bonds) {
    const [a, b] = bond.atoms || [];
    const m1 = indexMap.get(a);
    const m2 = indexMap.get(b);
    if (m1 !== undefined && m2 !== undefined) {
      keptBonds.push({ a1: m1, a2: m2, bo: bond.bo || 1 });
    }
  }

  if (keptIndices.length > 999 || keptBonds.length > 999) {
    return `RING_SYS_${atomRings.length}_${keptIndices.length}`;
  }

  const pad3 = (v: number) => String(v).padStart(3, ' ');
  const lines: string[] = [
    'MurckoScaffold',
    '  MOLECULARIS',
    '',
    `${pad3(keptIndices.length)}${pad3(keptBonds.length)}  0  0  0  0  0  0  0  0999 V2000`,
  ];

  for (let idx = 0; idx < keptIndices.length; idx++) {
    const origIdx = keptIndices[idx];
    const atom = atoms[origIdx];
    const z = atom.z !== undefined ? atom.z : 6;
    const sym = (PERIODIC_TABLE[z] || 'C').padEnd(3, ' ');
    let x = 0;
    let y = 0;
    let zCoord = 0;
    const rawAtomLine = molLines[4 + origIdx];
    if (rawAtomLine && rawAtomLine.length >= 30) {
      const px = parseFloat(rawAtomLine.slice(0, 10));
      const py = parseFloat(rawAtomLine.slice(10, 20));
      const pz = parseFloat(rawAtomLine.slice(20, 30));
      if (Number.isFinite(px) && Number.isFinite(py)) {
        x = px;
        y = py;
        zCoord = Number.isFinite(pz) ? pz : 0;
      }
    }
    lines.push(
      `${x.toFixed(4).padStart(10, ' ')}${y.toFixed(4).padStart(10, ' ')}${zCoord.toFixed(4).padStart(10, ' ')} ${sym} 0  0  0  0  0  0  0  0  0  0  0  0`
    );
  }

  for (const kb of keptBonds) {
    lines.push(`${pad3(kb.a1)}${pad3(kb.a2)}${pad3(kb.bo)}  0  0  0  0`);
  }

  // Write explicit M  CHG lines if scaffold atoms carry formal charges
  const chgPairs: Array<[number, number]> = [];
  for (let idx = 0; idx < keptIndices.length; idx++) {
    const chg = atoms[keptIndices[idx]].chg || 0;
    if (chg !== 0) chgPairs.push([idx + 1, chg]);
  }
  for (let i = 0; i < chgPairs.length; i += 8) {
    const chunk = chgPairs.slice(i, i + 8);
    const body = chunk.map(([aIdx, chg]) => ` ${pad3(aIdx)} ${pad3(chg)}`).join('');
    lines.push(`M  CHG${pad3(chunk.length)}${body}`);
  }
  lines.push('M  END');

  let scafMol: any = null;
  try {
    scafMol = RDKit.get_mol(lines.join('\n'));
    if (scafMol && scafMol.is_valid()) {
      const smi = scafMol.get_smiles();
      if (smi) return smi;
    }
  } catch {
    // fallback below
  } finally {
    if (scafMol) scafMol.delete();
  }

  return `RING_SYS_${atomRings.length}_${keptIndices.length}`;
}

export async function extractQsarFeaturesFromSmiles(
  rawSmiles: string,
  includeDepiction = true
): Promise<ExtractedQsarFeatures> {
  const RDKit = await getRDKitInstance();
  const trimmed = rawSmiles.trim();
  if (!trimmed) {
    throw new Error('Empty SMILES string.');
  }

  const inputMol = RDKit.get_mol(trimmed);
  if (!inputMol || !inputMol.is_valid()) {
    if (inputMol) inputMol.delete();
    throw new Error(`Invalid SMILES syntax or valence error: '${trimmed}'`);
  }

  const { analysisMol, ownsAnalysisMol, saltStripped, originalFragmentCount } = selectParentFragmentForQsar(
    RDKit,
    inputMol
  );

  try {
    const canonicalSmiles = analysisMol.get_smiles();
    const inchi = includeDepiction ? analysisMol.get_inchi() : '';
    const molblock = analysisMol.get_molblock();
    const structureSvg = includeDepiction ? analysisMol.get_svg(300, 220) : '';

    const desc = JSON.parse(analysisMol.get_descriptors());
    const molJson = JSON.parse(analysisMol.get_json());
    const molObj = molJson.molecules?.[0];
    const atoms: any[] = molObj?.atoms || [];
    const ext = molObj?.extensions?.[0] || {};
    const aromAtomsArr: number[] = Array.isArray(ext.aromaticAtoms) ? ext.aromaticAtoms : [];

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
      if (atom.impHs > 0) {
        counts['H'] = (counts['H'] || 0) + atom.impHs;
      }
      if (atom.chg) netCharge += atom.chg;
      if (atom.nRad && atom.nRad > 0) hasRadicals = true;
      if (!ORGANIC_MEDICINAL_ELEMENTS.has(sym)) inorganicSet.add(sym);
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
      formula += absChg === 1 ? (netCharge > 0 ? '+' : '-') : `${absChg}${netCharge > 0 ? '+' : '-'}`;
    }

    const murckoScaffold = extractMurckoScaffold(RDKit, molJson, molblock);
    const heavyAtoms = Math.max(1, desc.NumHeavyAtoms || 1);
    const aromFrac = aromAtomsArr.length / heavyAtoms;
    const hetFrac = (desc.NumHeteroatoms || 0) / heavyAtoms;

    const continuousVector = [
      desc.exactmw ?? desc.amw ?? 0,
      desc.amw ?? 0,
      desc.CrippenClogP ?? 0,
      desc.CrippenMR ?? 0,
      desc.tpsa ?? 0,
      desc.labuteASA ?? 0,
      desc.FractionCSP3 ?? 0,
      desc.NumRotatableBonds ?? 0,
      desc.NumHBD ?? 0,
      desc.NumHBA ?? 0,
      desc.lipinskiHBA ?? 0,
      desc.lipinskiHBD ?? 0,
      desc.NumHeavyAtoms ?? 0,
      desc.NumHeteroatoms ?? 0,
      desc.NumAmideBonds ?? 0,
      desc.NumRings ?? 0,
      desc.NumAromaticRings ?? 0,
      desc.NumAliphaticRings ?? 0,
      desc.NumSaturatedRings ?? 0,
      desc.NumHeterocycles ?? 0,
      desc.NumAromaticHeterocycles ?? 0,
      desc.NumSpiroAtoms ?? 0,
      desc.NumBridgeheadAtoms ?? 0,
      desc.chi0v ?? 0,
      desc.chi1v ?? 0,
      desc.chi2v ?? 0,
      desc.chi3v ?? 0,
      desc.chi0n ?? 0,
      desc.chi1n ?? 0,
      desc.chi2n ?? 0,
      desc.kappa1 ?? 0,
      desc.kappa2 ?? 0,
      desc.kappa3 ?? 0,
      desc.hallKierAlpha ?? 0,
      desc.Phi ?? 0,
      aromFrac,
      hetFrac,
    ];

    const ecfp4Bytes: Uint8Array = analysisMol.get_morgan_fp_as_uint8array(
      JSON.stringify({ radius: 2, nBits: 1024 })
    );
    const maccsBytes: Uint8Array = analysisMol.get_maccs_fp_as_uint8array();

    const hybridFpBits = new Uint8Array(ecfp4Bytes.length + maccsBytes.length);
    hybridFpBits.set(ecfp4Bytes, 0);
    hybridFpBits.set(maccsBytes, ecfp4Bytes.length);

    const packedEcfp4 = packBitsToUint32(ecfp4Bytes);

    return {
      canonicalSmiles,
      inchi,
      molblock,
      structureSvg,
      saltStripped,
      originalFragmentCount,
      netCharge,
      hasInorganicAtoms: inorganicSet.size > 0,
      inorganicElements: Array.from(inorganicSet),
      hasRadicals,
      murckoScaffold,
      descriptors: {
        formula: formula || 'Unknown',
        molecular_weight: Number((desc.amw ?? 0).toFixed(2)),
        exact_mass: Number((desc.exactmw ?? desc.amw ?? 0).toFixed(4)),
        crippen_logp: Number((desc.CrippenClogP ?? 0).toFixed(2)),
        tpsa: Number((desc.tpsa ?? 0).toFixed(2)),
        hbd: desc.lipinskiHBD ?? desc.NumHBD ?? 0,
        hba: desc.lipinskiHBA ?? desc.NumHBA ?? 0,
        rotatable_bonds: desc.NumRotatableBonds ?? 0,
        heavy_atoms: desc.NumHeavyAtoms ?? 0,
        aromatic_rings: desc.NumAromaticRings ?? 0,
        fraction_csp3: Number((desc.FractionCSP3 ?? 0).toFixed(2)),
        molar_refractivity: Number((desc.CrippenMR ?? 0).toFixed(2)),
        labute_asa: Number((desc.labuteASA ?? 0).toFixed(2)),
        murcko_scaffold: murckoScaffold,
      },
      continuousVector,
      hybridFpBits,
      packedEcfp4,
    };
  } finally {
    if (ownsAnalysisMol) analysisMol.delete();
    inputMol.delete();
  }
}
