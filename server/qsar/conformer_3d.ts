/**
 * MOLECULARIS Computational 3D Conformer Generator & MMFF94 Geometry Optimizer
 * Pipeline:
 *   1. Receives RDKit-standardized canonical isomeric parent SMILES (salts stripped, connectivity/stereo verified).
 *   2. Checks organic force-field applicability (rejects inorganic/metal complexes & radicals cleanly).
 *   3. Adds explicit hydrogens and generates an initial 3D conformer via OpenChemLib ConformerGenerator (torsion DB).
 *   4. Minimizes molecular geometry using the MMFF94 force field (`ForceFieldMMFF94`).
 *   5. Verifies 3D coordinate validity and round-trips through RDKit to confirm zero connectivity/stereochemistry drift.
 *
 * Note: Produces computed low-energy 3D conformers for interactive visualization only — not experimental X-ray/NMR coordinates.
 */

import * as OCL from 'openchemlib';
import { getRDKitInstance } from '../rdkit_engine.ts';
import type { Qsar3DConformer } from './types.ts';

let oclResourcesInitialized = false;

function ensureOclResources(): void {
  if (!oclResourcesInitialized) {
    OCL.Resources.registerFromNodejs();
    oclResourcesInitialized = true;
  }
}

const EXPERIMENTAL_DISCLAIMER =
  'Computationally generated 3D conformer (not an experimentally determined X-ray or NMR structure). Provided for interactive molecular inspection only; QSAR predictions use 2D descriptors, fingerprints, and OCHEM services.';

function parseMolblockCoordinates(molblock: string): Array<{ x: number; y: number; z: number; elem: string }> {
  const lines = molblock.split(/\r?\n/);
  if (lines.length < 5) return [];
  const countsLine = lines[3];
  const nAtoms = parseInt(countsLine.slice(0, 3).trim(), 10);
  if (!Number.isFinite(nAtoms) || nAtoms <= 0) return [];
  const coords: Array<{ x: number; y: number; z: number; elem: string }> = [];
  for (let i = 0; i < nAtoms && 4 + i < lines.length; i++) {
    const l = lines[4 + i];
    const x = parseFloat(l.slice(0, 10).trim());
    const y = parseFloat(l.slice(10, 20).trim());
    const z = parseFloat(l.slice(20, 30).trim());
    const elem = l.slice(31, 34).trim();
    if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) {
      return [];
    }
    coords.push({ x, y, z, elem });
  }
  return coords;
}

export async function generate3DConformerFromSmiles(params: {
  canonicalSmiles: string;
  hasInorganicAtoms?: boolean;
  inorganicElements?: string[];
  hasRadicals?: boolean;
}): Promise<Qsar3DConformer> {
  const { canonicalSmiles, hasInorganicAtoms, inorganicElements = [], hasRadicals } = params;

  if (!canonicalSmiles || !canonicalSmiles.trim()) {
    return {
      status: 'unavailable',
      method: 'RDKit + OpenChemLib Torsion Conformer + MMFF94',
      provenance_note: EXPERIMENTAL_DISCLAIMER,
      failure_reason: 'Empty SMILES structure cannot be embedded in 3D.',
    };
  }

  if (hasInorganicAtoms) {
    return {
      status: 'unavailable',
      method: 'RDKit + OpenChemLib Torsion Conformer + MMFF94',
      provenance_note: EXPERIMENTAL_DISCLAIMER,
      failure_reason: `3D MMFF94 conformer generation is unavailable for inorganic or metal-containing structures (${inorganicElements.join(', ') || 'unsupported element'}); empirical organic force fields do not parameterize coordination complexes.`,
    };
  }

  if (hasRadicals) {
    return {
      status: 'unavailable',
      method: 'RDKit + OpenChemLib Torsion Conformer + MMFF94',
      provenance_note: EXPERIMENTAL_DISCLAIMER,
      failure_reason: '3D MMFF94 optimization is unavailable for open-shell radical species.',
    };
  }

  try {
    ensureOclResources();

    const oclMol = OCL.Molecule.fromSmiles(canonicalSmiles);
    if (!oclMol || oclMol.getAllAtoms() === 0) {
      return {
        status: 'unavailable',
        method: 'RDKit + OpenChemLib Torsion Conformer + MMFF94',
        provenance_note: EXPERIMENTAL_DISCLAIMER,
        failure_reason: 'Unable to construct valid molecular graph for 3D coordinate generation.',
      };
    }

    const heavyCount = oclMol.getAtoms();
    if (heavyCount > 160) {
      return {
        status: 'unavailable',
        method: 'RDKit + OpenChemLib Torsion Conformer + MMFF94',
        provenance_note: EXPERIMENTAL_DISCLAIMER,
        failure_reason: `Structure exceeds interactive 3D force-field size cap (${heavyCount} heavy atoms > 160 limit).`,
      };
    }

    oclMol.addImplicitHydrogens();
    const cg = new OCL.ConformerGenerator(12345);
    const embedded = cg.getOneConformerAsMolecule(oclMol);
    if (!embedded) {
      return {
        status: 'unavailable',
        method: 'RDKit + OpenChemLib Torsion Conformer + MMFF94',
        provenance_note: EXPERIMENTAL_DISCLAIMER,
        failure_reason: 'Distance/torsion conformer generator could not find a collision-free 3D embedding for this ring/steric geometry.',
      };
    }

    let initialEnergy: number | undefined;
    let finalEnergy: number | undefined;
    let minimized = false;
    let methodLabel = 'RDKit Standardization + Torsion-Library 3D Embedding + MMFF94 Optimization';

    try {
      const ff = new OCL.ForceFieldMMFF94(embedded, OCL.ForceFieldMMFF94.MMFF94);
      const e0 = ff.getTotalEnergy();
      if (Number.isFinite(e0)) initialEnergy = Number(e0.toFixed(2));
      const rc = ff.minimise({ maxIts: 600 });
      const e1 = ff.getTotalEnergy();
      if (Number.isFinite(e1)) finalEnergy = Number(e1.toFixed(2));
      if (rc === 0 && Number.isFinite(e1)) {
        minimized = true;
      } else {
        methodLabel = 'RDKit Standardization + Torsion-Library 3D Embedding (MMFF94 Partial Convergence)';
      }
    } catch {
      methodLabel = 'RDKit Standardization + Torsion-Library 3D Embedding (MMFF94 Atom-Type Unavailable)';
    }

    const rawMolfile = embedded.toMolfile();
    const coords = parseMolblockCoordinates(rawMolfile);
    if (coords.length === 0) {
      return {
        status: 'unavailable',
        method: methodLabel,
        provenance_note: EXPERIMENTAL_DISCLAIMER,
        failure_reason: 'Generated 3D coordinates contained non-finite or unreadable atom positions.',
      };
    }

    // Ensure atoms are not collapsed onto the origin
    if (coords.length > 1) {
      const p0 = coords[0];
      const maxDistSq = coords.reduce((best, p) => {
        const d2 = (p.x - p0.x) ** 2 + (p.y - p0.y) ** 2 + (p.z - p0.z) ** 2;
        return Math.max(best, d2);
      }, 0);
      if (maxDistSq < 0.2) {
        return {
          status: 'unavailable',
          method: methodLabel,
          provenance_note: EXPERIMENTAL_DISCLAIMER,
          failure_reason: '3D coordinate embedding collapsed to degenerate geometry.',
        };
      }
    }

    // Round-trip verify connectivity & stereochemistry against RDKit canonical SMILES
    const RDKit = await getRDKitInstance();
    let stereoPreserved = true;
    const rdCheckMol = RDKit.get_mol(rawMolfile);
    try {
      if (!rdCheckMol || !rdCheckMol.is_valid()) {
        return {
          status: 'unavailable',
          method: methodLabel,
          provenance_note: EXPERIMENTAL_DISCLAIMER,
          failure_reason: '3D structure failed RDKit chemical valence verification.',
        };
      }
      const noHsMolblock = rdCheckMol.remove_hs();
      const strippedMol = RDKit.get_mol(noHsMolblock);
      try {
        if (!strippedMol || !strippedMol.is_valid()) {
          stereoPreserved = false;
        } else {
          const roundTripSmiles = strippedMol.get_smiles();
          if (roundTripSmiles !== canonicalSmiles) {
            // Confirm non-isomeric graph equality at minimum; if connectivity differs, fail safely rather than substituting
            const origNoIso = canonicalSmiles.replace(/[@/\\]/g, '');
            const rtNoIso = roundTripSmiles.replace(/[@/\\]/g, '');
            if (origNoIso !== rtNoIso) {
              return {
                status: 'unavailable',
                method: methodLabel,
                provenance_note: EXPERIMENTAL_DISCLAIMER,
                failure_reason: '3D geometry conversion altered molecular connectivity; structure suppressed to preserve chemical identity.',
              };
            }
            stereoPreserved = false;
          }
        }
      } finally {
        if (strippedMol) strippedMol.delete();
      }
    } finally {
      if (rdCheckMol) rdCheckMol.delete();
    }

    const totalAtoms = embedded.getAllAtoms();
    const explicitHCount = coords.filter((c) => c.elem === 'H').length;

    return {
      status: 'generated',
      molblock_3d: rawMolfile,
      method: methodLabel,
      atom_count: totalAtoms,
      heavy_atom_count: totalAtoms - explicitHCount,
      explicit_h_count: explicitHCount,
      initial_energy_kcal_mol: initialEnergy,
      energy_kcal_mol: finalEnergy,
      minimized,
      stereochemistry_preserved: stereoPreserved,
      provenance_note: EXPERIMENTAL_DISCLAIMER,
    };
  } catch (err: any) {
    return {
      status: 'unavailable',
      method: 'RDKit + OpenChemLib Torsion Conformer + MMFF94',
      provenance_note: EXPERIMENTAL_DISCLAIMER,
      failure_reason: err?.message || '3D conformer generation failed for this molecular structure.',
    };
  }
}
