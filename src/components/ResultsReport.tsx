import React, { useState } from 'react';
import { motion, MotionValue, useMotionValue, useTransform, useReducedMotion } from 'motion/react';
import { MoleculeAnalysis } from '../types';
import { BioavailabilityRadar } from './BioavailabilityRadar';
import { BoiledEggPlot } from './BoiledEggPlot';
import { BatchSummaryTable } from './BatchSummaryTable';
import { InfoTooltip } from './ParameterTooltip';
import { ScrollReveal } from './ScrollReveal';

interface ResultsReportProps {
  molecules: MoleculeAnalysis[];
  selectedIndex: number;
  onSelectIndex: (index: number) => void;
  onClose: () => void;
  onScrollToEditor?: () => void;
  scrollProgress?: MotionValue<number>;
}

export const ResultsReport: React.FC<ResultsReportProps> = ({
  molecules,
  selectedIndex,
  onSelectIndex,
  onClose,
  onScrollToEditor,
  scrollProgress,
}) => {
  const [viewMode, setViewMode] = useState<'sheet' | 'matrix'>('sheet');
  const [copiedSmiles, setCopiedSmiles] = useState(false);
  const [copiedInchi, setCopiedInchi] = useState(false);
  const [activeCenterTab, setActiveCenterTab] = useState<'both' | 'radar' | 'egg'>('both');
  const [zoomStructureModal, setZoomStructureModal] = useState(false);
  const [showCypRationales, setShowCypRationales] = useState(false);

  const fallbackScrollProgress = useMotionValue(0);
  const prefersReduced = useReducedMotion();
  const centerParallaxY = useTransform(scrollProgress ?? fallbackScrollProgress, [0, 1], [5, -5]);

  const mol = molecules[selectedIndex] || molecules[0];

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

  const handleDownloadMolfile = () => {
    if (!mol.molblock) return;
    const blob = new Blob([mol.molblock], { type: 'chemical/x-mdl-molfile' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${mol.compound_name.replace(/[^a-zA-Z0-9_-]/g, '_')}.mol`;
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
      'Synthetic Accessibility'
    ];

    const rows = molecules.map(m => [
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
      m.medicinal_chemistry.synthetic_accessibility
    ]);

    const csvText = '\uFEFF' + [headers.join(','), ...rows.map(r => r.join(','))].join('\n');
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

  const handlePrintPDF = () => {
    window.print();
  };

  const domainStatus = mol.applicability_domain.status;
  const domainWarningStyle =
    domainStatus === 'Borderline'
      ? 'text-amber-800 border-amber-300 bg-amber-50/75'
      : 'text-rose-800 border-rose-300 bg-rose-50/75';

  return (
    <div className="w-full text-[#0f2438] font-sans">
      {/* Top Toolbar */}
      <div className="no-print flex items-center justify-between mb-3 px-0.5 text-xs flex-wrap gap-2">
        {/* Left: View Mode Segmented Control & Unified Molecule Selector */}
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
                className="h-7 px-2.5 flex items-center justify-center hover:bg-white rounded-md text-[12px] font-medium text-[#355064] hover:text-[#0f2438] disabled:opacity-30 disabled:hover:bg-transparent cursor-pointer transition-colors"
                title="Previous molecule"
                aria-label="Previous molecule"
              >
                Prev
              </button>
              <select
                value={selectedIndex}
                onChange={(e) => onSelectIndex(Number(e.target.value))}
                aria-label="Select compound"
                className="h-7 px-2 bg-white/95 border border-[#cde3e9] rounded-md text-[12px] font-medium text-[#0f2438] focus:outline-none focus:border-[#0f767a] cursor-pointer max-w-[190px]"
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
                className="h-7 px-2.5 flex items-center justify-center hover:bg-white rounded-md text-[12px] font-medium text-[#355064] hover:text-[#0f2438] disabled:opacity-30 disabled:hover:bg-transparent cursor-pointer transition-colors"
                title="Next molecule"
                aria-label="Next molecule"
              >
                Next
              </button>
            </div>
          )}
        </div>

        {/* Right: Global Export & Navigation Actions */}
        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={handleExportCSV}
            className="glass-btn h-8 px-3.5 rounded-lg text-[12.5px] font-medium cursor-pointer"
            title="Download full analysis as CSV spreadsheet"
          >
            Export CSV
          </button>
          <button
            type="button"
            onClick={handlePrintPDF}
            className="glass-btn h-8 px-3.5 rounded-lg text-[12.5px] font-medium cursor-pointer"
            title="Export printable PDF report"
          >
            Export PDF
          </button>
          {onScrollToEditor && (
            <button
              type="button"
              onClick={onScrollToEditor}
              className="glass-btn-teal h-8 px-3.5 rounded-lg text-[12.5px] font-semibold cursor-pointer"
              title="Return to Molecular Workspace without closing results"
            >
              Back to Editor
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            className="glass-btn h-8 px-3.5 rounded-lg text-[12.5px] text-[#3e5c70] hover:text-[#0c2235] font-medium cursor-pointer"
            title="Close analysis results"
          >
            Close
          </button>
        </div>
      </div>

      {/* Conditional View Rendering */}
      {viewMode === 'matrix' ? (
        <ScrollReveal>
          <BatchSummaryTable
            molecules={molecules}
            selectedIndex={selectedIndex}
            onSelectIndex={onSelectIndex}
            onOpenDetailedCard={(idx) => {
              onSelectIndex(idx);
              setViewMode('sheet');
            }}
          />
        </ScrollReveal>
      ) : (
        /* Main Scientific Sheet */
        <motion.div
          initial={prefersReduced ? false : { opacity: 0, y: 10, scale: 0.992 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          transition={{ duration: 0.44, ease: [0.16, 1, 0.3, 1] }}
          className="glass-panel rounded-2xl overflow-hidden print-visible"
        >
          {/* Compound Identity Header */}
          <div className="glass-toolbar flex flex-wrap items-center justify-between gap-2 px-4 h-12 border-b border-[#c8e2ea]">
            <h2 className="text-[16px] font-bold tracking-tight text-[#0c2235]">
              {mol.compound_name}
            </h2>
          </div>

          {/* Structure Integrity Strip */}
          <div className="glass-toolbar px-4 py-2 border-b border-[#d5e7ec] flex flex-wrap items-center gap-x-4 gap-y-1 text-[12px]">
            {domainStatus !== 'In Domain' && (
              <div className={`px-2 py-0.5 border rounded-md font-semibold ${domainWarningStyle}`}>
                {domainStatus}
              </div>
            )}
            <div className="text-[#4e6b7f]">
              <span>Formal Charge:</span>{' '}
              <span className="font-semibold text-[#0f2438]">
                {mol.applicability_domain.net_charge > 0
                  ? `+${mol.applicability_domain.net_charge}`
                  : mol.applicability_domain.net_charge}
              </span>
            </div>
            <div className="text-[#4e6b7f]">
              <span>Stereocenters:</span>{' '}
              <span className="font-semibold text-[#0f2438]">
                {mol.applicability_domain.stereocenters_total} total
                {mol.applicability_domain.stereocenters_unspecified > 0
                  ? ` (${mol.applicability_domain.stereocenters_unspecified} unspecified)`
                  : ''}
              </span>
            </div>
            {mol.applicability_domain.salt_stripped && (
              <div className="text-amber-800 font-medium">
                Salt/Counterion stripped ({mol.applicability_domain.original_fragment_count} fragments -&gt; largest organic parent evaluated)
              </div>
            )}
          </div>

          {/* Scientific Explanations & Domain Limitations Callout */}
          {(mol.applicability_domain.reasons.length > 0 || mol.scientific_notes.length > 0) && (
            <div className="px-4 py-2 bg-white/50 border-b border-[#d5e7ec] space-y-1 text-[12px] leading-snug">
              {mol.applicability_domain.reasons.map((reason, idx) => (
                <div key={`dom-${idx}`} className="text-rose-800">
                  <strong>Domain Check:</strong> {reason}
                </div>
              ))}
              {mol.scientific_notes.map((note, idx) => (
                <div
                  key={`note-${idx}`}
                  className={
                    note.level === 'limitation'
                      ? 'text-amber-800'
                      : note.level === 'caution'
                      ? 'text-[#163246]'
                      : 'text-[#4e6b7f]'
                  }
                >
                  <strong className="text-[#0f2438]">{note.title}:</strong> {note.detail}
                </div>
              ))}
            </div>
          )}

          {/* Three Column Results Grid */}
          <div className="p-4 grid grid-cols-1 lg:grid-cols-12 gap-3.5 text-xs">
            {/* ================= LEFT COLUMN (4 cols) ================= */}
            <div className="lg:col-span-4 flex flex-col space-y-3">
              {/* 2D Molecular Structure */}
              <ScrollReveal delay={0.02}>
                <div className="border border-[#cde3e9] bg-white/92 p-2.5 flex flex-col items-center justify-center rounded-xl shadow-2xs">
                  <div
                    className="w-full max-w-[280px] h-[185px] bg-white rounded-lg flex items-center justify-center overflow-hidden cursor-pointer border border-[#e3f0f4]"
                    onClick={() => setZoomStructureModal(true)}
                    title="Click to inspect 2D chemical structure"
                    dangerouslySetInnerHTML={{ __html: mol.structure_svg }}
                  />
                  <div className="w-full pt-2 mt-1.5 border-t border-[#e3f0f4] flex items-center justify-center gap-3 text-[11.5px] text-[#355064]">
                    <button
                      type="button"
                      onClick={handleDownloadSVG}
                      className="hover:text-[#0f767a] cursor-pointer transition-colors font-medium"
                    >
                      Save SVG
                    </button>
                    {mol.molblock && (
                      <>
                        <span className="text-[#c5dfe6]">|</span>
                        <button
                          type="button"
                          onClick={handleDownloadMolfile}
                          className="hover:text-[#0f767a] cursor-pointer transition-colors font-medium"
                        >
                          Save .MOL
                        </button>
                      </>
                    )}
                    <span className="text-[#c5dfe6]">|</span>
                    <button
                      type="button"
                      onClick={() => setZoomStructureModal(true)}
                      className="hover:text-[#0f767a] cursor-pointer transition-colors font-medium"
                    >
                      Enlarge
                    </button>
                  </div>
                </div>
              </ScrollReveal>

              {/* Canonical Isomeric SMILES & InChI Identifiers */}
              <ScrollReveal delay={0.04}>
                <div className="border border-[#cde3e9] bg-white/78 rounded-xl divide-y divide-[#d7e8ed] text-[12px]">
                  <div className="flex items-start justify-between gap-2 px-3 py-2">
                    <div className="flex items-start gap-1.5 min-w-0">
                      <span className="font-semibold text-[#18364c] shrink-0">SMILES</span>
                      <span className="font-mono text-[#0f2438] break-all select-all text-[12px]">
                        {mol.canonical_smiles}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={handleCopySmiles}
                      className="glass-btn shrink-0 hover:text-[#0f767a] text-[11px] px-2 py-0.5 rounded-md cursor-pointer font-medium"
                      title="Copy canonical SMILES"
                    >
                      {copiedSmiles ? 'Copied' : 'Copy'}
                    </button>
                  </div>

                  {mol.inchi && (
                    <div className="flex items-start justify-between gap-2 px-3 py-2 text-[11px]">
                      <div className="flex items-start gap-1.5 overflow-hidden">
                        <span className="font-semibold text-[#355064] shrink-0">InChI</span>
                        <span className="font-mono text-[#2d4a5e] truncate select-all">
                          {mol.inchi}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={handleCopyInchi}
                        className="glass-btn shrink-0 hover:text-[#0f767a] text-[11px] px-2 py-0.5 rounded-md cursor-pointer font-medium"
                        title="Copy full InChI string"
                      >
                        {copiedInchi ? 'Copied' : 'Copy'}
                      </button>
                    </div>
                  )}
                </div>
              </ScrollReveal>

              {/* Physicochemical Properties Table */}
              <ScrollReveal delay={0.07}>
                <div className="border border-[#cde3e9] rounded-xl overflow-hidden bg-white/72">
                  <div className="px-3 py-2 bg-[#eaf4f7]/95 text-[#0f2438] font-semibold tracking-tight text-[12.5px] border-b border-[#cfe3e9] flex justify-between items-center">
                    <span>Physicochemical Properties</span>
                    <span className="text-[11px] font-normal text-[#5d788c]">RDKit Exact</span>
                  </div>
                  <div className="divide-y divide-[#d7e8ed] text-[12px]">
                    <div className="flex justify-between px-3 py-1.5">
                      <span className="text-[#4e6b7f] flex items-center">
                        Formula (Hill)
                        <InfoTooltip paramKey="formula" />
                      </span>
                      <span className="font-semibold text-[#0f2438]">
                        {mol.physicochemical.formula}
                      </span>
                    </div>
                    <div className="flex justify-between px-3 py-1.5">
                      <span className="text-[#4e6b7f] flex items-center">
                        Molecular weight
                        <InfoTooltip paramKey="molecular_weight" />
                      </span>
                      <span className="font-semibold text-[#0f2438]">
                        {mol.physicochemical.molecular_weight.toFixed(2)} g/mol
                      </span>
                    </div>
                    <div className="flex justify-between px-3 py-1.5">
                      <span className="text-[#4e6b7f]">Exact monoisotopic mass</span>
                      <span className="text-[#0f2438]">
                        {mol.physicochemical.exact_mass.toFixed(4)} Da
                      </span>
                    </div>
                    <div className="flex justify-between px-3 py-1.5">
                      <span className="text-[#4e6b7f] flex items-center">
                        Num. heavy atoms (Total)
                        <InfoTooltip paramKey="heavy_atoms" />
                      </span>
                      <span className="text-[#0f2438]">
                        {mol.physicochemical.heavy_atoms} ({mol.physicochemical.total_atoms})
                      </span>
                    </div>
                    <div className="flex justify-between px-3 py-1.5">
                      <span className="text-[#4e6b7f] flex items-center">
                        Num. arom. heavy atoms
                        <InfoTooltip paramKey="aromatic_heavy_atoms" />
                      </span>
                      <span className="text-[#0f2438]">
                        {mol.physicochemical.aromatic_heavy_atoms}
                      </span>
                    </div>
                    <div className="flex justify-between px-3 py-1.5">
                      <span className="text-[#4e6b7f]">Rings (Aromatic)</span>
                      <span className="text-[#0f2438]">
                        {mol.physicochemical.num_rings} ({mol.physicochemical.num_aromatic_rings})
                      </span>
                    </div>
                    <div className="flex justify-between px-3 py-1.5">
                      <span className="text-[#4e6b7f] flex items-center">
                        Fraction Csp3
                        <InfoTooltip paramKey="fraction_csp3" />
                      </span>
                      <span className="text-[#0f2438]">
                        {mol.physicochemical.fraction_csp3.toFixed(2)}
                      </span>
                    </div>
                    <div className="flex justify-between px-3 py-1.5">
                      <span className="text-[#4e6b7f] flex items-center">
                        Num. rotatable bonds
                        <InfoTooltip paramKey="rotatable_bonds" />
                      </span>
                      <span className="text-[#0f2438]">
                        {mol.physicochemical.rotatable_bonds}
                      </span>
                    </div>
                    <div className="flex justify-between px-3 py-1.5">
                      <span className="text-[#4e6b7f] flex items-center">
                        Num. H-bond acceptors (N+O / RDKit)
                        <InfoTooltip paramKey="h_bond_acceptors" />
                      </span>
                      <span className="text-[#0f2438]">
                        {mol.physicochemical.h_bond_acceptors} / {mol.physicochemical.h_bond_acceptors_rdkit}
                      </span>
                    </div>
                    <div className="flex justify-between px-3 py-1.5">
                      <span className="text-[#4e6b7f] flex items-center">
                        Num. H-bond donors
                        <InfoTooltip paramKey="h_bond_donors" />
                      </span>
                      <span className="text-[#0f2438]">
                        {mol.physicochemical.h_bond_donors}
                      </span>
                    </div>
                    <div className="flex justify-between px-3 py-1.5">
                      <span className="text-[#4e6b7f] flex items-center">
                        Molar Refractivity
                        <InfoTooltip paramKey="molar_refractivity" />
                      </span>
                      <span className="text-[#0f2438]">
                        {mol.physicochemical.molar_refractivity.toFixed(2)} cm³/mol
                      </span>
                    </div>
                    <div className="flex justify-between px-3 py-1.5">
                      <span className="text-[#4e6b7f] flex items-center">
                        TPSA (Ertl, N/O)
                        <InfoTooltip paramKey="tpsa" />
                      </span>
                      <span className="text-[#0f2438]">
                        {mol.physicochemical.tpsa.toFixed(2)} Å²
                      </span>
                    </div>
                  </div>
                </div>
              </ScrollReveal>

              {/* Lipophilicity Table */}
              <ScrollReveal delay={0.11}>
                <div className="border border-[#cde3e9] rounded-xl overflow-hidden bg-white/72">
                  <div className="px-3 py-2 bg-[#eaf4f7]/95 text-[#0f2438] font-semibold tracking-tight text-[12.5px] border-b border-[#cfe3e9] flex justify-between items-center">
                    <span>Lipophilicity (Log Po/w)</span>
                    <span className="text-[11px] font-normal text-[#5d788c]">{mol.lipophilicity.computed_count} active models</span>
                  </div>
                  <div className="divide-y divide-[#d7e8ed] text-[12px]">
                    {mol.lipophilicity.models.map((model) => (
                      <div key={model.key} className="px-3 py-1.5">
                        <div className="flex justify-between items-center">
                          <span className="text-[#4e6b7f] flex items-center">
                            {model.label}
                            <InfoTooltip paramKey={model.key} />
                          </span>
                          {model.status === 'computed' && model.value !== null ? (
                            <span className="text-[#0f2438] font-medium">{model.value.toFixed(2)}</span>
                          ) : (
                            <span className="text-[#7892a3] text-[11px]" title={model.limitations}>
                              N/A
                            </span>
                          )}
                        </div>
                        {model.status === 'unavailable' && (
                          <div className="text-[11px] text-[#5d788c] leading-snug mt-0.5">
                            {model.limitations}
                          </div>
                        )}
                      </div>
                    ))}
                    <div className="flex justify-between items-center px-3 py-2 bg-[#eff8fa]">
                      <span className="text-[#0f2438] font-semibold flex items-center">
                        Consensus Log <i>P</i><sub>o/w</sub>
                        <InfoTooltip paramKey="consensus_logp" />
                      </span>
                      <span className="font-semibold text-[#0f767a]">
                        {mol.lipophilicity.consensus_logp.toFixed(2)} ± {mol.lipophilicity.consensus_sd.toFixed(2)}
                      </span>
                    </div>
                  </div>
                </div>
              </ScrollReveal>
            </div>

            {/* ================= CENTRE COLUMN (4 cols with subtle scroll depth) ================= */}
            <motion.div
              style={prefersReduced ? undefined : { y: centerParallaxY }}
              className="print-visible lg:col-span-4 flex flex-col items-center space-y-3"
            >
              {/* View Switcher */}
              <div className="no-print glass-toolbar flex items-center gap-0.5 p-0.5 border border-[#c6e1e8] rounded-lg text-[11.5px]">
                <button
                  type="button"
                  onClick={() => setActiveCenterTab('both')}
                  className={`h-6 px-2.5 rounded-md transition-colors cursor-pointer ${
                    activeCenterTab === 'both'
                      ? 'bg-white text-[#0f767a] shadow-2xs font-semibold'
                      : 'text-[#355064] hover:text-[#0f2438] font-medium'
                  }`}
                >
                  Both Diagrams
                </button>
                <button
                  type="button"
                  onClick={() => setActiveCenterTab('radar')}
                  className={`h-6 px-2.5 rounded-md transition-colors cursor-pointer ${
                    activeCenterTab === 'radar'
                      ? 'bg-white text-[#0f767a] shadow-2xs font-semibold'
                      : 'text-[#355064] hover:text-[#0f2438] font-medium'
                  }`}
                >
                  Bioavailability Radar
                </button>
                <button
                  type="button"
                  onClick={() => setActiveCenterTab('egg')}
                  className={`h-6 px-2.5 rounded-md transition-colors cursor-pointer ${
                    activeCenterTab === 'egg'
                      ? 'bg-white text-[#0f767a] shadow-2xs font-semibold'
                      : 'text-[#355064] hover:text-[#0f2438] font-medium'
                  }`}
                >
                  BOILED-Egg
                </button>
              </div>

              {/* Bioavailability Radar */}
              {(activeCenterTab === 'both' || activeCenterTab === 'radar') && (
                <ScrollReveal delay={0.06} className="w-full">
                  <div className="w-full flex flex-col items-center border border-[#cde3e9] bg-white/78 rounded-xl overflow-hidden">
                    <div className="w-full px-3 py-2 bg-[#eaf4f7]/95 text-[#0f2438] font-semibold tracking-tight text-[12.5px] border-b border-[#cfe3e9] text-center">
                      Bioavailability Radar (LIPO uses WLOGP)
                    </div>
                    <div className="p-2.5 flex justify-center w-full">
                      <BioavailabilityRadar radarData={mol.radar} compoundName={mol.compound_name} />
                    </div>
                  </div>
                </ScrollReveal>
              )}

              {/* BOILED-Egg Model */}
              {(activeCenterTab === 'both' || activeCenterTab === 'egg') && (
                <ScrollReveal delay={0.11} className="w-full">
                  <div className="w-full flex flex-col items-center border border-[#cde3e9] bg-white/78 rounded-xl overflow-hidden">
                    <div className="w-full px-3 py-2 bg-[#eaf4f7]/95 text-[#0f2438] font-semibold tracking-tight text-[12.5px] border-b border-[#cfe3e9] text-center">
                      BOILED-Egg Model (HIA &amp; BBB Passive Permeation)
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
                </ScrollReveal>
              )}
            </motion.div>

            {/* ================= RIGHT COLUMN (4 cols) ================= */}
            <div className="lg:col-span-4 flex flex-col space-y-3">
              {/* Water Solubility Table */}
              <ScrollReveal delay={0.05}>
                <div className="border border-[#cde3e9] rounded-xl overflow-hidden bg-white/72">
                  <div className="px-3 py-2 bg-[#eaf4f7]/95 text-[#0f2438] font-semibold tracking-tight text-[12.5px] border-b border-[#cfe3e9]">
                    Water Solubility (Predicted)
                  </div>
                  <div className="divide-y divide-[#d7e8ed] text-[12px]">
                    {/* ESOL */}
                    <div className="px-3 py-2 space-y-0.5">
                      <div className="flex justify-between">
                        <span className="text-[#355064] font-medium flex items-center">
                          Log <i>S</i> (ESOL)
                          <InfoTooltip paramKey="esol" align="right" />
                        </span>
                        <span className="font-semibold text-[#0f2438]">
                          {mol.water_solubility.esol.logs !== null ? mol.water_solubility.esol.logs.toFixed(2) : 'N/A'}
                        </span>
                      </div>
                      <div className="flex justify-between text-[#5d788c]">
                        <span>Solubility</span>
                        <span className="text-[#163246]">
                          {mol.water_solubility.esol.solubility}
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-[#5d788c] flex items-center">
                          Class
                          <InfoTooltip paramKey="solubility_class" align="right" />
                        </span>
                        <span className="font-medium text-emerald-800">
                          {mol.water_solubility.esol.class_name}
                        </span>
                      </div>
                    </div>

                    {/* Ali */}
                    <div className="px-3 py-2 space-y-0.5 bg-[#f2f9fb]/60">
                      <div className="flex justify-between">
                        <span className="text-[#355064] font-medium flex items-center">
                          Log <i>S</i> (Ali MP-free TPSA)
                          <InfoTooltip paramKey="ali" align="right" />
                        </span>
                        <span className="font-semibold text-[#0f2438]">
                          {mol.water_solubility.ali.logs !== null ? mol.water_solubility.ali.logs.toFixed(2) : 'N/A'}
                        </span>
                      </div>
                      <div className="flex justify-between text-[#5d788c]">
                        <span>Solubility</span>
                        <span className="text-[#163246]">
                          {mol.water_solubility.ali.solubility}
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-[#5d788c] flex items-center">
                          Class
                          <InfoTooltip paramKey="solubility_class" align="right" />
                        </span>
                        <span className="font-medium text-emerald-800">
                          {mol.water_solubility.ali.class_name}
                        </span>
                      </div>
                    </div>

                    {/* SILICOS-IT */}
                    <div className="px-3 py-2 space-y-0.5">
                      <div className="flex justify-between">
                        <span className="text-[#355064] font-medium flex items-center">
                          Log <i>S</i> (SILICOS-IT)
                          <InfoTooltip paramKey="silicos_sol" align="right" />
                        </span>
                        <span className="text-[#7892a3] text-[11px]">
                          {mol.water_solubility.silicos_it.logs !== null ? mol.water_solubility.silicos_it.logs.toFixed(2) : 'N/A'}
                        </span>
                      </div>
                      <div className="text-[11px] text-[#5d788c] leading-snug">
                        {mol.water_solubility.silicos_it.limitations}
                      </div>
                    </div>
                  </div>
                </div>
              </ScrollReveal>

              {/* Pharmacokinetics Table */}
              <ScrollReveal delay={0.09}>
                <div className="border border-[#cde3e9] rounded-xl overflow-hidden bg-white/72">
                  <div className="px-3 py-2 bg-[#eaf4f7]/95 text-[#0f2438] font-semibold tracking-tight text-[12.5px] border-b border-[#cfe3e9]">
                    Pharmacokinetics (Predicted)
                  </div>
                  <div className="divide-y divide-[#d7e8ed] text-[12px]">
                    <div className="px-3 py-1.5">
                      <div className="flex justify-between">
                        <span className="text-[#4e6b7f] flex items-center">
                          GI absorption
                          <InfoTooltip paramKey="gi_absorption" align="right" />
                        </span>
                        <span className={`font-semibold ${
                          mol.pharmacokinetics.gi_absorption === 'High'
                            ? 'text-emerald-800'
                            : mol.pharmacokinetics.gi_absorption.startsWith('Indeterminate')
                            ? 'text-amber-700'
                            : 'text-[#163246]'
                        }`}>
                          {mol.pharmacokinetics.gi_absorption}
                        </span>
                      </div>
                      <div className="text-[11px] text-[#5d788c] leading-snug mt-0.5">{mol.pharmacokinetics.gi_rationale}</div>
                    </div>

                    <div className="px-3 py-1.5">
                      <div className="flex justify-between">
                        <span className="text-[#4e6b7f] flex items-center">
                          BBB permeant
                          <InfoTooltip paramKey="bbb_permeant" align="right" />
                        </span>
                        <span className={`font-semibold ${
                          mol.pharmacokinetics.bbb_permeant === 'Yes'
                            ? 'text-emerald-800'
                            : mol.pharmacokinetics.bbb_permeant.startsWith('Indeterminate')
                            ? 'text-amber-700'
                            : 'text-[#163246]'
                        }`}>
                          {mol.pharmacokinetics.bbb_permeant}
                        </span>
                      </div>
                      <div className="text-[11px] text-[#5d788c] leading-snug mt-0.5">{mol.pharmacokinetics.bbb_rationale}</div>
                    </div>

                    <div className="px-3 py-1.5">
                      <div className="flex justify-between">
                        <span className="text-[#4e6b7f] flex items-center">
                          P-gp substrate (Rule of 4)
                          <InfoTooltip paramKey="pgp_substrate" align="right" />
                        </span>
                        <span className={`font-medium ${
                          mol.pharmacokinetics.pgp_substrate === 'Yes'
                            ? 'text-[#0f767a]'
                            : mol.pharmacokinetics.pgp_substrate === 'Indeterminate'
                            ? 'text-amber-700'
                            : 'text-[#0f2438]'
                        }`}>
                          {mol.pharmacokinetics.pgp_substrate}
                        </span>
                      </div>
                      <div className="text-[11px] text-[#5d788c] leading-snug mt-0.5">{mol.pharmacokinetics.pgp_rationale}</div>
                    </div>

                    {/* CYP Inhibition Section Header + Expandable Rationales */}
                    <div className="px-3 py-1.5 bg-[#f1f8fa] flex items-center justify-between">
                      <span className="text-[#18364c] font-semibold flex items-center">
                        CYP450 Risk Screen (Rule-based)
                        <InfoTooltip paramKey="cyp_inhibition" align="right" />
                      </span>
                      <button
                        type="button"
                        onClick={() => setShowCypRationales(!showCypRationales)}
                        className="text-[11px] text-[#0f767a] hover:underline font-medium cursor-pointer"
                      >
                        {showCypRationales ? 'Hide rationales' : 'Show rationales'}
                      </button>
                    </div>

                    {mol.pharmacokinetics.cyp_details.map((cyp) => (
                      <div key={cyp.isoform} className="px-3 py-1.5">
                        <div className="flex justify-between">
                          <span className="text-[#4e6b7f]">{cyp.isoform} inhibitor</span>
                          <span className={`font-medium ${
                            cyp.prediction.startsWith('High Risk')
                              ? 'text-amber-800'
                              : cyp.prediction === 'Indeterminate'
                              ? 'text-[#5d788c]'
                              : 'text-[#0f2438]'
                          }`}>
                            {cyp.prediction}
                          </span>
                        </div>
                        {showCypRationales && (
                          <div className="text-[11px] text-[#5d788c] mt-0.5 leading-snug">
                            {cyp.rationale}
                          </div>
                        )}
                      </div>
                    ))}

                    <div className="px-3 py-1.5">
                      <div className="flex justify-between">
                        <span className="text-[#4e6b7f] flex items-center">
                          Log <i>K</i><sub>p</sub> (skin permeation)
                          <InfoTooltip paramKey="skin_permeation" align="right" />
                        </span>
                        <span className="text-[#0f2438]">
                          {mol.pharmacokinetics.skin_permeation_log_kp}
                        </span>
                      </div>
                      {!mol.pharmacokinetics.skin_permeation_in_domain && (
                        <div className="text-[11px] text-amber-700 leading-snug mt-0.5">
                          Caution: Outside Potts &amp; Guy training bounds (MW &gt; 750 or non-organic / extreme LogP).
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              </ScrollReveal>

              {/* Druglikeness Table */}
              <ScrollReveal delay={0.12}>
                <div className="border border-[#cde3e9] rounded-xl overflow-hidden bg-white/72">
                  <div className="px-3 py-2 bg-[#eaf4f7]/95 text-[#0f2438] font-semibold tracking-tight text-[12.5px] border-b border-[#cfe3e9]">
                    Druglikeness
                  </div>
                  <div className="divide-y divide-[#d7e8ed] text-[12px]">
                    <div className="flex justify-between px-3 py-1.5 gap-2">
                      <span className="text-[#4e6b7f] flex items-center shrink-0">
                        Lipinski
                        <InfoTooltip paramKey="lipinski" align="right" />
                      </span>
                      <span className={`font-medium text-right ${
                        mol.druglikeness.lipinski.startsWith('Yes') ? 'text-emerald-800' : 'text-amber-800'
                      }`}>
                        {mol.druglikeness.lipinski}
                      </span>
                    </div>
                    <div className="flex justify-between px-3 py-1.5 gap-2">
                      <span className="text-[#4e6b7f] flex items-center shrink-0">
                        Ghose
                        <InfoTooltip paramKey="ghose" align="right" />
                      </span>
                      <span className="text-[#0f2438] text-right">
                        {mol.druglikeness.ghose}
                      </span>
                    </div>
                    <div className="flex justify-between px-3 py-1.5 gap-2">
                      <span className="text-[#4e6b7f] flex items-center shrink-0">
                        Veber
                        <InfoTooltip paramKey="veber" align="right" />
                      </span>
                      <span className="text-[#0f2438] text-right">
                        {mol.druglikeness.veber}
                      </span>
                    </div>
                    <div className="flex justify-between px-3 py-1.5 gap-2">
                      <span className="text-[#4e6b7f] flex items-center shrink-0">
                        Egan
                        <InfoTooltip paramKey="egan" align="right" />
                      </span>
                      <span className="text-[#0f2438] text-right">
                        {mol.druglikeness.egan}
                      </span>
                    </div>
                    <div className="flex justify-between px-3 py-1.5 gap-2">
                      <span className="text-[#4e6b7f] flex items-center shrink-0">
                        Muegge
                        <InfoTooltip paramKey="muegge" align="right" />
                      </span>
                      <span className="text-[#0f2438] text-right">
                        {mol.druglikeness.muegge}
                      </span>
                    </div>
                    <div className="px-3 py-2 bg-[#eff8fa]">
                      <div className="flex justify-between">
                        <span className="text-[#0f2438] font-semibold flex items-center">
                          Bioavailability Score
                          <InfoTooltip paramKey="bioavailability_score" align="right" />
                        </span>
                        <span className="font-semibold text-[#0f767a]">
                          {mol.druglikeness.bioavailability_score}
                        </span>
                      </div>
                      <div className="text-[11px] text-[#4e6b7f] leading-snug mt-0.5">
                        {mol.druglikeness.bioavailability_rationale}
                      </div>
                    </div>
                  </div>
                </div>
              </ScrollReveal>

              {/* Medicinal Chemistry Table */}
              <ScrollReveal delay={0.15}>
                <div className="border border-[#cde3e9] rounded-xl overflow-hidden bg-white/72">
                  <div className="px-3 py-2 bg-[#eaf4f7]/95 text-[#0f2438] font-semibold tracking-tight text-[12.5px] border-b border-[#cfe3e9]">
                    Medicinal Chemistry
                  </div>
                  <div className="divide-y divide-[#d7e8ed] text-[12px]">
                    <div className="px-3 py-1.5">
                      <div className="flex justify-between gap-2">
                        <span className="text-[#4e6b7f] flex items-center shrink-0">
                          PAINS
                          <InfoTooltip paramKey="pains" align="right" />
                        </span>
                        <span className={`text-right ${
                          mol.medicinal_chemistry.pains.startsWith('0') ? 'text-emerald-800' : 'text-rose-700 font-semibold'
                        }`}>
                          {mol.medicinal_chemistry.pains}
                        </span>
                      </div>
                    </div>
                    <div className="px-3 py-1.5">
                      <div className="flex justify-between gap-2">
                        <span className="text-[#4e6b7f] flex items-center shrink-0">
                          Brenk
                          <InfoTooltip paramKey="brenk" align="right" />
                        </span>
                        <span className={`text-right ${
                          mol.medicinal_chemistry.brenk.startsWith('0') ? 'text-emerald-800' : 'text-amber-800 font-medium'
                        }`}>
                          {mol.medicinal_chemistry.brenk}
                        </span>
                      </div>
                    </div>
                    <div className="flex justify-between px-3 py-1.5 gap-2">
                      <span className="text-[#4e6b7f] flex items-center shrink-0">
                        Leadlikeness
                        <InfoTooltip paramKey="leadlikeness" align="right" />
                      </span>
                      <span className="text-[#0f2438] text-right">
                        {mol.medicinal_chemistry.leadlikeness}
                      </span>
                    </div>
                    <div className="px-3 py-1.5">
                      <div className="flex justify-between">
                        <span className="text-[#4e6b7f] flex items-center">
                          Synthetic accessibility
                          <InfoTooltip paramKey="synthetic_accessibility" align="right" />
                        </span>
                        <span className="text-[#0f2438] font-medium">
                          {mol.medicinal_chemistry.synthetic_accessibility} / 10
                        </span>
                      </div>
                      <div className="text-[11px] text-[#5d788c] leading-snug mt-0.5">
                        {mol.medicinal_chemistry.sa_rationale}
                      </div>
                    </div>
                  </div>
                </div>
              </ScrollReveal>
            </div>
          </div>

          {/* Scientific References Footer in Report */}
          <div className="glass-toolbar px-4 py-2 border-t border-[#d5e7ec] text-[11px] text-[#537083] leading-relaxed">
            <p className="mb-0.5">
              <strong className="text-[#163246]">Peer-reviewed citations:</strong> Wildman &amp; Crippen (1999) WLOGP; Moriguchi et al. (1992/1994) MLOGP; Mannhold et al. (2009) LogP; Delaney (2004) ESOL; Ali et al. (2012) MP-free Solubility; Daina &amp; Zoete (2016) BOILED-Egg; Didziapetris et al. (2003) P-gp Rule of 4; Potts &amp; Guy (1992) Skin Log Kp; Martin (2005) Bioavailability; Ertl &amp; Schuffenhauer (2009) SA Score.
            </p>
            <p>
              RDKit Open-Source Cheminformatics WebAssembly.
            </p>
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
            onClick={e => e.stopPropagation()}
          >
            <div className="w-full flex justify-between items-center pb-3 mb-4 border-b border-[#cfe3e9]">
              <h3 className="font-bold text-[15px] tracking-tight text-[#0c2235]">{mol.compound_name}</h3>
              <button
                type="button"
                onClick={() => setZoomStructureModal(false)}
                className="glass-btn px-3 py-1 rounded-lg text-[12px] font-medium cursor-pointer"
                aria-label="Close"
              >
                Close
              </button>
            </div>
            <div
              className="w-full h-[320px] flex items-center justify-center bg-white rounded-xl border border-[#cde3e9]"
              dangerouslySetInnerHTML={{ __html: mol.structure_svg }}
            />
            <div className="w-full mt-4 pt-3 border-t border-[#cfe3e9] flex flex-col gap-2.5">
              <div className="text-[12.5px] text-[#0c2235] font-mono break-all select-all">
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
                      onClick={handleDownloadMolfile}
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
};
