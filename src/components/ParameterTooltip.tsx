import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

interface TooltipDefinition {
  title: string;
  description: string;
}

export const PARAMETER_EXPLANATIONS: Record<string, TooltipDefinition> = {
  // Physicochemical
  formula: {
    title: 'Molecular Formula',
    description:
      'Elemental composition in Hill order (Carbon first, Hydrogen second, then remaining elements alphabetically).',
  },
  molecular_weight: {
    title: 'Molecular Weight (MW)',
    description:
      'Sum of standard atomic weights of all atoms in the molecule (g/mol). Values between 150 and 500 g/mol generally favor oral absorption.',
  },
  heavy_atoms: {
    title: 'Heavy Atoms',
    description: 'Total count of all non-hydrogen atoms in the molecule.',
  },
  aromatic_heavy_atoms: {
    title: 'Aromatic Heavy Atoms',
    description:
      'Number of non-hydrogen atoms belonging to aromatic ring systems (e.g., benzene has 6).',
  },
  fraction_csp3: {
    title: 'Fraction Csp3',
    description:
      'Ratio of sp3-hybridized carbons to total carbons, indicating three-dimensionality and saturation (preferred ≥ 0.25).',
  },
  rotatable_bonds: {
    title: 'Rotatable Bonds',
    description:
      'Single non-ring bonds between non-hydrogen atoms, excluding amide C–N bonds (preferred ≤ 9 for oral bioavailability).',
  },
  h_bond_acceptors: {
    title: 'H-Bond Acceptors (HBA)',
    description:
      'Count of hydrogen-bond accepting atoms (Lipinski counts total N + O atoms; Lipinski limit ≤ 10).',
  },
  h_bond_donors: {
    title: 'H-Bond Donors (HBD)',
    description:
      'Count of hydrogen-bond donating groups such as –OH and –NH (Lipinski limit ≤ 5).',
  },
  molar_refractivity: {
    title: 'Molar Refractivity (MR)',
    description:
      'Measure of molecular volume and electronic polarizability calculated by the Wildman–Crippen atomic contribution method (cm³/mol).',
  },
  tpsa: {
    title: 'Topological Polar Surface Area (TPSA)',
    description:
      'Surface area summed over polar atoms (oxygen, nitrogen, and attached hydrogens) in Å². Oral bioavailability generally favors ≤ 140 Å².',
  },

  // Lipophilicity
  ilogp: {
    title: 'iLOGP',
    description:
      'Physics-based n-octanol/water partition coefficient derived from Generalized Born and solvent-accessible surface area solvation free energies.',
  },
  xlogp3: {
    title: 'XLOGP3',
    description:
      'Atom-additive LogP model calibrated against an experimental reference training database of organic compounds.',
  },
  wlogp: {
    title: 'WLOGP',
    description:
      'Wildman–Crippen atom-contribution method estimating n-octanol/water lipophilicity from 68 chemical atom types.',
  },
  mlogp: {
    title: 'MLOGP',
    description:
      'Moriguchi 13-parameter topological regression model of LogP used in Lipinski’s Rule of 5 (threshold ≤ 4.15).',
  },
  mannhold: {
    title: 'Mannhold LogP',
    description:
      'Fragment-free topological lipophilicity estimate derived from the counts of carbon and heteroatoms.',
  },
  silicos_it: {
    title: 'SILICOS-IT LogP',
    description:
      'Hybrid fragmental and topological LogP model from the Filter-it descriptor engine.',
  },
  consensus_logp: {
    title: 'Consensus Log Po/w',
    description:
      'Arithmetic mean and standard deviation across the active computed n-octanol/water lipophilicity models.',
  },

  // Water Solubility
  esol: {
    title: 'Log S (ESOL)',
    description:
      'Delaney topological model estimating aqueous molar solubility (Log S) from WLOGP, molecular weight, rotatable bonds, and aromatic proportion.',
  },
  ali: {
    title: 'Log S (Ali)',
    description:
      'Melting-point-free aqueous solubility estimate calculated from WLOGP and TPSA.',
  },
  silicos_sol: {
    title: 'Log S (SILICOS-IT)',
    description:
      'Fragment-based aqueous solubility descriptor from the Filter-it engine.',
  },
  solubility_class: {
    title: 'Solubility Class',
    description:
      'Aqueous solubility scale from Log S: Insoluble (< −10), Poorly soluble (−10 to −6), Moderately soluble (−6 to −4), Soluble (−4 to −2), Very soluble (−2 to 0), Highly soluble (> 0).',
  },

  // Pharmacokinetics
  gi_absorption: {
    title: 'GI Absorption',
    description:
      'Prediction of passive human intestinal absorption based on the BOILED-Egg white ellipse in TPSA vs. WLOGP space.',
  },
  bbb_permeant: {
    title: 'BBB Permeant',
    description:
      'Prediction of passive blood–brain barrier penetration based on the BOILED-Egg yolk ellipse in TPSA vs. WLOGP space.',
  },
  pgp_substrate: {
    title: 'P-gp Substrate',
    description:
      'Likelihood of active efflux by P-glycoprotein (ABCB1) estimated via the Didziapetris Rule of 4 (N+O ≥ 8 and MW > 400).',
  },
  cyp_inhibition: {
    title: 'CYP450 Inhibition Risk',
    description:
      'Pharmacophore and physicochemical screen for potential inhibition across major hepatic cytochrome P450 isoforms.',
  },
  skin_permeation: {
    title: 'Skin Permeation (Log Kp)',
    description:
      'Potts–Guy estimate of human stratum corneum permeability coefficient (cm/s) from WLOGP and molecular weight; more negative values indicate lower permeation.',
  },

  // Drug-likeness
  lipinski: {
    title: 'Lipinski Rule of 5',
    description:
      'Oral drug-likeness criteria: MW ≤ 500, MLOGP ≤ 4.15, H-bond donors ≤ 5, and H-bond acceptors ≤ 10 (passes with ≤ 1 violation).',
  },
  ghose: {
    title: 'Ghose Filter',
    description:
      'Drug-likeness bounds requiring 160 ≤ MW ≤ 480, −0.4 ≤ WLOGP ≤ 5.6, 40 ≤ MR ≤ 130, and 20 ≤ total atoms ≤ 70.',
  },
  veber: {
    title: 'Veber Rule',
    description:
      'Oral bioavailability rule requiring rotatable bonds ≤ 10 and TPSA ≤ 140 Å².',
  },
  egan: {
    title: 'Egan Rule',
    description:
      'Passive intestinal absorption filter requiring WLOGP ≤ 5.88 and TPSA ≤ 131.6 Å².',
  },
  muegge: {
    title: 'Muegge Filter',
    description:
      'Pharmacophore drug-likeness filter checking molecular weight (200–600), WLOGP (−2 to 5), TPSA (≤ 150 Å²), rings, heteroatoms, and H-bonding.',
  },
  bioavailability_score: {
    title: 'Bioavailability Score',
    description:
      'Estimated probability of ≥ 10% oral bioavailability in rat based on Lipinski compliance and TPSA for anionic species.',
  },

  // Medicinal Chemistry
  pains: {
    title: 'PAINS Alerts',
    description:
      'Substructure screen for Pan-Assay Interference Compounds known to cause non-specific assay artifacts.',
  },
  brenk: {
    title: 'Brenk Alerts',
    description:
      'Substructure screen for chemically reactive, metabolically unstable, or potentially toxic functional groups.',
  },
  leadlikeness: {
    title: 'Lead-likeness',
    description:
      'Criteria suited for hit-to-lead optimization: 250 ≤ MW ≤ 350, WLOGP ≤ 3.5, and rotatable bonds ≤ 7.',
  },
  synthetic_accessibility: {
    title: 'Synthetic Accessibility Score',
    description:
      'Estimated synthetic complexity from 1 (very easy to synthesize) to 10 (very complex) based on rings, stereocenters, macrocycles, and molecular size.',
  },
};

export const InfoTooltip: React.FC<{ paramKey: string; align?: 'left' | 'right' }> = ({
  paramKey,
  align = 'left',
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [coords, setCoords] = useState<{ top: number; left: number; ready: boolean }>({
    top: -9999,
    left: -9999,
    ready: false,
  });

  const triggerRef = useRef<HTMLButtonElement>(null);
  const tooltipRef = useRef<HTMLSpanElement>(null);

  const info = PARAMETER_EXPLANATIONS[paramKey];

  const updatePosition = useCallback(() => {
    const trigger = triggerRef.current;
    const tip = tooltipRef.current;
    if (!trigger || !tip) return;

    const rect = trigger.getBoundingClientRect();
    const tipRect = tip.getBoundingClientRect();
    const pad = 10;
    const gap = 8;

    let left = align === 'right' ? rect.left - tipRect.width - gap : rect.right + gap;

    if (left + tipRect.width > window.innerWidth - pad) {
      const flippedLeft = rect.left - tipRect.width - gap;
      left =
        flippedLeft >= pad
          ? flippedLeft
          : Math.max(pad, window.innerWidth - tipRect.width - pad);
    }
    if (left < pad) {
      const flippedRight = rect.right + gap;
      left =
        flippedRight + tipRect.width <= window.innerWidth - pad
          ? flippedRight
          : pad;
    }

    let top = rect.top - 4;
    if (top + tipRect.height > window.innerHeight - pad) {
      top = Math.max(pad, window.innerHeight - tipRect.height - pad);
    }
    if (top < pad) {
      top = pad;
    }

    setCoords({ top, left, ready: true });
  }, [align]);

  useLayoutEffect(() => {
    if (!isOpen) {
      setCoords((prev) => (prev.ready ? { top: -9999, left: -9999, ready: false } : prev));
      return;
    }
    updatePosition();
  }, [isOpen, updatePosition]);

  useEffect(() => {
    if (!isOpen) return;

    const handleScrollOrResize = () => updatePosition();
    const handlePointerDown = (e: PointerEvent) => {
      if (triggerRef.current && !triggerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };

    window.addEventListener('scroll', handleScrollOrResize, true);
    window.addEventListener('resize', handleScrollOrResize);
    window.addEventListener('pointerdown', handlePointerDown);

    return () => {
      window.removeEventListener('scroll', handleScrollOrResize, true);
      window.removeEventListener('resize', handleScrollOrResize);
      window.removeEventListener('pointerdown', handlePointerDown);
    };
  }, [isOpen, updatePosition]);

  if (!info) return null;

  return (
    <span className="relative inline-flex items-center ml-1 text-[#5d788c]">
      <button
        ref={triggerRef}
        type="button"
        className="w-3.5 h-3.5 rounded-full inline-flex items-center justify-center text-[9.5px] font-medium text-[#476478] hover:text-[#0f767a] bg-[#e0eff3]/85 hover:bg-[#cde6ec] transition-colors focus:outline-none cursor-pointer"
        onMouseEnter={() => setIsOpen(true)}
        onMouseLeave={() => setIsOpen(false)}
        onFocus={() => setIsOpen(true)}
        onBlur={() => setIsOpen(false)}
        onClick={(e) => {
          e.stopPropagation();
          setIsOpen((prev) => !prev);
        }}
        aria-label={`Info about ${info.title}`}
      >
        ?
      </button>

      {isOpen &&
        typeof document !== 'undefined' &&
        createPortal(
          <span
            ref={tooltipRef}
            role="tooltip"
            style={{
              position: 'fixed',
              top: `${coords.top}px`,
              left: `${coords.left}px`,
              visibility: coords.ready ? 'visible' : 'hidden',
            }}
            className="z-[9999] w-64 p-3 bg-[#fafafa] border border-[#d4d4d8] rounded-none shadow-[0_4px_14px_rgba(0,0,0,0.12)] font-sans text-left text-[#111111] pointer-events-none"
          >
            <strong className="block font-semibold text-[12px] text-[#0a0a0a] leading-snug mb-1">
              {info.title}
            </strong>
            <span className="block font-normal text-[11.5px] text-[#1f1f1f] leading-relaxed">
              {info.description}
            </span>
          </span>,
          document.body
        )}
    </span>
  );
};
