/**
 * Client-side 3D Molecular Graph, CPK/VdW Constants, VSEPR Atom Builder,
 * and Internal Coordinate Geometry Engine (Bond Lengths, Angles, Dihedrals).
 */

import * as THREE from 'three';
import type { Atom3D, Bond3D } from '../types';

export interface ElementVisualSpec {
  symbol: string;
  name: string;
  atomicNumber: number;
  cpkHex: number;
  uiHex: string;
  covalentRadius: number;
  vdwRadius: number;
  defaultValences: number[];
}

export const EDITOR_PALETTE_ELEMENTS = [
  'C', 'N', 'O', 'S', 'F', 'Cl', 'Br', 'I', 'P', 'B', 'H',
] as const;

export const ELEMENT_SPECS: Record<string, ElementVisualSpec> = {
  H:  { symbol: 'H',  name: 'Hydrogen',   atomicNumber: 1,  cpkHex: 0xf4f8fa, uiHex: '#e2ecf0', covalentRadius: 0.31, vdwRadius: 1.20, defaultValences: [1] },
  B:  { symbol: 'B',  name: 'Boron',      atomicNumber: 5,  cpkHex: 0xe11d48, uiHex: '#e11d48', covalentRadius: 0.84, vdwRadius: 1.92, defaultValences: [3] },
  C:  { symbol: 'C',  name: 'Carbon',     atomicNumber: 6,  cpkHex: 0x263849, uiHex: '#263849', covalentRadius: 0.76, vdwRadius: 1.70, defaultValences: [4] },
  N:  { symbol: 'N',  name: 'Nitrogen',   atomicNumber: 7,  cpkHex: 0x2563eb, uiHex: '#2563eb', covalentRadius: 0.71, vdwRadius: 1.55, defaultValences: [3] },
  O:  { symbol: 'O',  name: 'Oxygen',     atomicNumber: 8,  cpkHex: 0xdc2626, uiHex: '#dc2626', covalentRadius: 0.66, vdwRadius: 1.52, defaultValences: [2] },
  F:  { symbol: 'F',  name: 'Fluorine',   atomicNumber: 9,  cpkHex: 0x10b981, uiHex: '#10b981', covalentRadius: 0.57, vdwRadius: 1.47, defaultValences: [1] },
  Si: { symbol: 'Si', name: 'Silicon',    atomicNumber: 14, cpkHex: 0x94a3b8, uiHex: '#94a3b8', covalentRadius: 1.11, vdwRadius: 2.10, defaultValences: [4] },
  P:  { symbol: 'P',  name: 'Phosphorus', atomicNumber: 15, cpkHex: 0xea580c, uiHex: '#ea580c', covalentRadius: 1.07, vdwRadius: 1.80, defaultValences: [3, 5] },
  S:  { symbol: 'S',  name: 'Sulfur',     atomicNumber: 16, cpkHex: 0xca8a04, uiHex: '#ca8a04', covalentRadius: 1.05, vdwRadius: 1.80, defaultValences: [2, 4, 6] },
  Cl: { symbol: 'Cl', name: 'Chlorine',   atomicNumber: 17, cpkHex: 0x16a34a, uiHex: '#16a34a', covalentRadius: 1.02, vdwRadius: 1.75, defaultValences: [1] },
  Se: { symbol: 'Se', name: 'Selenium',   atomicNumber: 34, cpkHex: 0xd97706, uiHex: '#d97706', covalentRadius: 1.20, vdwRadius: 1.90, defaultValences: [2] },
  Br: { symbol: 'Br', name: 'Bromine',    atomicNumber: 35, cpkHex: 0x9a3412, uiHex: '#9a3412', covalentRadius: 1.20, vdwRadius: 1.85, defaultValences: [1] },
  I:  { symbol: 'I',  name: 'Iodine',     atomicNumber: 53, cpkHex: 0x7e22ce, uiHex: '#7e22ce', covalentRadius: 1.39, vdwRadius: 1.98, defaultValences: [1] },
  Pt: { symbol: 'Pt', name: 'Platinum',   atomicNumber: 78, cpkHex: 0x64748b, uiHex: '#64748b', covalentRadius: 1.36, vdwRadius: 1.75, defaultValences: [2, 4] },
};

export function getElementSpec(element: string): ElementVisualSpec {
  return (
    ELEMENT_SPECS[element] || {
      symbol: element,
      name: element,
      atomicNumber: 6,
      cpkHex: 0x64748b,
      uiHex: '#64748b',
      covalentRadius: 1.1,
      vdwRadius: 1.8,
      defaultValences: [2, 4],
    }
  );
}

export function getIdealBondLength(elA: string, elB: string, order: 1 | 2 | 3 = 1): number {
  const specA = getElementSpec(elA);
  const specB = getElementSpec(elB);
  const base = specA.covalentRadius + specB.covalentRadius;
  if (order === 2) return Number((base * 0.87).toFixed(3));
  if (order === 3) return Number((base * 0.78).toFixed(3));
  return Number(base.toFixed(3));
}

export function cloneGraph(atoms: Atom3D[], bonds: Bond3D[]): { atoms: Atom3D[]; bonds: Bond3D[] } {
  return {
    atoms: atoms.map((a) => ({ ...a })),
    bonds: bonds.map((b) => ({ ...b })),
  };
}

function nextAtomId(atoms: Atom3D[]): number {
  return atoms.reduce((m, a) => Math.max(m, a.id), -1) + 1;
}

function nextBondId(bonds: Bond3D[]): number {
  return bonds.reduce((m, b) => Math.max(m, b.id), -1) + 1;
}

function getNeighborBonds(bonds: Bond3D[], atomId: number, excludeBondId?: number): Bond3D[] {
  return bonds.filter((b) => b.id !== excludeBondId && (b.a === atomId || b.b === atomId));
}

function getBondOrderSum(bonds: Bond3D[], atomId: number, excludeBondId?: number): number {
  return getNeighborBonds(bonds, atomId, excludeBondId).reduce((sum, b) => sum + b.order, 0);
}

function getHeavyBondOrderSum(
  atoms: Atom3D[],
  bonds: Bond3D[],
  atomId: number,
  excludeBondId?: number
): number {
  let sum = 0;
  for (const b of getNeighborBonds(bonds, atomId, excludeBondId)) {
    const nid = b.a === atomId ? b.b : b.a;
    const nb = atoms.find((a) => a.id === nid);
    if (nb && nb.element !== 'H') {
      sum += b.order;
    }
  }
  return sum;
}

export function getAllowedValences(element: string, formalCharge = 0): number[] {
  const chg = Math.trunc(formalCharge || 0);
  switch (element) {
    case 'H':
      return chg === 0 ? [1] : [0];
    case 'B':
      if (chg === 0) return [3];
      if (chg === -1) return [4];
      if (chg === 1) return [2];
      return [0];
    case 'C':
    case 'Si':
      if (chg === 0) return [4];
      if (Math.abs(chg) === 1) return [3];
      return [0];
    case 'N':
      if (chg === 0) return [3];
      if (chg === 1) return [4];
      if (chg === -1) return [2];
      return [0];
    case 'P':
      if (chg === 0) return [3, 5];
      if (chg === 1) return [4];
      if (chg === -1) return [2, 4];
      return [0];
    case 'O':
      if (chg === 0) return [2];
      if (chg === 1) return [3];
      if (chg === -1) return [1];
      return [0];
    case 'S':
      if (chg === 0) return [2, 4, 6];
      if (chg === 1) return [3, 5];
      if (chg === -1) return [1, 3];
      return [0];
    case 'Se':
      if (chg === 0) return [2, 4, 6];
      if (chg === 1) return [3];
      if (chg === -1) return [1];
      return [0];
    case 'F':
    case 'Cl':
    case 'Br':
    case 'I':
      return chg === 0 ? [1] : [0];
    case 'Pt':
      if (chg === 0) return [2, 4];
      if (chg === 2) return [4];
      return [0];
    default: {
      const base = getElementSpec(element).defaultValences;
      if (chg === 0) return base;
      return [Math.max(0, base[0] - Math.abs(chg))];
    }
  }
}

export function getMaxValence(element: string, formalCharge = 0): number {
  const allowed = getAllowedValences(element, formalCharge);
  return allowed[allowed.length - 1] ?? 0;
}

function getTargetValence(atom: Atom3D, currentOrderSum: number): number {
  const allowed = getAllowedValences(atom.element, atom.formalCharge);
  for (const v of allowed) {
    if (v >= currentOrderSum) return v;
  }
  return allowed[allowed.length - 1] ?? 0;
}

export interface GraphMutationResult {
  atoms: Atom3D[];
  bonds: Bond3D[];
  createdAtomId?: number;
  error?: string;
}

function validateSproutOperation(
  atoms: Atom3D[],
  bonds: Bond3D[],
  parentId: number,
  newElement: string,
  bondOrder: 1 | 2 | 3
): string | null {
  const parent = atoms.find((a) => a.id === parentId);
  if (!parent) return 'Target atom not found.';

  const newMaxVal = getMaxValence(newElement, 0);
  if (bondOrder > newMaxVal) {
    return `${newElement} has a maximum valence of ${newMaxVal} and cannot form a bond of order ${bondOrder}.`;
  }

  if (parent.element === 'H') {
    if (newElement === 'H') {
      return 'Hydrogen (H) already satisfies its maximum valence of 1 bond.';
    }
    const parentBonds = getNeighborBonds(bonds, parentId);
    if (parentBonds.length === 1) {
      const nbId = parentBonds[0].a === parentId ? parentBonds[0].b : parentBonds[0].a;
      const nb = atoms.find((a) => a.id === nbId);
      if (nb) {
        const nbMax = getMaxValence(nb.element, nb.formalCharge);
        const nbHeavy = getHeavyBondOrderSum(atoms, bonds, nb.id);
        if (nbHeavy + bondOrder > nbMax) {
          const rem = Math.max(0, nbMax - nbHeavy);
          return `${nb.element} #${nb.id + 1} has ${rem} available valence (max ${nbMax}); cannot form a bond of order ${bondOrder}.`;
        }
      }
    } else if (parentBonds.length > 1) {
      return 'Hydrogen (H) cannot hold more than 1 bond.';
    }
    return null;
  }

  const parentMax = getMaxValence(parent.element, parent.formalCharge);
  if (newElement === 'H') {
    const totalSum = getBondOrderSum(bonds, parentId);
    if (totalSum + 1 > parentMax) {
      return `${parent.element} #${parent.id + 1} already has ${totalSum}/${parentMax} bonds and cannot bind another Hydrogen.`;
    }
    return null;
  }

  const heavySum = getHeavyBondOrderSum(atoms, bonds, parentId);
  if (heavySum + bondOrder > parentMax) {
    const rem = Math.max(0, parentMax - heavySum);
    return `${parent.element} #${parent.id + 1} has ${rem} available valence (max ${parentMax}); cannot add a bond of order ${bondOrder}.`;
  }
  return null;
}

export function canPreviewBondMutation(
  atoms: Atom3D[],
  bonds: Bond3D[],
  fromAtomId: number,
  toAtomIdOrNull: number | null,
  newElement: string,
  bondOrder: 1 | 2 | 3
): boolean {
  if (toAtomIdOrNull !== null && toAtomIdOrNull !== fromAtomId) {
    return !validateConnectOrCycle(atoms, bonds, fromAtomId, toAtomIdOrNull, bondOrder);
  }
  return !validateSproutOperation(atoms, bonds, fromAtomId, newElement, bondOrder);
}

function validateConnectOrCycle(
  atoms: Atom3D[],
  bonds: Bond3D[],
  aId: number,
  bId: number,
  forcedOrder?: 1 | 2 | 3
): string | null {
  if (aId === bId) return 'Cannot bond an atom to itself.';
  const atomA = atoms.find((a) => a.id === aId);
  const atomB = atoms.find((a) => a.id === bId);
  if (!atomA || !atomB) return 'Selected atom not found.';

  const existing = bonds.find(
    (b) => (b.a === aId && b.b === bId) || (b.a === bId && b.b === aId)
  );
  const targetOrder: 1 | 2 | 3 = existing
    ? forcedOrder ?? (existing.order === 1 ? 2 : existing.order === 2 ? 3 : 1)
    : forcedOrder ?? 1;

  if ((atomA.element === 'H' || atomB.element === 'H') && targetOrder > 1) {
    return 'Hydrogen (H) can only form single bonds (max valence 1).';
  }

  const maxA = getMaxValence(atomA.element, atomA.formalCharge);
  const maxB = getMaxValence(atomB.element, atomB.formalCharge);

  if (existing) {
    const otherHeavyA = getHeavyBondOrderSum(atoms, bonds, aId, existing.id);
    const otherHeavyB = getHeavyBondOrderSum(atoms, bonds, bId, existing.id);
    if (atomA.element !== 'H' && otherHeavyA + targetOrder > maxA) {
      return `Cannot set bond order ${targetOrder}: ${atomA.element} #${atomA.id + 1} would exceed its max valence (${maxA}).`;
    }
    if (atomB.element !== 'H' && otherHeavyB + targetOrder > maxB) {
      return `Cannot set bond order ${targetOrder}: ${atomB.element} #${atomB.id + 1} would exceed its max valence (${maxB}).`;
    }
    return null;
  }

  // Creating a brand-new bond between existing atoms
  if (atomA.element === 'H' && getBondOrderSum(bonds, aId) + targetOrder > maxA) {
    return `Hydrogen #${atomA.id + 1} already has its maximum of 1 bond.`;
  }
  if (atomB.element === 'H' && getBondOrderSum(bonds, bId) + targetOrder > maxB) {
    return `Hydrogen #${atomB.id + 1} already has its maximum of 1 bond.`;
  }

  if (atomA.element !== 'H') {
    const usedA = atomB.element === 'H'
      ? getBondOrderSum(bonds, aId)
      : getHeavyBondOrderSum(atoms, bonds, aId);
    if (usedA + targetOrder > maxA) {
      return `${atomA.element} #${atomA.id + 1} has insufficient available valence (max ${maxA}).`;
    }
  }
  if (atomB.element !== 'H') {
    const usedB = atomA.element === 'H'
      ? getBondOrderSum(bonds, bId)
      : getHeavyBondOrderSum(atoms, bonds, bId);
    if (usedB + targetOrder > maxB) {
      return `${atomB.element} #${atomB.id + 1} has insufficient available valence (max ${maxB}).`;
    }
  }
  return null;
}

function getNeighborVectors(atoms: Atom3D[], bonds: Bond3D[], centerId: number): THREE.Vector3[] {
  const center = atoms.find((a) => a.id === centerId);
  if (!center) return [];
  const cPos = new THREE.Vector3(center.x, center.y, center.z);
  const vecs: THREE.Vector3[] = [];
  for (const b of getNeighborBonds(bonds, centerId)) {
    const nid = b.a === centerId ? b.b : b.a;
    const nb = atoms.find((a) => a.id === nid);
    if (!nb) continue;
    const d = new THREE.Vector3(nb.x, nb.y, nb.z).sub(cPos);
    if (d.lengthSq() > 1e-6) vecs.push(d.normalize());
  }
  return vecs;
}

/**
 * Computes realistic VSEPR 3D unit vector for adding a new bond around centerId.
 */
function pickVseprDirection(
  existingDirs: THREE.Vector3[],
  hasDoubleOrTriple: boolean
): THREE.Vector3 {
  if (existingDirs.length === 0) {
    return new THREE.Vector3(1, 0, 0);
  }
  if (existingDirs.length === 1) {
    const d0 = existingDirs[0].clone().normalize();
    const ref = Math.abs(d0.y) < 0.9 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0);
    const ortho = new THREE.Vector3().crossVectors(d0, ref).normalize();
    // 180 deg if sp (triple bond), 120 deg if sp2, 109.47 deg if sp3
    const angleRad = hasDoubleOrTriple ? (120 * Math.PI) / 180 : (109.47 * Math.PI) / 180;
    return d0
      .clone()
      .multiplyScalar(Math.cos(angleRad))
      .addScaledVector(ortho, Math.sin(angleRad))
      .normalize();
  }
  if (existingDirs.length === 2) {
    const d0 = existingDirs[0];
    const d1 = existingDirs[1];
    const bisector = new THREE.Vector3().addVectors(d0, d1);
    if (bisector.lengthSq() < 1e-5) {
      const ref = Math.abs(d0.y) < 0.9 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0);
      return new THREE.Vector3().crossVectors(d0, ref).normalize();
    }
    bisector.normalize().negate();
    if (hasDoubleOrTriple) {
      // sp2 trigonal planar: stay in the plane of d0 and d1
      return bisector;
    }
    // sp3 tetrahedral: tilt out of plane by ~54.735 deg
    const normal = new THREE.Vector3().crossVectors(d0, d1);
    if (normal.lengthSq() < 1e-5) return bisector;
    normal.normalize();
    const tilt = (54.735 * Math.PI) / 180;
    return bisector.multiplyScalar(Math.cos(tilt)).addScaledVector(normal, Math.sin(tilt)).normalize();
  }
  if (existingDirs.length === 3) {
    const sum = new THREE.Vector3();
    for (const v of existingDirs) sum.add(v);
    if (sum.lengthSq() > 1e-5) {
      return sum.normalize().negate();
    }
  }
  // Fallback: maximize minimum angle over candidate Fibonacci directions
  let best = new THREE.Vector3(0, 0, 1);
  let bestMinDot = 2;
  for (let i = 0; i < 24; i++) {
    const phi = Math.acos(1 - (2 * (i + 0.5)) / 24);
    const theta = Math.PI * (1 + Math.sqrt(5)) * i;
    const cand = new THREE.Vector3(
      Math.sin(phi) * Math.cos(theta),
      Math.sin(phi) * Math.sin(theta),
      Math.cos(phi)
    );
    let maxDot = -1;
    for (const d of existingDirs) maxDot = Math.max(maxDot, cand.dot(d));
    if (maxDot < bestMinDot) {
      bestMinDot = maxDot;
      best = cand;
    }
  }
  return best;
}

export function reconcileAtomHydrogens(
  atomsIn: Atom3D[],
  bondsIn: Bond3D[],
  atomId: number
): { atoms: Atom3D[]; bonds: Bond3D[] } {
  let { atoms, bonds } = cloneGraph(atomsIn, bondsIn);
  const atom = atoms.find((a) => a.id === atomId);
  if (!atom) return { atoms, bonds };

  // Hydrogen can have at most 1 single bond; trim excess H neighbors if ever converted to H
  if (atom.element === 'H') {
    const hBonds = getNeighborBonds(bonds, atomId);
    const maxH = getMaxValence('H', atom.formalCharge);
    if (hBonds.length > maxH) {
      const heavyBond = hBonds.find((b) => {
        const nid = b.a === atomId ? b.b : b.a;
        const nb = atoms.find((a) => a.id === nid);
        return nb && nb.element !== 'H';
      });
      const keepBondId = maxH === 1 ? (heavyBond ? heavyBond.id : hBonds[0].id) : -1;
      const removeHIds = new Set<number>();
      for (const b of hBonds) {
        if (b.id === keepBondId) continue;
        const nid = b.a === atomId ? b.b : b.a;
        const nb = atoms.find((a) => a.id === nid);
        if (nb?.element === 'H') removeHIds.add(nb.id);
      }
      atoms = atoms.filter((a) => !removeHIds.has(a.id));
      bonds = bonds.filter(
        (b) =>
          !removeHIds.has(b.a) &&
          !removeHIds.has(b.b) &&
          (maxH > 0 || (b.a !== atomId && b.b !== atomId))
      );
    }
    return { atoms, bonds };
  }

  const attachedHs = getNeighborBonds(bonds, atomId)
    .map((b) => {
      const nid = b.a === atomId ? b.b : b.a;
      return { bond: b, neighbor: atoms.find((a) => a.id === nid) };
    })
    .filter((x) => x.neighbor?.element === 'H');

  const heavyOrderSum = getHeavyBondOrderSum(atoms, bonds, atomId);
  const targetValence = getTargetValence(atom, heavyOrderSum);
  const desiredHs = Math.max(0, targetValence - heavyOrderSum);

  // Remove excess explicit hydrogens if valence is over-filled
  if (attachedHs.length > desiredHs) {
    const toRemoveCount = attachedHs.length - desiredHs;
    const removeHIds = new Set(attachedHs.slice(0, toRemoveCount).map((x) => x.neighbor!.id));
    atoms = atoms.filter((a) => !removeHIds.has(a.id));
    bonds = bonds.filter((b) => !removeHIds.has(b.a) && !removeHIds.has(b.b));
  } else if (attachedHs.length < desiredHs) {
    const hasMultBond = getNeighborBonds(bonds, atomId).some((b) => b.order >= 2);
    const bondLen = getIdealBondLength(atom.element, 'H', 1);
    const toAdd = desiredHs - attachedHs.length;
    for (let k = 0; k < toAdd; k++) {
      const dirs = getNeighborVectors(atoms, bonds, atomId);
      const dir = pickVseprDirection(dirs, hasMultBond);
      const hid = nextAtomId(atoms);
      atoms.push({
        id: hid,
        element: 'H',
        x: Number((atom.x + dir.x * bondLen).toFixed(4)),
        y: Number((atom.y + dir.y * bondLen).toFixed(4)),
        z: Number((atom.z + dir.z * bondLen).toFixed(4)),
        formalCharge: 0,
        implicitHs: 0,
      });
      bonds.push({
        id: nextBondId(bonds),
        a: atomId,
        b: hid,
        order: 1,
      });
    }
  }

  return { atoms, bonds };
}

export function placeFloatingAtom(
  atomsIn: Atom3D[],
  bondsIn: Bond3D[],
  element: string,
  pos: THREE.Vector3
): { atoms: Atom3D[]; bonds: Bond3D[]; createdAtomId: number } {
  const { atoms, bonds } = cloneGraph(atomsIn, bondsIn);
  const createdAtomId = nextAtomId(atoms);
  atoms.push({
    id: createdAtomId,
    element,
    x: Number(pos.x.toFixed(4)),
    y: Number(pos.y.toFixed(4)),
    z: Number(pos.z.toFixed(4)),
    formalCharge: 0,
    implicitHs: 0,
  });
  const reconciled = reconcileAtomHydrogens(atoms, bonds, createdAtomId);
  return { ...reconciled, createdAtomId };
}

export function sproutNewAtom(
  atomsIn: Atom3D[],
  bondsIn: Bond3D[],
  parentId: number,
  newElement: string,
  bondOrder: 1 | 2 | 3 = 1
): GraphMutationResult {
  const err = validateSproutOperation(atomsIn, bondsIn, parentId, newElement, bondOrder);
  if (err) {
    return { atoms: atomsIn, bonds: bondsIn, createdAtomId: -1, error: err };
  }

  let { atoms, bonds } = cloneGraph(atomsIn, bondsIn);
  const parent = atoms.find((a) => a.id === parentId);
  if (!parent) return { atoms: atomsIn, bonds: bondsIn, createdAtomId: -1 };

  // Clicking an existing H atom with a heavy element replaces that H atom cleanly
  if (parent.element === 'H' && newElement !== 'H') {
    const parentBonds = getNeighborBonds(bonds, parentId);
    if (parentBonds.length === 1) {
      const nbId = parentBonds[0].a === parentId ? parentBonds[0].b : parentBonds[0].a;
      const nb = atoms.find((a) => a.id === nbId);
      if (nb && bondOrder > 1) {
        const dir = new THREE.Vector3(parent.x - nb.x, parent.y - nb.y, parent.z - nb.z);
        if (dir.lengthSq() > 1e-6) dir.normalize();
        else dir.set(1, 0, 0);
        const bondLen = getIdealBondLength(nb.element, newElement, bondOrder);
        atoms = atoms.filter((a) => a.id !== parentId);
        bonds = bonds.filter((b) => b.a !== parentId && b.b !== parentId);
        const newId = nextAtomId(atoms);
        atoms.push({
          id: newId,
          element: newElement,
          x: Number((nb.x + dir.x * bondLen).toFixed(4)),
          y: Number((nb.y + dir.y * bondLen).toFixed(4)),
          z: Number((nb.z + dir.z * bondLen).toFixed(4)),
          formalCharge: 0,
          implicitHs: 0,
        });
        bonds.push({ id: nextBondId(bonds), a: nbId, b: newId, order: bondOrder });
        const s1 = reconcileAtomHydrogens(atoms, bonds, nbId);
        const s2 = reconcileAtomHydrogens(s1.atoms, s1.bonds, newId);
        return { ...s2, createdAtomId: newId };
      }
    }
    return changeAtomElement(atoms, bonds, parentId, newElement);
  }

  // Replace attached hydrogens on parentId if adding heavy atom
  const attachedHs = getNeighborBonds(bonds, parentId)
    .map((b) => {
      const nid = b.a === parentId ? b.b : b.a;
      return { bond: b, neighbor: atoms.find((a) => a.id === nid) };
    })
    .filter((x) => x.neighbor?.element === 'H');

  const bondLen = getIdealBondLength(parent.element, newElement, bondOrder);
  let sproutDir: THREE.Vector3 | null = null;

  if (newElement !== 'H' && attachedHs.length >= bondOrder) {
    const replaced = attachedHs.slice(0, bondOrder);
    const firstH = replaced[0].neighbor!;
    sproutDir = new THREE.Vector3(
      firstH.x - parent.x,
      firstH.y - parent.y,
      firstH.z - parent.z
    );
    if (sproutDir.lengthSq() > 1e-6) sproutDir.normalize();
    else sproutDir = null;

    const rmSet = new Set(replaced.map((r) => r.neighbor!.id));
    atoms = atoms.filter((a) => !rmSet.has(a.id));
    bonds = bonds.filter((b) => !rmSet.has(b.a) && !rmSet.has(b.b));
  }

  if (!sproutDir) {
    const dirs = getNeighborVectors(atoms, bonds, parentId);
    const hasMult = bondOrder >= 2 || getNeighborBonds(bonds, parentId).some((b) => b.order >= 2);
    sproutDir = pickVseprDirection(dirs, hasMult);
  }

  const newId = nextAtomId(atoms);
  atoms.push({
    id: newId,
    element: newElement,
    x: Number((parent.x + sproutDir.x * bondLen).toFixed(4)),
    y: Number((parent.y + sproutDir.y * bondLen).toFixed(4)),
    z: Number((parent.z + sproutDir.z * bondLen).toFixed(4)),
    formalCharge: 0,
    implicitHs: 0,
  });
  bonds.push({
    id: nextBondId(bonds),
    a: parentId,
    b: newId,
    order: bondOrder,
  });

  const step1 = reconcileAtomHydrogens(atoms, bonds, parentId);
  const step2 = reconcileAtomHydrogens(step1.atoms, step1.bonds, newId);
  return { ...step2, createdAtomId: newId };
}

export function sproutNewAtomAtPosition(
  atomsIn: Atom3D[],
  bondsIn: Bond3D[],
  parentId: number,
  newElement: string,
  targetLocalPos: THREE.Vector3,
  bondOrder: 1 | 2 | 3 = 1
): GraphMutationResult {
  const err = validateSproutOperation(atomsIn, bondsIn, parentId, newElement, bondOrder);
  if (err) {
    return { atoms: atomsIn, bonds: bondsIn, createdAtomId: -1, error: err };
  }

  let { atoms, bonds } = cloneGraph(atomsIn, bondsIn);
  const parent = atoms.find((a) => a.id === parentId);
  if (!parent) return { atoms: atomsIn, bonds: bondsIn, createdAtomId: -1 };

  let effectiveParentId = parentId;
  if (parent.element === 'H' && newElement !== 'H') {
    const parentBonds = getNeighborBonds(bonds, parentId);
    if (parentBonds.length === 1) {
      const nbId = parentBonds[0].a === parentId ? parentBonds[0].b : parentBonds[0].a;
      effectiveParentId = nbId;
      atoms = atoms.filter((a) => a.id !== parentId);
      bonds = bonds.filter((b) => b.a !== parentId && b.b !== parentId);
    }
  }

  const effectiveParent = atoms.find((a) => a.id === effectiveParentId);
  if (!effectiveParent) return { atoms: atomsIn, bonds: bondsIn, createdAtomId: -1 };

  const dir = new THREE.Vector3(
    targetLocalPos.x - effectiveParent.x,
    targetLocalPos.y - effectiveParent.y,
    targetLocalPos.z - effectiveParent.z
  );
  const rawDist = dir.length();
  if (rawDist < 0.12) {
    return sproutNewAtom(atomsIn, bondsIn, parentId, newElement, bondOrder);
  }
  dir.divideScalar(rawDist);

  if (newElement !== 'H') {
    const attachedHs = getNeighborBonds(bonds, effectiveParentId)
      .map((b) => {
        const nid = b.a === effectiveParentId ? b.b : b.a;
        return { bond: b, neighbor: atoms.find((a) => a.id === nid) };
      })
      .filter((x) => x.neighbor?.element === 'H');

    if (attachedHs.length >= bondOrder) {
      attachedHs.sort((h1, h2) => {
        const d1 = new THREE.Vector3(
          h1.neighbor!.x - effectiveParent.x,
          h1.neighbor!.y - effectiveParent.y,
          h1.neighbor!.z - effectiveParent.z
        )
          .normalize()
          .dot(dir);
        const d2 = new THREE.Vector3(
          h2.neighbor!.x - effectiveParent.x,
          h2.neighbor!.y - effectiveParent.y,
          h2.neighbor!.z - effectiveParent.z
        )
          .normalize()
          .dot(dir);
        return d2 - d1;
      });
      const rmSet = new Set(attachedHs.slice(0, bondOrder).map((r) => r.neighbor!.id));
      atoms = atoms.filter((a) => !rmSet.has(a.id));
      bonds = bonds.filter((b) => !rmSet.has(b.a) && !rmSet.has(b.b));
    }
  }

  const newId = nextAtomId(atoms);
  atoms.push({
    id: newId,
    element: newElement,
    x: Number(targetLocalPos.x.toFixed(4)),
    y: Number(targetLocalPos.y.toFixed(4)),
    z: Number(targetLocalPos.z.toFixed(4)),
    formalCharge: 0,
    implicitHs: 0,
  });
  bonds.push({
    id: nextBondId(bonds),
    a: effectiveParentId,
    b: newId,
    order: bondOrder,
  });

  const step1 = reconcileAtomHydrogens(atoms, bonds, effectiveParentId);
  const step2 = reconcileAtomHydrogens(step1.atoms, step1.bonds, newId);
  return { ...step2, createdAtomId: newId };
}

export function attachRing3D(
  atomsIn: Atom3D[],
  bondsIn: Bond3D[],
  ringType: 'benzene' | 'cyclohexane' | 'cyclopentane',
  anchorAtomId?: number,
  targetCenter?: THREE.Vector3
): GraphMutationResult {
  let { atoms, bonds } = cloneGraph(atomsIn, bondsIn);
  const nSides = ringType === 'cyclopentane' ? 5 : 6;
  const sideLen = ringType === 'benzene' ? 1.39 : 1.53;
  const radius = sideLen / (2 * Math.sin(Math.PI / nSides));
  const isAromatic = ringType === 'benzene';

  let anchorPos = targetCenter ? targetCenter.clone() : new THREE.Vector3(0, 0, 0);
  let dir = new THREE.Vector3(1, 0, 0);
  let effectiveAnchorId: number | undefined = undefined;

  if (typeof anchorAtomId === 'number') {
    const clicked = atoms.find((a) => a.id === anchorAtomId);
    if (!clicked) {
      return { atoms: atomsIn, bonds: bondsIn, error: 'Anchor atom not found.' };
    }
    if (clicked.element === 'H') {
      const hBonds = getNeighborBonds(bonds, anchorAtomId);
      if (hBonds.length !== 1) {
        return {
          atoms: atomsIn,
          bonds: bondsIn,
          error: 'Cannot attach a ring to an isolated Hydrogen atom.',
        };
      }
      const nbId = hBonds[0].a === anchorAtomId ? hBonds[0].b : hBonds[0].a;
      const nb = atoms.find((a) => a.id === nbId);
      if (!nb || nb.element === 'H') {
        return {
          atoms: atomsIn,
          bonds: bondsIn,
          error: 'Cannot attach a carbon ring to Hydrogen.',
        };
      }
      const nbMax = getMaxValence(nb.element, nb.formalCharge);
      const nbHeavy = getHeavyBondOrderSum(atoms, bonds, nb.id);
      if (nbHeavy + 1 > nbMax) {
        return {
          atoms: atomsIn,
          bonds: bondsIn,
          error: `Cannot attach ring: ${nb.element} #${nb.id + 1} has reached its maximum valence (${nbMax}).`,
        };
      }
      dir.set(clicked.x - nb.x, clicked.y - nb.y, clicked.z - nb.z);
      if (dir.lengthSq() > 1e-6) dir.normalize();
      else dir.set(1, 0, 0);
      anchorPos.set(nb.x, nb.y, nb.z);
      effectiveAnchorId = nb.id;
      atoms = atoms.filter((a) => a.id !== clicked.id);
      bonds = bonds.filter((b) => b.a !== clicked.id && b.b !== clicked.id);
    } else {
      const maxVal = getMaxValence(clicked.element, clicked.formalCharge);
      const heavySum = getHeavyBondOrderSum(atoms, bonds, clicked.id);
      if (heavySum + 1 > maxVal) {
        return {
          atoms: atomsIn,
          bonds: bondsIn,
          error: `Cannot attach ring: ${clicked.element} #${clicked.id + 1} has reached its maximum valence (${maxVal}).`,
        };
      }
      effectiveAnchorId = clicked.id;
      anchorPos.set(clicked.x, clicked.y, clicked.z);
      const dirs = getNeighborVectors(atoms, bonds, clicked.id);
      const attachedHs = getNeighborBonds(bonds, clicked.id)
        .map((b) => {
          const nid = b.a === clicked.id ? b.b : b.a;
          return atoms.find((a) => a.id === nid);
        })
        .filter((h): h is Atom3D => Boolean(h && h.element === 'H'));
      if (attachedHs.length > 0) {
        const h = attachedHs[0];
        dir.set(h.x - clicked.x, h.y - clicked.y, h.z - clicked.z);
        if (dir.lengthSq() > 1e-6) dir.normalize();
        else dir.set(1, 0, 0);
        atoms = atoms.filter((a) => a.id !== h.id);
        bonds = bonds.filter((b) => b.a !== h.id && b.b !== h.id);
      } else {
        dir = pickVseprDirection(dirs, false);
      }
    }
  }

  // Build orthonormal frame (dir, perp1, perp2)
  const upRef = Math.abs(dir.z) < 0.9 ? new THREE.Vector3(0, 0, 1) : new THREE.Vector3(0, 1, 0);
  const perp = new THREE.Vector3().crossVectors(upRef, dir).normalize();
  const norm = new THREE.Vector3().crossVectors(dir, perp).normalize();

  const startDist =
    typeof effectiveAnchorId === 'number' && atoms.some((a) => a.id === effectiveAnchorId)
      ? getIdealBondLength('C', 'C', 1) + radius
      : 0;
  const center = anchorPos.clone().addScaledVector(dir, startDist);

  const ringIds: number[] = [];
  for (let i = 0; i < nSides; i++) {
    const theta = Math.PI + (i * 2 * Math.PI) / nSides;
    const puckering = ringType === 'cyclohexane' ? (i % 2 === 0 ? 0.22 : -0.22) : 0;
    const p = center
      .clone()
      .addScaledVector(dir, Math.cos(theta) * radius)
      .addScaledVector(perp, Math.sin(theta) * radius)
      .addScaledVector(norm, puckering);
    const id = nextAtomId(atoms);
    ringIds.push(id);
    atoms.push({
      id,
      element: 'C',
      x: Number(p.x.toFixed(4)),
      y: Number(p.y.toFixed(4)),
      z: Number(p.z.toFixed(4)),
      formalCharge: 0,
      implicitHs: 0,
      isAromatic,
    });
  }

  for (let i = 0; i < nSides; i++) {
    const a = ringIds[i];
    const b = ringIds[(i + 1) % nSides];
    const order: 1 | 2 = isAromatic && i % 2 === 0 ? 2 : 1;
    bonds.push({ id: nextBondId(bonds), a, b, order, isAromatic });
  }

  if (typeof effectiveAnchorId === 'number' && atoms.some((a) => a.id === effectiveAnchorId)) {
    bonds.push({
      id: nextBondId(bonds),
      a: effectiveAnchorId,
      b: ringIds[0],
      order: 1,
    });
    const r0 = reconcileAtomHydrogens(atoms, bonds, effectiveAnchorId);
    atoms = r0.atoms;
    bonds = r0.bonds;
  }

  for (const rid of ringIds) {
    const rec = reconcileAtomHydrogens(atoms, bonds, rid);
    atoms = rec.atoms;
    bonds = rec.bonds;
  }

  return { atoms, bonds };
}

export function changeAtomElement(
  atomsIn: Atom3D[],
  bondsIn: Bond3D[],
  atomId: number,
  newElement: string
): GraphMutationResult {
  const { atoms, bonds } = cloneGraph(atomsIn, bondsIn);
  const target = atoms.find((a) => a.id === atomId);
  if (!target) return { atoms: atomsIn, bonds: bondsIn };

  const newMaxVal = getMaxValence(newElement, 0);
  const heavySum = getHeavyBondOrderSum(atoms, bonds, atomId);

  if (heavySum > newMaxVal) {
    return {
      atoms: atomsIn,
      bonds: bondsIn,
      error: `Cannot change ${target.element} #${atomId + 1} to ${newElement}: existing ${heavySum} bond orders exceed ${newElement} max valence (${newMaxVal}).`,
    };
  }

  target.element = newElement;
  target.formalCharge = 0;
  const res = reconcileAtomHydrogens(atoms, bonds, atomId);
  return { ...res, createdAtomId: atomId };
}

export function setAtomFormalCharge(
  atomsIn: Atom3D[],
  bondsIn: Bond3D[],
  atomId: number,
  newCharge: number
): GraphMutationResult {
  const { atoms, bonds } = cloneGraph(atomsIn, bondsIn);
  const target = atoms.find((a) => a.id === atomId);
  if (!target) return { atoms: atomsIn, bonds: bondsIn };

  const newMaxVal = getMaxValence(target.element, newCharge);
  if (target.element === 'H' && newCharge !== 0 && getBondOrderSum(bonds, atomId) > 0) {
    return {
      atoms: atomsIn,
      bonds: bondsIn,
      error: 'Bonded Hydrogen cannot carry a formal charge.',
    };
  }

  const heavySum = getHeavyBondOrderSum(atoms, bonds, atomId);
  if (heavySum > newMaxVal) {
    const chgLabel = newCharge > 0 ? `+${newCharge}` : `${newCharge}`;
    return {
      atoms: atomsIn,
      bonds: bondsIn,
      error: `Cannot set formal charge ${chgLabel} on ${target.element} #${atomId + 1}: ${heavySum} existing bond orders exceed max valence (${newMaxVal}).`,
    };
  }

  target.formalCharge = newCharge;
  return reconcileAtomHydrogens(atoms, bonds, atomId);
}

export function connectOrCycleBond(
  atomsIn: Atom3D[],
  bondsIn: Bond3D[],
  aId: number,
  bId: number,
  forcedOrder?: 1 | 2 | 3
): GraphMutationResult {
  const err = validateConnectOrCycle(atomsIn, bondsIn, aId, bId, forcedOrder);
  if (err) {
    return { atoms: atomsIn, bonds: bondsIn, error: err };
  }

  const { atoms, bonds } = cloneGraph(atomsIn, bondsIn);
  const existing = bonds.find(
    (b) => (b.a === aId && b.b === bId) || (b.a === bId && b.b === aId)
  );

  if (existing) {
    existing.order = forcedOrder ?? (existing.order === 1 ? 2 : existing.order === 2 ? 3 : 1);
    existing.isAromatic = false;
  } else {
    bonds.push({
      id: nextBondId(bonds),
      a: aId,
      b: bId,
      order: forcedOrder ?? 1,
    });
  }

  const s1 = reconcileAtomHydrogens(atoms, bonds, aId);
  const s2 = reconcileAtomHydrogens(s1.atoms, s1.bonds, bId);
  return s2;
}

export function cycleBondOrderById(
  atomsIn: Atom3D[],
  bondsIn: Bond3D[],
  bondId: number,
  forcedOrder?: 1 | 2 | 3
): GraphMutationResult {
  const targetOrig = bondsIn.find((b) => b.id === bondId);
  if (!targetOrig) return { atoms: atomsIn, bonds: bondsIn };

  const err = validateConnectOrCycle(atomsIn, bondsIn, targetOrig.a, targetOrig.b, forcedOrder);
  if (err) {
    return { atoms: atomsIn, bonds: bondsIn, error: err };
  }

  const { atoms, bonds } = cloneGraph(atomsIn, bondsIn);
  const target = bonds.find((b) => b.id === bondId);
  if (!target) return { atoms: atomsIn, bonds: bondsIn };
  target.order = forcedOrder ?? (target.order === 1 ? 2 : target.order === 2 ? 3 : 1);
  target.isAromatic = false;
  const s1 = reconcileAtomHydrogens(atoms, bonds, target.a);
  return reconcileAtomHydrogens(s1.atoms, s1.bonds, target.b);
}

export function deleteAtomFromGraph(
  atomsIn: Atom3D[],
  bondsIn: Bond3D[],
  atomId: number
): { atoms: Atom3D[]; bonds: Bond3D[] } {
  const neighborIds = getNeighborBonds(bondsIn, atomId).map((b) =>
    b.a === atomId ? b.b : b.a
  );
  let atoms = atomsIn.filter((a) => a.id !== atomId).map((a) => ({ ...a }));
  let bonds = bondsIn.filter((b) => b.a !== atomId && b.b !== atomId).map((b) => ({ ...b }));

  // Remove any newly unbonded orphan H atoms
  const bondedIds = new Set<number>();
  for (const b of bonds) {
    bondedIds.add(b.a);
    bondedIds.add(b.b);
  }
  atoms = atoms.filter((a) => !(a.element === 'H' && !bondedIds.has(a.id)));

  for (const nid of neighborIds) {
    if (atoms.some((a) => a.id === nid)) {
      const rec = reconcileAtomHydrogens(atoms, bonds, nid);
      atoms = rec.atoms;
      bonds = rec.bonds;
    }
  }
  return { atoms, bonds };
}

export function deleteBondFromGraph(
  atomsIn: Atom3D[],
  bondsIn: Bond3D[],
  bondId: number
): { atoms: Atom3D[]; bonds: Bond3D[] } {
  const target = bondsIn.find((b) => b.id === bondId);
  if (!target) return { atoms: atomsIn, bonds: bondsIn };
  let atoms = atomsIn.map((a) => ({ ...a }));
  const bonds = bondsIn.filter((b) => b.id !== bondId).map((b) => ({ ...b }));

  // Clean up unbonded orphan H atoms before reconciling heavy atoms
  const bondedIds = new Set<number>();
  for (const b of bonds) {
    bondedIds.add(b.a);
    bondedIds.add(b.b);
  }
  atoms = atoms.filter((a) => !(a.element === 'H' && !bondedIds.has(a.id)));

  let res = { atoms, bonds };
  if (res.atoms.some((a) => a.id === target.a)) {
    res = reconcileAtomHydrogens(res.atoms, res.bonds, target.a);
  }
  if (res.atoms.some((a) => a.id === target.b)) {
    res = reconcileAtomHydrogens(res.atoms, res.bonds, target.b);
  }
  return res;
}

// ======================= Internal Coordinate Measurements & Manipulations =======================

export function measureDistance(a: Atom3D, b: Atom3D): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const dz = b.z - a.z;
  return Number(Math.sqrt(dx * dx + dy * dy + dz * dz).toFixed(3));
}

export function measureAngleDeg(a: Atom3D, b: Atom3D, c: Atom3D): number {
  const v1 = new THREE.Vector3(a.x - b.x, a.y - b.y, a.z - b.z);
  const v2 = new THREE.Vector3(c.x - b.x, c.y - b.y, c.z - b.z);
  if (v1.lengthSq() < 1e-8 || v2.lengthSq() < 1e-8) return 0;
  v1.normalize();
  v2.normalize();
  const dot = Math.max(-1, Math.min(1, v1.dot(v2)));
  return Number(((Math.acos(dot) * 180) / Math.PI).toFixed(2));
}

export function measureDihedralDeg(a: Atom3D, b: Atom3D, c: Atom3D, d: Atom3D): number {
  const b0 = new THREE.Vector3(a.x - b.x, a.y - b.y, a.z - b.z);
  const b1 = new THREE.Vector3(c.x - b.x, c.y - b.y, c.z - b.z);
  const b2 = new THREE.Vector3(d.x - c.x, d.y - c.y, d.z - c.z);
  if (b1.lengthSq() < 1e-8) return 0;
  b1.normalize();
  const v = b0.clone().addScaledVector(b1, -b0.dot(b1));
  const w = b2.clone().addScaledVector(b1, -b2.dot(b1));
  if (v.lengthSq() < 1e-8 || w.lengthSq() < 1e-8) return 0;
  const x = v.dot(w);
  const y = new THREE.Vector3().crossVectors(b1, v).dot(w);
  return Number(((Math.atan2(y, x) * 180) / Math.PI).toFixed(2));
}

/**
 * Finds connected subgraph on `startId` side without crossing `blockedId`.
 * Returns `isCyclic` = true if `blockedId` is still reachable via another ring path.
 */
function collectDownstreamBranch(
  bonds: Bond3D[],
  blockedId: number,
  startId: number
): { branchIds: Set<number>; isCyclic: boolean } {
  const visited = new Set<number>([startId]);
  const queue: number[] = [startId];
  let isCyclic = false;

  while (queue.length > 0) {
    const curr = queue.shift()!;
    for (const b of getNeighborBonds(bonds, curr)) {
      const next = b.a === curr ? b.b : b.a;
      if (curr === startId && next === blockedId) continue;
      if (next === blockedId) {
        isCyclic = true;
        continue;
      }
      if (!visited.has(next)) {
        visited.add(next);
        queue.push(next);
      }
    }
  }
  return { branchIds: visited, isCyclic };
}

export function setBondLength(
  atomsIn: Atom3D[],
  bondsIn: Bond3D[],
  aId: number,
  bId: number,
  newLengthAngstrom: number
): { atoms: Atom3D[]; bonds: Bond3D[] } {
  const { atoms, bonds } = cloneGraph(atomsIn, bondsIn);
  const atomA = atoms.find((a) => a.id === aId);
  const atomB = atoms.find((a) => a.id === bId);
  if (!atomA || !atomB) return { atoms, bonds };

  const clamped = Math.max(0.5, Math.min(4.5, newLengthAngstrom));
  const dir = new THREE.Vector3(atomB.x - atomA.x, atomB.y - atomA.y, atomB.z - atomA.z);
  const oldLen = dir.length();
  if (oldLen < 1e-6) dir.set(1, 0, 0);
  else dir.divideScalar(oldLen);

  const delta = dir.multiplyScalar(clamped - oldLen);
  const { branchIds, isCyclic } = collectDownstreamBranch(bonds, aId, bId);
  const moveSet = isCyclic ? new Set([bId]) : branchIds;

  for (const a of atoms) {
    if (moveSet.has(a.id)) {
      a.x = Number((a.x + delta.x).toFixed(4));
      a.y = Number((a.y + delta.y).toFixed(4));
      a.z = Number((a.z + delta.z).toFixed(4));
    }
  }
  return { atoms, bonds };
}

export function setBondAngleDeg(
  atomsIn: Atom3D[],
  bondsIn: Bond3D[],
  aId: number,
  bId: number,
  cId: number,
  targetDeg: number
): { atoms: Atom3D[]; bonds: Bond3D[] } {
  const { atoms, bonds } = cloneGraph(atomsIn, bondsIn);
  const a = atoms.find((x) => x.id === aId);
  const b = atoms.find((x) => x.id === bId);
  const c = atoms.find((x) => x.id === cId);
  if (!a || !b || !c) return { atoms, bonds };

  const v1 = new THREE.Vector3(a.x - b.x, a.y - b.y, a.z - b.z).normalize();
  const v2 = new THREE.Vector3(c.x - b.x, c.y - b.y, c.z - b.z).normalize();
  const currDeg = (Math.acos(Math.max(-1, Math.min(1, v1.dot(v2)))) * 180) / Math.PI;
  const clampedTarget = Math.max(15, Math.min(179.9, targetDeg));
  const deltaRad = ((clampedTarget - currDeg) * Math.PI) / 180;

  let axis = new THREE.Vector3().crossVectors(v1, v2);
  if (axis.lengthSq() < 1e-7) {
    const ref = Math.abs(v1.y) < 0.9 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0);
    axis = new THREE.Vector3().crossVectors(v1, ref);
  }
  axis.normalize();

  const quat = new THREE.Quaternion().setFromAxisAngle(axis, deltaRad);
  const origin = new THREE.Vector3(b.x, b.y, b.z);
  const { branchIds, isCyclic } = collectDownstreamBranch(bonds, bId, cId);
  const moveSet = isCyclic ? new Set([cId]) : branchIds;

  for (const atom of atoms) {
    if (moveSet.has(atom.id)) {
      const p = new THREE.Vector3(atom.x, atom.y, atom.z).sub(origin).applyQuaternion(quat).add(origin);
      atom.x = Number(p.x.toFixed(4));
      atom.y = Number(p.y.toFixed(4));
      atom.z = Number(p.z.toFixed(4));
    }
  }
  return { atoms, bonds };
}

export function setDihedralAngleDeg(
  atomsIn: Atom3D[],
  bondsIn: Bond3D[],
  aId: number,
  bId: number,
  cId: number,
  dId: number,
  targetDeg: number
): { atoms: Atom3D[]; bonds: Bond3D[] } {
  const { atoms, bonds } = cloneGraph(atomsIn, bondsIn);
  const a = atoms.find((x) => x.id === aId);
  const b = atoms.find((x) => x.id === bId);
  const c = atoms.find((x) => x.id === cId);
  const d = atoms.find((x) => x.id === dId);
  if (!a || !b || !c || !d) return { atoms, bonds };

  const currDeg = measureDihedralDeg(a, b, c, d);
  const deltaRad = ((targetDeg - currDeg) * Math.PI) / 180;
  const axis = new THREE.Vector3(c.x - b.x, c.y - b.y, c.z - b.z);
  if (axis.lengthSq() < 1e-8) return { atoms, bonds };
  axis.normalize();

  const quat = new THREE.Quaternion().setFromAxisAngle(axis, deltaRad);
  const origin = new THREE.Vector3(c.x, c.y, c.z);

  const { branchIds, isCyclic } = collectDownstreamBranch(bonds, bId, cId);
  // Rotate atoms on the C->D side (excluding C itself)
  const moveSet = isCyclic ? new Set([dId]) : new Set(Array.from(branchIds).filter((id) => id !== cId));

  for (const atom of atoms) {
    if (moveSet.has(atom.id)) {
      const p = new THREE.Vector3(atom.x, atom.y, atom.z).sub(origin).applyQuaternion(quat).add(origin);
      atom.x = Number(p.x.toFixed(4));
      atom.y = Number(p.y.toFixed(4));
      atom.z = Number(p.z.toFixed(4));
    }
  }
  return { atoms, bonds };
}
