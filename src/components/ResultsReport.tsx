import React, { useEffect, useRef, useState } from 'react';
import { motion, MotionValue, useMotionValue, useReducedMotion } from 'motion/react';
import {
  ChevronDown,
  ChevronRight,
} from 'lucide-react';
import {
  FunctionalGroupHit,
  MolecularProfileData,
  MoleculeAnalysis,
} from '../types';
import { BioavailabilityRadar } from './BioavailabilityRadar';
import { BoiledEggPlot } from './BoiledEggPlot';
import { BatchSummaryTable } from './BatchSummaryTable';
import { InfoTooltip } from './ParameterTooltip';
import { Molecule3DViewer } from './Molecule3DViewer';

interface ResultsReportProps {
  molecules: MoleculeAnalysis[];
  selectedIndex: number;
  onSelectIndex: (index: number) => void;
  onClose: () => void;
  onScrollToEditor?: () => void;
  scrollProgress?: MotionValue<number>;
  activeWorkspaceProfile?: MolecularProfileData | null;
}

type ResultsTab =
  | 'overview'
  | 'physicochemical'
  | 'absorption_distribution'
  | 'metabolism_excretion'
  | 'druglikeness';

function formatSpacingOps(text: string): string {
  return text.replace(/([A-Za-z0-9])(<=|>=|<|>)(-?[A-Za-z0-9])/g, '$1 $2 $3');
}

function formatRuleResult(raw: string): string {
  const trimmed = raw.trim();
  if (trimmed === 'Yes; 0 violation') return 'Yes';
  const match = trimmed.match(/^(Yes|No);\s*(\d+\s+violations?):\s*(.+)$/i);
  if (match) {
    return `${match[1]} (${match[2]}: ${formatSpacingOps(match[3])})`;
  }
  return formatSpacingOps(trimmed);
}

function formatAlertResult(raw: string): string {
  const trimmed = raw.trim();
  if (trimmed === '0 alert') return '0 alerts';
  return trimmed;
}

function formatAlertCountOnly(raw: string): string {
  const trimmed = raw.trim();
  if (trimmed === '0 alert') return '0 alerts';
  const match = trimmed.match(/^(\d+\s+alerts?)\b/i);
  return match ? match[1] : trimmed;
}

function formatCypPrediction(raw: string): string {
  return raw
    .replace(' (Likely)', '')
    .replace(' (Borderline)', '')
    .replace(' (Unlikely)', '');
}

function formatSolubilityUnits(raw: string): string {
  return raw.replace(/\s*;\s*/g, '; ').replace(/mg\/ml/g, 'mg/mL').replace(/mol\/l/g, 'mol/L');
}

export const ResultsReport: React.FC<ResultsReportProps> = React.memo(({
  molecules,
  selectedIndex,
  onSelectIndex,
  onClose,
  onScrollToEditor,
  scrollProgress,
  activeWorkspaceProfile,
}) => {
  const [viewMode, setViewMode] = useState<'sheet' | 'matrix'>('sheet');
  const [activeTab, setActiveTab] = useState<ResultsTab>('overview');
  const [structureMode, setStructureMode] = useState<'3d' | '2d'>('3d');
  const [copiedSmiles, setCopiedSmiles] = useState(false);
  const [copiedInchi, setCopiedInchi] = useState(false);
  const [zoomStructureModal, setZoomStructureModal] = useState(false);
  const [showExtraDescriptors, setShowExtraDescriptors] = useState(false);
  const [showProvenance, setShowProvenance] = useState(false);
  const [showNotesExpanded, setShowNotesExpanded] = useState(false);

  // Cached 3D profiles by canonical_smiles so switching molecules is instant
  const profileCacheRef = useRef<Map<string, MolecularProfileData>>(new Map());
  const [mol3DProfile, setMol3DProfile] = useState<MolecularProfileData | null>(null);
  const [loading3D, setLoading3D] = useState(false);
  const [activeFg, setActiveFg] = useState<FunctionalGroupHit | null>(null);

  const fallbackScrollProgress = useMotionValue(0);
  void scrollProgress;
  void fallbackScrollProgress;
  const prefersReduced = useReducedMotion();

  const mol = molecules[selectedIndex] || molecules[0];

  useEffect(() => {
    if (!mol) return;
    setActiveFg(null);

    // Use live workspace 3D profile directly if it matches the selected canonical SMILES
    if (
      activeWorkspaceProfile &&
      activeWorkspaceProfile.canonicalSmiles === mol.canonical_smiles
    ) {
      profileCacheRef.current.set(mol.canonical_smiles, activeWorkspaceProfile);
      setMol3DProfile(activeWorkspaceProfile);
      return;
    }

    const cached = profileCacheRef.current.get(mol.canonical_smiles);
    if (cached) {
      setMol3DProfile(cached);
      return;
    }

    let cancelled = false;
    setLoading3D(true);
    fetch('/api/molecule/from-input', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        smiles: mol.canonical_smiles,
        name: mol.compound_name,
      }),
    })
      .then((r) => r.json())
      .then((data) => {
        if (cancelled) return;
        if (data?.success && data.profile) {
          profileCacheRef.current.set(mol.canonical_smiles, data.profile);
          setMol3DProfile(data.profile);
        } else {
          setMol3DProfile(null);
        }
      })
      .catch(() => {
        if (!cancelled) setMol3DProfile(null);
      })
      .finally(() => {
        if (!cancelled) setLoading3D(false);
      });

    return () => {
      cancelled = true;
    };
  }, [mol?.canonical_smiles, mol?.compound_name, activeWorkspaceProfile]);

  if (!mol) return null;

  const handleCopySmiles = () => {
    navigator.clipboard.writeText(mol.canonical_smiles);
    setCopiedSmiles(true);
    setTimeout(() => setCopiedSmiles(false), 2000);
  };

  const handleCopyInchi = () => {
    if (!mol.inchi) return;
    navigator.clipboard.writeText(mol.inchi);
    setCopiedInchi(true);
    setTimeout(() => setCopiedInchi(false), 2000);
  };

  const handleDownloadSVG = () => {
    const blob = new Blob([mol.structure_svg], { type: 'image/svg+xml' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${mol.compound_name.replace(/[^a-zA-Z0-9_-]/g, '_')}_2D.svg`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const handleDownloadMolfile = (fmt: 'mol' | 'sdf' = 'mol') => {
    const text =
      fmt === 'sdf'
        ? mol3DProfile?.sdf3d || `${mol.molblock || ''}\n$$$$\n`
        : mol3DProfile?.molblock3d || mol.molblock;
    if (!text) return;
    const blob = new Blob([text], {
      type: fmt === 'sdf' ? 'chemical/x-mdl-sdfile' : 'chemical/x-mdl-molfile',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${mol.compound_name.replace(/[^a-zA-Z0-9_-]/g, '_')}.${fmt}`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const handleExportCSV = () => {
    const headers = [
      'Compound Name',
      'Validation Type',
      'Applicability Domain',
      'Domain Reasons',
      'Canonical SMILES',
      'InChI',
      'Formula',
      'Net Charge',
      'Stereocenters (Total/Unspec)',
      'MW (g/mol)',
      'Exact Mass (Da)',
      'Heavy Atoms',
      'Arom Heavy Atoms',
      'Fraction Csp3',
      'Rotatable Bonds',
      'HBA (N+O)',
      'HBA (RDKit)',
      'HBD',
      'MR',
      'TPSA (Å²)',
      'WLOGP',
      'MLOGP',
      'Mannhold LogP',
      'iLOGP',
      'XLOGP3',
      'SILICOS-IT LogP',
      'Consensus LogP',
      'Consensus SD',
      'ESOL Log S',
      'ESOL Class',
      'Ali Log S',
      'Ali Class',
      'GI Absorption',
      'BBB Permeant',
      'P-gp Substrate',
      'CYP1A2 Risk',
      'CYP2C19 Risk',
      'CYP2C9 Risk',
      'CYP2D6 Risk',
      'CYP3A4 Risk',
      'Log Kp (cm/s)',
      'Lipinski',
      'Ghose',
      'Veber',
      'Egan',
      'Muegge',
      'Bioavailability Score',
      'PAINS Alerts',
      'Brenk Alerts',
      'Leadlikeness',
      'Synthetic Accessibility',
    ];

    const rows = molecules.map((m) => [
      `"${m.compound_name.replace(/"/g, '""')}"`,
      'Computationally Predicted',
      `"${m.applicability_domain.status}"`,
      `"${m.applicability_domain.reasons.join('; ').replace(/"/g, '""')}"`,
      `"${m.canonical_smiles.replace(/"/g, '""')}"`,
      `"${(m.inchi || '').replace(/"/g, '""')}"`,
      m.physicochemical.formula,
      m.applicability_domain.net_charge,
      `${m.applicability_domain.stereocenters_total}/${m.applicability_domain.stereocenters_unspecified}`,
      m.physicochemical.molecular_weight,
      m.physicochemical.exact_mass,
      m.physicochemical.heavy_atoms,
      m.physicochemical.aromatic_heavy_atoms,
      m.physicochemical.fraction_csp3,
      m.physicochemical.rotatable_bonds,
      m.physicochemical.h_bond_acceptors,
      m.physicochemical.h_bond_acceptors_rdkit,
      m.physicochemical.h_bond_donors,
      m.physicochemical.molar_refractivity,
      m.physicochemical.tpsa,
      m.lipophilicity.wlogp,
      m.lipophilicity.mlogp,
      m.lipophilicity.mannhold_logp,
      m.lipophilicity.ilogp ?? 'N/A',
      m.lipophilicity.xlogp3 ?? 'N/A',
      m.lipophilicity.silicos_it ?? 'N/A',
      m.lipophilicity.consensus_logp,
      m.lipophilicity.consensus_sd,
      m.water_solubility.esol.logs ?? 'N/A',
      `"${m.water_solubility.esol.class_name}"`,
      m.water_solubility.ali.logs ?? 'N/A',
      `"${m.water_solubility.ali.class_name}"`,
      m.pharmacokinetics.gi_absorption,
      m.pharmacokinetics.bbb_permeant,
      m.pharmacokinetics.pgp_substrate,
      m.pharmacokinetics.cyp1a2_inhibitor,
      m.pharmacokinetics.cyp2c19_inhibitor,
      m.pharmacokinetics.cyp2c9_inhibitor,
      m.pharmacokinetics.cyp2d6_inhibitor,
      m.pharmacokinetics.cyp3a4_inhibitor,
      `"${m.pharmacokinetics.skin_permeation_log_kp}"`,
      `"${m.druglikeness.lipinski.replace(/"/g, '""')}"`,
      `"${m.druglikeness.ghose.replace(/"/g, '""')}"`,
      `"${m.druglikeness.veber.replace(/"/g, '""')}"`,
      `"${m.druglikeness.egan.replace(/"/g, '""')}"`,
      `"${m.druglikeness.muegge.replace(/"/g, '""')}"`,
      m.druglikeness.bioavailability_score,
      `"${m.medicinal_chemistry.pains.replace(/"/g, '""')}"`,
      `"${m.medicinal_chemistry.brenk.replace(/"/g, '""')}"`,
      `"${m.medicinal_chemistry.leadlikeness.replace(/"/g, '""')}"`,
      m.medicinal_chemistry.synthetic_accessibility,
    ]);

    const csvText = '\uFEFF' + [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csvText], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `molecularis_analysis_${Date.now()}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const domainStatus = mol.applicability_domain.status;

  const tabs: Array<{ id: ResultsTab; label: string }> = [
    { id: 'overview', label: 'Overview' },
    { id: 'physicochemical', label: 'Physicochemical' },
    { id: 'absorption_distribution', label: 'Absorption & Distribution' },
    { id: 'metabolism_excretion', label: 'Metabolism & Excretion' },
    { id: 'druglikeness', label: 'Drug-Likeness & MedChem' },
  ];

  const notesCount = mol.applicability_domain.reasons.length + mol.scientific_notes.length;

  return (
    <div className="w-full text-[#0f2438] font-sans">
      {/* Top Toolbar */}
      <div className="no-print flex items-center justify-between mb-3 px-0.5 text-xs flex-wrap gap-2">
        <div className="flex items-center gap-2 flex-wrap">
          {molecules.length > 1 && (
            <div className="glass-toolbar flex items-center p-0.5 rounded-lg border border-[#c6e1e8]">
              <button
                type="button"
                onClick={() => setViewMode('sheet')}
                className={`h-7 px-3 rounded-md text-[12.5px] transition-colors cursor-pointer ${
                  viewMode === 'sheet'
                    ? 'bg-white text-[#0d7a7f] shadow-2xs font-semibold'
                    : 'text-[#2e4b5f] hover:text-[#0c2235] font-medium'
                }`}
              >
                Detailed Sheet
              </button>
              <button
                type="button"
                onClick={() => setViewMode('matrix')}
                className={`h-7 px-3 rounded-md text-[12.5px] transition-colors cursor-pointer ${
                  viewMode === 'matrix'
                    ? 'bg-white text-[#0d7a7f] shadow-2xs font-semibold'
                    : 'text-[#2e4b5f] hover:text-[#0c2235] font-medium'
                }`}
              >
                Comparative Matrix ({molecules.length})
              </button>
            </div>
          )}

          {molecules.length > 1 && viewMode !== 'matrix' && (
            <div className="glass-toolbar flex items-center gap-0.5 p-0.5 rounded-lg border border-[#c6e1e8]">
              <button
                type="button"
                onClick={() => onSelectIndex(Math.max(0, selectedIndex - 1))}
                disabled={selectedIndex === 0}
                className="h-7 px-2.5 rounded-md text-[12px] font-medium text-[#355064] hover:bg-white disabled:opacity-30 cursor-pointer"
              >
                Prev
              </button>
              <select
                value={selectedIndex}
                onChange={(e) => onSelectIndex(Number(e.target.value))}
                aria-label="Select compound"
                className="h-7 px-2 bg-white/95 border border-[#cde3e9] rounded-md text-[12px] font-medium text-[#0f2438] cursor-pointer max-w-[190px]"
              >
                {molecules.map((m, idx) => (
                  <option key={idx} value={idx}>
                    {idx + 1}/{molecules.length} — {m.compound_name}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => onSelectIndex(Math.min(molecules.length - 1, selectedIndex + 1))}
                disabled={selectedIndex === molecules.length - 1}
                className="h-7 px-2.5 rounded-md text-[12px] font-medium text-[#355064] hover:bg-white disabled:opacity-30 cursor-pointer"
              >
                Next
              </button>
            </div>
          )}
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={handleExportCSV}
            className="glass-btn h-8 px-3.5 rounded-lg text-[12.5px] font-medium cursor-pointer"
          >
            Export CSV
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="glass-btn h-8 px-3.5 rounded-lg text-[12.5px] font-medium cursor-pointer"
          >
            Export PDF
          </button>
          {onScrollToEditor && (
            <button
              type="button"
              onClick={onScrollToEditor}
              className="glass-btn-teal h-8 px-3.5 rounded-lg text-[12.5px] font-semibold cursor-pointer"
            >
              Back to 3D Editor
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            className="glass-btn h-8 px-3.5 rounded-lg text-[12.5px] text-[#3e5c70] hover:text-[#0c2235] font-medium cursor-pointer"
          >
            Close
          </button>
        </div>
      </div>

      {viewMode === 'matrix' ? (
        <BatchSummaryTable
          molecules={molecules}
          selectedIndex={selectedIndex}
          onSelectIndex={onSelectIndex}
          onOpenDetailedCard={(idx) => {
            onSelectIndex(idx);
            setViewMode('sheet');
          }}
        />
      ) : (
        <motion.div
          initial={prefersReduced ? false : { opacity: 0, y: 10, scale: 0.992 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ duration: 0.4, ease: [0.16, 1, 0.3, 1] }}
          className="glass-panel rounded-2xl overflow-hidden print-visible"
        >
          {/* Compound Identity & Applicability Header */}
          <div className="glass-toolbar px-4 py-2.5 border-b border-[#c8e2ea] flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2.5">
              <h2 className="text-[16px] font-bold tracking-tight text-[#0c2235]">
                {mol.compound_name}
              </h2>
              <span className="inline-flex items-center px-2.5 py-0.5 bg-[#fafafa] border border-[#d4d4d8] rounded-none shadow-[0_2px_8px_rgba(0,0,0,0.08)] font-sans text-[11px] font-semibold text-[#0a0a0a]">
                {domainStatus}
              </span>
            </div>
          </div>

          {/* Identifiers & Compact Applicability Notes Strip */}
          <div className="px-4 py-2 bg-white/60 border-b border-[#d5e7ec] flex flex-wrap items-center justify-between gap-2 text-[11.5px]">
            <div className="flex items-center gap-2 min-w-0 flex-1">
              <span className="font-semibold text-[#18364c] shrink-0">SMILES:</span>
              <span className="font-sans text-[#0f2438] truncate select-all">
                {mol.canonical_smiles}
              </span>
              <button
                type="button"
                onClick={handleCopySmiles}
                className="glass-btn px-2 py-0.5 rounded text-[11px] font-medium shrink-0 cursor-pointer"
              >
                {copiedSmiles ? 'Copied' : 'Copy'}
              </button>
              {mol.inchi && (
                <button
                  type="button"
                  onClick={handleCopyInchi}
                  className="glass-btn px-2 py-0.5 rounded text-[11px] font-medium shrink-0 cursor-pointer"
                  title={mol.inchi}
                >
                  {copiedInchi ? 'InChI Copied' : 'Copy InChI'}
                </button>
              )}
            </div>

            {notesCount > 0 && (
              <button
                type="button"
                onClick={() => setShowNotesExpanded((v) => !v)}
                className="inline-flex items-center gap-1 text-[11.5px] font-medium text-amber-800 hover:underline cursor-pointer shrink-0"
              >
                <span>
                  {notesCount} Note{notesCount > 1 ? 's' : ''}
                </span>
                {showNotesExpanded ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
              </button>
            )}
          </div>

          {showNotesExpanded && notesCount > 0 && (
            <div className="px-4 py-2.5 bg-amber-50/45 border-b border-[#d5e7ec] space-y-1 text-[11.5px]">
              {mol.applicability_domain.reasons.map((reason, idx) => (
                <div key={`dom-${idx}`} className="text-rose-800">
                  <strong>Domain Check:</strong> {reason}
                </div>
              ))}
              {mol.scientific_notes.map((note, idx) => (
                <div key={`note-${idx}`} className="text-[#2c475a]">
                  <strong className="text-[#0c2235]">{note.title}:</strong> {note.detail}
                </div>
              ))}
            </div>
          )}

          {/* Clean 5-Section Navigation Bar */}
          <div className="no-print px-4 py-2 bg-[#eef7fa]/85 border-b border-[#c8e2ea] flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1">
              {tabs.map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`h-8 px-3 rounded-lg text-[12px] font-semibold transition-colors cursor-pointer ${
                    activeTab === tab.id
                      ? 'bg-[#0d7a7f] text-white shadow-2xs'
                      : 'bg-white/85 text-[#2e4b5f] border border-[#cde3e9] hover:text-[#0c2235]'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-1.5 text-[11.5px]">
              <button
                type="button"
                onClick={handleDownloadSVG}
                className="glass-btn h-7 px-2.5 rounded-md font-medium cursor-pointer"
              >
                Save SVG
              </button>
              {(mol3DProfile?.molblock3d || mol.molblock) && (
                <>
                  <button
                    type="button"
                    onClick={() => handleDownloadMolfile('mol')}
                    className="glass-btn h-7 px-2.5 rounded-md font-medium cursor-pointer"
                  >
                    Save .MOL
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDownloadMolfile('sdf')}
                    className="glass-btn h-7 px-2.5 rounded-md font-medium cursor-pointer"
                  >
                    Save .SDF
                  </button>
                </>
              )}
            </div>
          </div>

          {/* ===================== TAB 1: OVERVIEW & VISUAL ANALYTICS ===================== */}
          <div className={activeTab === 'overview' ? 'block p-4 space-y-4 text-xs' : 'hidden print:block p-4 space-y-4 text-xs'}>
              {/* Top Executive KPI Strip */}
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
                <div className="p-3 bg-[#fafafa] border border-[#d4d4d8] rounded-none shadow-[0_2px_8px_rgba(0,0,0,0.08)]">
                  <div className="text-[11.5px] text-[#3f3f46] font-medium">Consensus LogP</div>
                  <div className="text-[15px] font-semibold text-[#0a0a0a] mt-0.5">
                    {mol.lipophilicity.consensus_logp.toFixed(2)}
                  </div>
                </div>
                <div className="p-3 bg-[#fafafa] border border-[#d4d4d8] rounded-none shadow-[0_2px_8px_rgba(0,0,0,0.08)]">
                  <div className="text-[11.5px] text-[#3f3f46] font-medium">ESOL Solubility</div>
                  <div className="text-[15px] font-semibold text-[#0a0a0a] mt-0.5">
                    {mol.water_solubility.esol.logs !== null ? mol.water_solubility.esol.logs.toFixed(2) : 'N/A'}
                  </div>
                </div>
                <div className="p-3 bg-[#fafafa] border border-[#d4d4d8] rounded-none shadow-[0_2px_8px_rgba(0,0,0,0.08)]">
                  <div className="text-[11.5px] text-[#3f3f46] font-medium">GI Absorption</div>
                  <div className="text-[15px] font-semibold text-[#0a0a0a] mt-0.5">
                    {mol.pharmacokinetics.gi_absorption}
                  </div>
                </div>
                <div className="p-3 bg-[#fafafa] border border-[#d4d4d8] rounded-none shadow-[0_2px_8px_rgba(0,0,0,0.08)]">
                  <div className="text-[11.5px] text-[#3f3f46] font-medium">BBB Permeant</div>
                  <div className="text-[15px] font-semibold text-[#0a0a0a] mt-0.5">
                    {mol.pharmacokinetics.bbb_permeant}
                  </div>
                </div>
                <div className="p-3 bg-[#fafafa] border border-[#d4d4d8] rounded-none shadow-[0_2px_8px_rgba(0,0,0,0.08)]">
                  <div className="text-[11.5px] text-[#3f3f46] font-medium">Bioavailability</div>
                  <div className="text-[15px] font-semibold text-[#0a0a0a] mt-0.5">
                    {mol.druglikeness.bioavailability_score}
                  </div>
                </div>
                <div className="p-3 bg-[#fafafa] border border-[#d4d4d8] rounded-none shadow-[0_2px_8px_rgba(0,0,0,0.08)]">
                  <div className="text-[11.5px] text-[#3f3f46] font-medium">PAINS Alerts</div>
                  <div className="text-[15px] font-semibold text-[#0a0a0a] mt-0.5 truncate">
                    {formatAlertCountOnly(mol.medicinal_chemistry.pains)}
                  </div>
                </div>
              </div>

              {/* Three Visual Analytics Columns: 3D Structure + Bioavailability Radar + BOILED-Egg */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-3.5 items-start">
                {/* Interactive 3D / 2D Structure */}
                <div className="lg:col-span-4 bg-[#fafafa] border border-[#d4d4d8] rounded-none shadow-[0_2px_8px_rgba(0,0,0,0.08)] overflow-hidden">
                  <div className="px-3.5 py-2 bg-[#f4f4f5] border-b border-[#d4d4d8] flex items-center justify-between">
                    <span className="font-semibold text-[12px] text-[#0a0a0a]">
                      Structure
                    </span>
                    <div className="inline-flex border border-[#d4d4d8] bg-white overflow-hidden text-[11px]">
                      <button
                        type="button"
                        onClick={() => setStructureMode('3d')}
                        className={`px-2 py-0.5 font-semibold cursor-pointer ${
                          structureMode === '3d' ? 'bg-[#0a0a0a] text-white' : 'text-[#27272a]'
                        }`}
                      >
                        3D
                      </button>
                      <button
                        type="button"
                        onClick={() => setStructureMode('2d')}
                        className={`px-2 py-0.5 font-semibold cursor-pointer ${
                          structureMode === '2d' ? 'bg-[#0a0a0a] text-white' : 'text-[#27272a]'
                        }`}
                      >
                        2D
                      </button>
                    </div>
                  </div>

                  <div className="p-2.5 space-y-2">
                    {structureMode === '3d' ? (
                      <>
                        <div className="print:hidden">
                          {mol3DProfile && mol3DProfile.atoms3d.length > 0 ? (
                            <Molecule3DViewer
                              atoms={mol3DProfile.atoms3d}
                              bonds={mol3DProfile.bonds3d}
                              highlightAtomIndices={activeFg?.atomIndices}
                              highlightBondIndices={activeFg?.bondIndices}
                              heightClass="h-[225px]"
                            />
                          ) : (
                            <div className="h-[255px] flex items-center justify-center text-[#3f3f46] bg-white border border-[#d4d4d8]">
                              {loading3D ? 'Generating 3D conformer...' : '3D coordinates unavailable'}
                            </div>
                          )}
                        </div>
                        <div
                          className="hidden print:flex w-full h-[220px] bg-white border border-[#d4d4d8] items-center justify-center"
                          dangerouslySetInnerHTML={{ __html: mol.structure_svg }}
                        />
                      </>
                    ) : (
                      <div
                        className="w-full h-[255px] bg-white border border-[#d4d4d8] flex items-center justify-center cursor-pointer"
                        onClick={() => setZoomStructureModal(true)}
                        dangerouslySetInnerHTML={{ __html: mol.structure_svg }}
                      />
                    )}

                    {/* Functional Group Highlighting */}
                    {mol3DProfile && mol3DProfile.functionalGroups.length > 0 && (
                      <div className="pt-1 space-y-1.5">
                        <div className="text-[11px] font-semibold text-[#0a0a0a]">
                          Functional Groups
                        </div>
                        <div className="flex flex-wrap gap-1">
                          {mol3DProfile.functionalGroups.map((fg) => {
                            const selected = activeFg?.id === fg.id;
                            return (
                              <button
                                key={fg.id}
                                type="button"
                                onClick={() => setActiveFg(selected ? null : fg)}
                                className={`px-2 py-0.5 border text-[11px] font-medium cursor-pointer transition-colors ${
                                  selected
                                    ? 'bg-[#0a0a0a] text-white border-[#0a0a0a]'
                                    : 'bg-white text-[#1f1f1f] border-[#d4d4d8] hover:border-[#0a0a0a]'
                                }`}
                              >
                                {fg.name}
                              </button>
                            );
                          })}
                        </div>
                        {activeFg && (
                          <div className="text-[11px] text-[#1f1f1f] bg-white border border-[#d4d4d8] px-2.5 py-1.5">
                            {activeFg.description}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </div>

                {/* Bioavailability Radar (Exact Preserved Geometry) */}
                <div className="lg:col-span-4 bg-[#fafafa] border border-[#d4d4d8] rounded-none shadow-[0_2px_8px_rgba(0,0,0,0.08)] overflow-hidden flex flex-col items-center">
                  <div className="w-full px-3.5 py-2 bg-[#f4f4f5] text-[#0a0a0a] font-semibold text-[12px] border-b border-[#d4d4d8] text-center">
                    Bioavailability Radar
                  </div>
                  <div className="p-2.5 flex justify-center w-full">
                    <BioavailabilityRadar radarData={mol.radar} compoundName={mol.compound_name} />
                  </div>
                </div>

                {/* BOILED-Egg Model (Exact Preserved Geometry) */}
                <div className="lg:col-span-4 bg-[#fafafa] border border-[#d4d4d8] rounded-none shadow-[0_2px_8px_rgba(0,0,0,0.08)] overflow-hidden flex flex-col items-center">
                  <div className="w-full px-3.5 py-2 bg-[#f4f4f5] text-[#0a0a0a] font-semibold text-[12px] border-b border-[#d4d4d8] text-center">
                    BOILED-Egg Model
                  </div>
                  <div className="p-2.5 flex justify-center w-full">
                    <BoiledEggPlot
                      eggData={mol.boiled_egg}
                      compoundName={mol.compound_name}
                      allMolecules={molecules}
                      selectedIndex={selectedIndex}
                      onSelectIndex={onSelectIndex}
                    />
                  </div>
                </div>
              </div>
          </div>

          {/* ===================== TAB 2: PHYSICOCHEMICAL PROPERTIES ===================== */}
          <div className={activeTab === 'physicochemical' ? 'block p-4 space-y-4 text-xs' : 'hidden print:block p-4 space-y-4 text-xs border-t border-[#d5e7ec]'}>
            <div className="hidden print:block font-bold text-[13px] text-[#0c2235] uppercase tracking-wider">Physicochemical Properties</div>
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-3.5 items-start">
                {/* Core Physicochemical Table */}
                <div className="bg-[#fafafa] border border-[#d4d4d8] rounded-none shadow-[0_2px_8px_rgba(0,0,0,0.08)] overflow-hidden">
                  <div className="px-3.5 py-2 bg-[#f4f4f5] text-[#0a0a0a] font-semibold text-[12px] border-b border-[#d4d4d8]">
                    Physicochemical Descriptors
                  </div>
                  <div className="divide-y divide-[#e4e4e7]">
                    <div className="flex justify-between items-center px-3.5 py-2">
                      <span className="text-[#27272a] flex items-center">Molecular Formula <InfoTooltip paramKey="formula" /></span>
                      <span className="font-semibold text-[#0a0a0a]">{mol.physicochemical.formula}</span>
                    </div>
                    <div className="flex justify-between items-center px-3.5 py-2">
                      <span className="text-[#27272a] flex items-center">Molecular Weight <InfoTooltip paramKey="molecular_weight" /></span>
                      <span className="font-semibold text-[#0a0a0a]">{mol.physicochemical.molecular_weight.toFixed(2)} g/mol</span>
                    </div>
                    <div className="flex justify-between items-center px-3.5 py-2">
                      <span className="text-[#27272a] flex items-center">TPSA <InfoTooltip paramKey="tpsa" /></span>
                      <span className="font-semibold text-[#0a0a0a]">{mol.physicochemical.tpsa.toFixed(2)} Å²</span>
                    </div>
                    <div className="flex justify-between items-center px-3.5 py-2">
                      <span className="text-[#27272a] flex items-center">H-Bond Donors <InfoTooltip paramKey="h_bond_donors" /></span>
                      <span className="font-semibold text-[#0a0a0a]">{mol.physicochemical.h_bond_donors}</span>
                    </div>
                    <div className="flex justify-between items-center px-3.5 py-2">
                      <span className="text-[#27272a] flex items-center">H-Bond Acceptors <InfoTooltip paramKey="h_bond_acceptors" /></span>
                      <span className="font-semibold text-[#0a0a0a]">{mol.physicochemical.h_bond_acceptors} / {mol.physicochemical.h_bond_acceptors_rdkit}</span>
                    </div>
                    <div className="flex justify-between items-center px-3.5 py-2">
                      <span className="text-[#27272a] flex items-center">Rotatable Bonds <InfoTooltip paramKey="rotatable_bonds" /></span>
                      <span className="font-semibold text-[#0a0a0a]">{mol.physicochemical.rotatable_bonds}</span>
                    </div>
                    <div className="flex justify-between items-center px-3.5 py-2">
                      <span className="text-[#27272a] flex items-center">Fraction Csp3 <InfoTooltip paramKey="fraction_csp3" /></span>
                      <span className="font-semibold text-[#0a0a0a]">{mol.physicochemical.fraction_csp3.toFixed(2)}</span>
                    </div>
                  </div>

                  {/* Progressive disclosure for secondary graph descriptors */}
                  <button
                    type="button"
                    onClick={() => setShowExtraDescriptors((v) => !v)}
                    className="w-full px-3.5 py-2 bg-[#f4f4f5] border-t border-[#d4d4d8] flex items-center justify-between text-[11.5px] font-medium text-[#0a0a0a] hover:bg-[#ececef] cursor-pointer"
                  >
                    <span>Additional Graph Descriptors</span>
                    {showExtraDescriptors ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronRight className="w-3.5 h-3.5" />}
                  </button>
                  {showExtraDescriptors && (
                    <div className="divide-y divide-[#e4e4e7] bg-[#fafafa] border-t border-[#d4d4d8]">
                      <div className="flex justify-between items-center px-3.5 py-1.5">
                        <span className="text-[#27272a]">Exact Monoisotopic Mass</span>
                        <span className="font-semibold text-[#0a0a0a]">{mol.physicochemical.exact_mass.toFixed(4)} Da</span>
                      </div>
                      <div className="flex justify-between items-center px-3.5 py-1.5">
                        <span className="text-[#27272a]">Heavy / Total Atoms</span>
                        <span className="font-semibold text-[#0a0a0a]">{mol.physicochemical.heavy_atoms} / {mol.physicochemical.total_atoms}</span>
                      </div>
                      <div className="flex justify-between items-center px-3.5 py-1.5">
                        <span className="text-[#27272a]">Aromatic Heavy Atoms</span>
                        <span className="font-semibold text-[#0a0a0a]">{mol.physicochemical.aromatic_heavy_atoms}</span>
                      </div>
                      <div className="flex justify-between items-center px-3.5 py-1.5">
                        <span className="text-[#27272a]">Rings (Aromatic)</span>
                        <span className="font-semibold text-[#0a0a0a]">{mol.physicochemical.num_rings} ({mol.physicochemical.num_aromatic_rings})</span>
                      </div>
                      <div className="flex justify-between items-center px-3.5 py-1.5">
                        <span className="text-[#27272a]">Molar Refractivity</span>
                        <span className="font-semibold text-[#0a0a0a]">{mol.physicochemical.molar_refractivity.toFixed(2)} cm³/mol</span>
                      </div>
                    </div>
                  )}
                </div>

                {/* Lipophilicity Models */}
                <div className="bg-[#fafafa] border border-[#d4d4d8] rounded-none shadow-[0_2px_8px_rgba(0,0,0,0.08)] overflow-hidden">
                  <div className="px-3.5 py-2 bg-[#f4f4f5] text-[#0a0a0a] font-semibold text-[12px] border-b border-[#d4d4d8]">
                    Lipophilicity (Log Po/w)
                  </div>
                  <div className="divide-y divide-[#e4e4e7]">
                    {mol.lipophilicity.models
                      .filter((model) => model.status === 'computed' && model.value !== null)
                      .map((model) => (
                        <div key={model.key} className="px-3.5 py-2 flex justify-between items-center">
                          <span className="text-[#27272a] flex items-center">
                            {model.label}
                            <InfoTooltip paramKey={model.key} />
                          </span>
                          <span className="font-semibold text-[#0a0a0a]">{model.value!.toFixed(2)}</span>
                        </div>
                      ))}
                    <div className="flex justify-between items-center px-3.5 py-2 bg-[#f4f4f5]">
                      <span className="font-semibold text-[#0a0a0a] flex items-center">
                        Consensus Log Po/w <InfoTooltip paramKey="consensus_logp" />
                      </span>
                      <span className="font-semibold text-[#0a0a0a]">
                        {mol.lipophilicity.consensus_logp.toFixed(2)} ± {mol.lipophilicity.consensus_sd.toFixed(2)}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Water Solubility Models */}
                <div className="bg-[#fafafa] border border-[#d4d4d8] rounded-none shadow-[0_2px_8px_rgba(0,0,0,0.08)] overflow-hidden">
                  <div className="px-3.5 py-2 bg-[#f4f4f5] text-[#0a0a0a] font-semibold text-[12px] border-b border-[#d4d4d8]">
                    Aqueous Solubility (Log S)
                  </div>
                  <div className="divide-y divide-[#e4e4e7]">
                    <div className="px-3.5 py-2 space-y-1">
                      <div className="flex justify-between items-center">
                        <span className="font-medium text-[#0a0a0a] flex items-center">
                          Log S (ESOL) <InfoTooltip paramKey="esol" align="right" />
                        </span>
                        <span className="font-semibold text-[#0a0a0a]">
                          {mol.water_solubility.esol.logs !== null ? mol.water_solubility.esol.logs.toFixed(2) : 'N/A'}
                        </span>
                      </div>
                      <div className="flex justify-between items-center">
                        <span className="text-[#27272a]">Solubility</span>
                        <span className="font-medium text-[#0a0a0a]">{formatSolubilityUnits(mol.water_solubility.esol.solubility)}</span>
                      </div>
                      <div className="flex justify-between items-center">
                        <span className="text-[#27272a]">Class</span>
                        <span className="font-semibold text-[#0a0a0a]">{mol.water_solubility.esol.class_name}</span>
                      </div>
                    </div>

                    <div className="px-3.5 py-2 space-y-1">
                      <div className="flex justify-between items-center">
                        <span className="font-medium text-[#0a0a0a] flex items-center">
                          Log S (Ali) <InfoTooltip paramKey="ali" align="right" />
                        </span>
                        <span className="font-semibold text-[#0a0a0a]">
                          {mol.water_solubility.ali.logs !== null ? mol.water_solubility.ali.logs.toFixed(2) : 'N/A'}
                        </span>
                      </div>
                      <div className="flex justify-between items-center">
                        <span className="text-[#27272a]">Solubility</span>
                        <span className="font-medium text-[#0a0a0a]">{formatSolubilityUnits(mol.water_solubility.ali.solubility)}</span>
                      </div>
                      <div className="flex justify-between items-center">
                        <span className="text-[#27272a]">Class</span>
                        <span className="font-semibold text-[#0a0a0a]">{mol.water_solubility.ali.class_name}</span>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
          </div>

          {/* ===================== TAB 3: ABSORPTION & DISTRIBUTION ===================== */}
          <div className={activeTab === 'absorption_distribution' ? 'block p-4 space-y-4 text-xs' : 'hidden print:block p-4 space-y-4 text-xs border-t border-[#d5e7ec]'}>
            <div className="hidden print:block font-bold text-[13px] text-[#0c2235] uppercase tracking-wider">Absorption &amp; Distribution</div>
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-3.5 items-start">
                {/* Absorption */}
                <div className="lg:col-span-4 bg-[#fafafa] border border-[#d4d4d8] rounded-none shadow-[0_2px_8px_rgba(0,0,0,0.08)] overflow-hidden">
                  <div className="px-3.5 py-2 bg-[#f4f4f5] text-[#0a0a0a] font-semibold text-[12px] border-b border-[#d4d4d8]">
                    Absorption
                  </div>
                  <div className="divide-y divide-[#e4e4e7]">
                    <div className="px-3.5 py-2 flex justify-between items-center">
                      <span className="text-[#27272a] flex items-center">GI Absorption <InfoTooltip paramKey="gi_absorption" /></span>
                      <span className="font-semibold text-[#0a0a0a]">{mol.pharmacokinetics.gi_absorption}</span>
                    </div>
                    <div className="px-3.5 py-2 flex justify-between items-center">
                      <span className="text-[#27272a] flex items-center">Bioavailability Score <InfoTooltip paramKey="bioavailability_score" /></span>
                      <span className="font-semibold text-[#0a0a0a]">{mol.druglikeness.bioavailability_score}</span>
                    </div>
                    <div className="px-3.5 py-2 flex justify-between items-center">
                      <span className="text-[#27272a] flex items-center">Skin Permeation (Log Kp) <InfoTooltip paramKey="skin_permeation" /></span>
                      <span className="font-semibold text-[#0a0a0a]">{mol.pharmacokinetics.skin_permeation_log_kp}</span>
                    </div>
                  </div>
                </div>

                {/* Distribution */}
                <div className="lg:col-span-4 bg-[#fafafa] border border-[#d4d4d8] rounded-none shadow-[0_2px_8px_rgba(0,0,0,0.08)] overflow-hidden">
                  <div className="px-3.5 py-2 bg-[#f4f4f5] text-[#0a0a0a] font-semibold text-[12px] border-b border-[#d4d4d8]">
                    Distribution
                  </div>
                  <div className="divide-y divide-[#e4e4e7]">
                    <div className="px-3.5 py-2 flex justify-between items-center">
                      <span className="text-[#27272a] flex items-center">BBB Permeant <InfoTooltip paramKey="bbb_permeant" /></span>
                      <span className="font-semibold text-[#0a0a0a]">{mol.pharmacokinetics.bbb_permeant}</span>
                    </div>
                    <div className="px-3.5 py-2 flex justify-between items-center">
                      <span className="text-[#27272a] flex items-center">P-gp Substrate <InfoTooltip paramKey="pgp_substrate" /></span>
                      <span className="font-semibold text-[#0a0a0a]">{mol.pharmacokinetics.pgp_substrate}</span>
                    </div>
                  </div>
                </div>

                {/* BOILED-Egg Diagram */}
                <div className="lg:col-span-4 bg-[#fafafa] border border-[#d4d4d8] rounded-none shadow-[0_2px_8px_rgba(0,0,0,0.08)] overflow-hidden flex flex-col items-center">
                  <div className="w-full px-3.5 py-2 bg-[#f4f4f5] text-[#0a0a0a] font-semibold text-[12px] border-b border-[#d4d4d8] text-center">
                    BOILED-Egg Model
                  </div>
                  <div className="p-2.5">
                    <BoiledEggPlot
                      eggData={mol.boiled_egg}
                      compoundName={mol.compound_name}
                      allMolecules={molecules}
                      selectedIndex={selectedIndex}
                      onSelectIndex={onSelectIndex}
                    />
                  </div>
                </div>
              </div>
          </div>

          {/* ===================== TAB 4: METABOLISM & EXCRETION ===================== */}
          <div className={activeTab === 'metabolism_excretion' ? 'block p-4 space-y-4 text-xs' : 'hidden print:block p-4 space-y-4 text-xs border-t border-[#d5e7ec]'}>
            <div className="hidden print:block font-bold text-[13px] text-[#0c2235] uppercase tracking-wider">Metabolism &amp; Excretion</div>
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-3.5 items-start">
                {/* Metabolism: CYP450 Risk */}
                <div className="lg:col-span-7 bg-[#fafafa] border border-[#d4d4d8] rounded-none shadow-[0_2px_8px_rgba(0,0,0,0.08)] overflow-hidden">
                  <div className="px-3.5 py-2 bg-[#f4f4f5] text-[#0a0a0a] font-semibold text-[12px] border-b border-[#d4d4d8] flex items-center">
                    <span className="flex items-center">
                      CYP450 Metabolism
                      <InfoTooltip paramKey="cyp_inhibition" />
                    </span>
                  </div>
                  <div className="divide-y divide-[#e4e4e7]">
                    {mol.pharmacokinetics.cyp_details.map((cyp) => (
                      <div key={cyp.isoform} className="px-3.5 py-2 flex justify-between items-center">
                        <span className="text-[#27272a]">{cyp.isoform} Inhibitor</span>
                        <span className="font-semibold text-[#0a0a0a]">
                          {formatCypPrediction(cyp.prediction)}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Excretion */}
                <div className="lg:col-span-5 bg-[#fafafa] border border-[#d4d4d8] rounded-none shadow-[0_2px_8px_rgba(0,0,0,0.08)] overflow-hidden">
                  <div className="px-3.5 py-2 bg-[#f4f4f5] text-[#0a0a0a] font-semibold text-[12px] border-b border-[#d4d4d8]">
                    Excretion
                  </div>
                  <div className="divide-y divide-[#e4e4e7]">
                    <div className="px-3.5 py-2 flex justify-between items-center">
                      <span className="text-[#27272a] flex items-center">P-gp Efflux <InfoTooltip paramKey="pgp_substrate" /></span>
                      <span className="font-semibold text-[#0a0a0a]">{mol.pharmacokinetics.pgp_substrate}</span>
                    </div>
                  </div>
                </div>
              </div>
          </div>

          {/* ===================== TAB 5: DRUG-LIKENESS & MEDICINAL CHEMISTRY ===================== */}
          <div className={activeTab === 'druglikeness' ? 'block p-4 space-y-4 text-xs' : 'hidden print:block p-4 space-y-4 text-xs border-t border-[#d5e7ec]'}>
            <div className="hidden print:block font-bold text-[13px] text-[#0c2235] uppercase tracking-wider">Drug-Likeness &amp; Medicinal Chemistry</div>
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-3.5 items-start">
                {/* Drug-Likeness Rules */}
                <div className="lg:col-span-4 bg-[#fafafa] border border-[#d4d4d8] rounded-none shadow-[0_2px_8px_rgba(0,0,0,0.08)] overflow-hidden">
                  <div className="px-3.5 py-2 bg-[#f4f4f5] text-[#0a0a0a] font-semibold text-[12px] border-b border-[#d4d4d8]">
                    Drug-Likeness Filters
                  </div>
                  <div className="divide-y divide-[#e4e4e7]">
                    <div className="flex justify-between items-center px-3.5 py-2 gap-2">
                      <span className="text-[#27272a] flex items-center">Lipinski Rule of 5 <InfoTooltip paramKey="lipinski" /></span>
                      <span className="font-semibold text-right text-[#0a0a0a]">
                        {formatRuleResult(mol.druglikeness.lipinski)}
                      </span>
                    </div>
                    <div className="flex justify-between items-center px-3.5 py-2 gap-2">
                      <span className="text-[#27272a] flex items-center">Ghose Filter <InfoTooltip paramKey="ghose" /></span>
                      <span className="font-semibold text-right text-[#0a0a0a]">{formatRuleResult(mol.druglikeness.ghose)}</span>
                    </div>
                    <div className="flex justify-between items-center px-3.5 py-2 gap-2">
                      <span className="text-[#27272a] flex items-center">Veber Rule <InfoTooltip paramKey="veber" /></span>
                      <span className="font-semibold text-right text-[#0a0a0a]">{formatRuleResult(mol.druglikeness.veber)}</span>
                    </div>
                    <div className="flex justify-between items-center px-3.5 py-2 gap-2">
                      <span className="text-[#27272a] flex items-center">Egan Rule <InfoTooltip paramKey="egan" /></span>
                      <span className="font-semibold text-right text-[#0a0a0a]">{formatRuleResult(mol.druglikeness.egan)}</span>
                    </div>
                    <div className="flex justify-between items-center px-3.5 py-2 gap-2">
                      <span className="text-[#27272a] flex items-center">Muegge Filter <InfoTooltip paramKey="muegge" /></span>
                      <span className="font-semibold text-right text-[#0a0a0a]">{formatRuleResult(mol.druglikeness.muegge)}</span>
                    </div>
                    <div className="px-3.5 py-2 bg-[#f4f4f5] flex justify-between items-center">
                      <span className="font-semibold text-[#0a0a0a] flex items-center">
                        Bioavailability Score <InfoTooltip paramKey="bioavailability_score" />
                      </span>
                      <span className="font-semibold text-[#0a0a0a]">{mol.druglikeness.bioavailability_score}</span>
                    </div>
                  </div>
                </div>

                {/* Medicinal Chemistry Alerts & Complexity */}
                <div className="lg:col-span-4 bg-[#fafafa] border border-[#d4d4d8] rounded-none shadow-[0_2px_8px_rgba(0,0,0,0.08)] overflow-hidden">
                  <div className="px-3.5 py-2 bg-[#f4f4f5] text-[#0a0a0a] font-semibold text-[12px] border-b border-[#d4d4d8]">
                    Medicinal Chemistry
                  </div>
                  <div className="divide-y divide-[#e4e4e7]">
                    <div className="px-3.5 py-2">
                      <div className="flex justify-between items-center gap-2">
                        <span className="text-[#27272a] flex items-center">PAINS Alerts <InfoTooltip paramKey="pains" /></span>
                        <span className="font-semibold text-right text-[#0a0a0a]">
                          {formatAlertResult(mol.medicinal_chemistry.pains)}
                        </span>
                      </div>
                      {mol.medicinal_chemistry.pains_details.length > 0 && (
                        <ul className="mt-1 text-[11px] text-[#27272a] list-disc pl-4">
                          {mol.medicinal_chemistry.pains_details.map((d, i) => <li key={i}>{d}</li>)}
                        </ul>
                      )}
                    </div>
                    <div className="px-3.5 py-2">
                      <div className="flex justify-between items-center gap-2">
                        <span className="text-[#27272a] flex items-center">Brenk Alerts <InfoTooltip paramKey="brenk" /></span>
                        <span className="font-semibold text-right text-[#0a0a0a]">
                          {formatAlertResult(mol.medicinal_chemistry.brenk)}
                        </span>
                      </div>
                      {mol.medicinal_chemistry.brenk_details.length > 0 && (
                        <ul className="mt-1 text-[11px] text-[#27272a] list-disc pl-4">
                          {mol.medicinal_chemistry.brenk_details.map((d, i) => <li key={i}>{d}</li>)}
                        </ul>
                      )}
                    </div>
                    <div className="flex justify-between items-center px-3.5 py-2 gap-2">
                      <span className="text-[#27272a] flex items-center">Lead-Likeness <InfoTooltip paramKey="leadlikeness" /></span>
                      <span className="font-semibold text-right text-[#0a0a0a]">{formatRuleResult(mol.medicinal_chemistry.leadlikeness)}</span>
                    </div>
                    <div className="px-3.5 py-2 flex justify-between items-center">
                      <span className="text-[#27272a] flex items-center">Synthetic Accessibility <InfoTooltip paramKey="synthetic_accessibility" /></span>
                      <span className="font-semibold text-[#0a0a0a]">{mol.medicinal_chemistry.synthetic_accessibility} / 10</span>
                    </div>
                  </div>
                </div>

                {/* Bioavailability Radar */}
                <div className="lg:col-span-4 bg-[#fafafa] border border-[#d4d4d8] rounded-none shadow-[0_2px_8px_rgba(0,0,0,0.08)] overflow-hidden flex flex-col items-center">
                  <div className="w-full px-3.5 py-2 bg-[#f4f4f5] text-[#0a0a0a] font-semibold text-[12px] border-b border-[#d4d4d8] text-center">
                    Bioavailability Radar
                  </div>
                  <div className="p-2.5">
                    <BioavailabilityRadar radarData={mol.radar} compoundName={mol.compound_name} />
                  </div>
                </div>
              </div>

              {/* Collapsible Model Provenance */}
              <div className="bg-[#fafafa] border border-[#d4d4d8] rounded-none shadow-[0_2px_8px_rgba(0,0,0,0.08)] overflow-hidden">
                <button
                  type="button"
                  onClick={() => setShowProvenance((v) => !v)}
                  className="w-full px-3.5 py-2 bg-[#f4f4f5] flex items-center justify-between text-[12px] font-semibold text-[#0a0a0a] cursor-pointer hover:bg-[#ececef]"
                >
                  <span>Model Provenance ({mol.provenance.length})</span>
                  {showProvenance ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
                </button>
                {showProvenance && (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-[11.5px]">
                      <thead className="bg-[#f4f4f5] text-[#0a0a0a] border-y border-[#d4d4d8]">
                        <tr>
                          <th className="py-1.5 px-3 font-semibold">Parameter</th>
                          <th className="py-1.5 px-3 font-semibold">Value</th>
                          <th className="py-1.5 px-3 font-semibold">Method &amp; Citation</th>
                          <th className="py-1.5 px-3 font-semibold">Confidence</th>
                          <th className="py-1.5 px-3 font-semibold">Scope</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#e4e4e7]">
                        {mol.provenance.map((p, idx) => (
                          <tr key={idx}>
                            <td className="py-1.5 px-3 font-medium text-[#0a0a0a]">{p.parameter}</td>
                            <td className="py-1.5 px-3 font-sans text-[#0a0a0a] font-semibold">{p.value}</td>
                            <td className="py-1.5 px-3 text-[#27272a]">
                              <div>{p.model}</div>
                              <div className="text-[11px] text-[#3f3f46]">{p.reference}</div>
                            </td>
                            <td className="py-1.5 px-3 text-[#27272a]">{p.confidence}</td>
                            <td className="py-1.5 px-3 text-[#3f3f46]">{p.limitations}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
          </div>

        </motion.div>
      )}

      {/* 2D Chemical Structure Zoom Modal */}
      {zoomStructureModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#0c2030]/45 backdrop-blur-xs p-4"
          onClick={() => setZoomStructureModal(false)}
        >
          <div
            className="glass-panel-strong p-5 rounded-2xl max-w-lg w-full flex flex-col items-center font-sans"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="w-full flex justify-between items-center pb-3 mb-4 border-b border-[#cfe3e9]">
              <h3 className="font-bold text-[15px] tracking-tight text-[#0c2235]">{mol.compound_name}</h3>
              <button
                type="button"
                onClick={() => setZoomStructureModal(false)}
                className="glass-btn px-3 py-1 rounded-lg text-[12px] font-medium cursor-pointer"
              >
                Close
              </button>
            </div>
            <div
              className="w-full h-[320px] flex items-center justify-center bg-white rounded-xl border border-[#cde3e9]"
              dangerouslySetInnerHTML={{ __html: mol.structure_svg }}
            />
            <div className="w-full mt-4 pt-3 border-t border-[#cfe3e9] flex flex-col gap-2.5">
              <div className="text-[12.5px] text-[#0c2235] font-sans break-all select-all">
                {mol.canonical_smiles}
              </div>
              <div className="flex items-center justify-between pt-1 text-xs">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleDownloadSVG}
                    className="glass-btn h-8 px-3 rounded-lg text-[12px] font-medium cursor-pointer"
                  >
                    Save SVG
                  </button>
                  {mol.molblock && (
                    <button
                      type="button"
                      onClick={() => handleDownloadMolfile('mol')}
                      className="glass-btn h-8 px-3 rounded-lg text-[12px] font-medium cursor-pointer"
                    >
                      Save .MOL
                    </button>
                  )}
                </div>
                <button
                  type="button"
                  onClick={handleCopySmiles}
                  className="glass-btn-teal h-8 px-3 rounded-lg text-[12px] font-semibold cursor-pointer"
                >
                  {copiedSmiles ? 'Copied!' : 'Copy SMILES'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
});
