import React, { useState } from 'react';
import { MoleculeAnalysis } from '../types';

interface BatchSummaryTableProps {
  molecules: MoleculeAnalysis[];
  selectedIndex: number;
  onSelectIndex: (index: number) => void;
  onOpenDetailedCard: (index: number) => void;
}

type SortField = 'name' | 'mw' | 'logp' | 'esol' | 'sa' | 'bioavail';

export const BatchSummaryTable: React.FC<BatchSummaryTableProps> = React.memo(({
  molecules,
  selectedIndex,
  onSelectIndex,
  onOpenDetailedCard,
}) => {
  const [sortField, setSortField] = useState<SortField>('mw');
  const [sortAsc, setSortAsc] = useState(true);

  const handleSort = (field: SortField) => {
    if (sortField === field) {
      setSortAsc(!sortAsc);
    } else {
      setSortField(field);
      setSortAsc(true);
    }
  };

  const sortedMolecules = [...molecules].map((m, originalIdx) => ({ m, originalIdx })).sort((a, b) => {
    let valA: any = 0;
    let valB: any = 0;
    if (sortField === 'name') {
      valA = a.m.compound_name.toLowerCase();
      valB = b.m.compound_name.toLowerCase();
      return sortAsc ? valA.localeCompare(valB) : valB.localeCompare(valA);
    } else if (sortField === 'mw') {
      valA = a.m.physicochemical.molecular_weight;
      valB = b.m.physicochemical.molecular_weight;
    } else if (sortField === 'logp') {
      valA = a.m.lipophilicity.consensus_logp;
      valB = b.m.lipophilicity.consensus_logp;
    } else if (sortField === 'esol') {
      valA = a.m.water_solubility.esol.logs ?? -99;
      valB = b.m.water_solubility.esol.logs ?? -99;
    } else if (sortField === 'sa') {
      valA = parseFloat(a.m.medicinal_chemistry.synthetic_accessibility);
      valB = parseFloat(b.m.medicinal_chemistry.synthetic_accessibility);
    } else if (sortField === 'bioavail') {
      valA = parseFloat(a.m.druglikeness.bioavailability_score);
      valB = parseFloat(b.m.druglikeness.bioavailability_score);
    }
    return sortAsc ? valA - valB : valB - valA;
  });

  const handleDownloadMol = (mol: MoleculeAnalysis) => {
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

  return (
    <div className="glass-panel w-full rounded-2xl overflow-hidden">
      {/* Table Header Bar */}
      <div className="glass-toolbar flex items-center justify-between h-12 px-4 border-b border-[#c8e2ea] text-xs font-sans">
        <span className="font-bold text-[15px] text-[#0c2235] tracking-tight">Comparative Analysis Matrix</span>
      </div>

      {/* Responsive Table */}
      <div className="overflow-x-auto max-h-[600px] overflow-y-auto smooth-scroll-pane bg-[#fafafa] border-t border-[#d4d4d8]">
        <table className="w-full text-left border-collapse text-[12px] font-sans text-[#111111]">
          <thead className="bg-[#f4f4f5] text-[#0a0a0a] font-semibold sticky top-0 z-10 border-b border-[#d4d4d8] select-none text-[12px]">
            <tr>
              <th className="py-2.5 px-2.5 w-10 text-center">#</th>
              <th className="py-2.5 px-2.5 w-16 text-center">Structure</th>
              <th
                className="py-2.5 px-2.5 cursor-pointer hover:bg-[#d8eef2]/70 transition-colors"
                onClick={() => handleSort('name')}
              >
                <span>Compound{sortField === 'name' ? (sortAsc ? ' ↑' : ' ↓') : ''}</span>
              </th>
              <th className="py-2.5 px-2.5">Domain</th>
              <th
                className="py-2.5 px-2.5 cursor-pointer hover:bg-[#d8eef2]/70 transition-colors text-right"
                onClick={() => handleSort('mw')}
              >
                <span>MW (g/mol){sortField === 'mw' ? (sortAsc ? ' ↑' : ' ↓') : ''}</span>
              </th>
              <th
                className="py-2.5 px-2.5 cursor-pointer hover:bg-[#d8eef2]/70 transition-colors text-right"
                onClick={() => handleSort('logp')}
              >
                <span>Consensus LogP{sortField === 'logp' ? (sortAsc ? ' ↑' : ' ↓') : ''}</span>
              </th>
              <th
                className="py-2.5 px-2.5 cursor-pointer hover:bg-[#d8eef2]/70 transition-colors"
                onClick={() => handleSort('esol')}
              >
                <span>ESOL Solubility{sortField === 'esol' ? (sortAsc ? ' ↑' : ' ↓') : ''}</span>
              </th>
              <th className="py-2.5 px-2.5 text-center">GI Abs.</th>
              <th className="py-2.5 px-2.5 text-center">BBB</th>
              <th className="py-2.5 px-2.5 text-center">P-gp</th>
              <th className="py-2.5 px-2.5">Lipinski</th>
              <th
                className="py-2.5 px-2.5 cursor-pointer hover:bg-[#d8eef2]/70 transition-colors text-center"
                onClick={() => handleSort('bioavail')}
              >
                <span>Bioavail.{sortField === 'bioavail' ? (sortAsc ? ' ↑' : ' ↓') : ''}</span>
              </th>
              <th className="py-2.5 px-2.5">Alerts</th>
              <th
                className="py-2.5 px-2.5 cursor-pointer hover:bg-[#d8eef2]/70 transition-colors text-right"
                onClick={() => handleSort('sa')}
              >
                <span>SA Score{sortField === 'sa' ? (sortAsc ? ' ↑' : ' ↓') : ''}</span>
              </th>
              <th className="py-2.5 px-2 text-center w-20">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#e4e4e7]">
            {sortedMolecules.map(({ m, originalIdx }, rank) => {
              const isSelected = originalIdx === selectedIndex;
              const domainStatus = m.applicability_domain.status;
              const lipinskiMatch = m.druglikeness.lipinski.trim().match(/^(Yes|No);\s*(\d+\s+violations?):\s*(.+)$/i);
              const lipinskiDisplay =
                m.druglikeness.lipinski.trim() === 'Yes; 0 violation'
                  ? 'Yes'
                  : lipinskiMatch
                  ? `${lipinskiMatch[1]} (${lipinskiMatch[2]}: ${lipinskiMatch[3].replace(/([A-Za-z0-9])(<=|>=|<|>)(-?[A-Za-z0-9])/g, '$1 $2 $3')})`
                  : m.druglikeness.lipinski;
              const painsVal = m.medicinal_chemistry.pains === '0 alert' ? '0' : m.medicinal_chemistry.pains;
              const brenkVal = m.medicinal_chemistry.brenk === '0 alert' ? '0' : m.medicinal_chemistry.brenk;
              return (
                <tr
                  key={originalIdx}
                  onClick={() => onSelectIndex(originalIdx)}
                  className={`hover:bg-[#f4f4f5] transition-colors cursor-pointer ${
                    isSelected ? 'bg-[#f4f4f5]' : 'bg-[#fafafa]'
                  }`}
                >
                  {/* Rank */}
                  <td className="py-2 px-2.5 text-center text-[#3f3f46]">
                    {rank + 1}
                  </td>

                  {/* 2D Preview */}
                  <td className="py-1.5 px-2 text-center">
                    <div
                      className="w-12 h-10 mx-auto overflow-hidden bg-white border border-[#d4d4d8] rounded-none flex items-center justify-center"
                      dangerouslySetInnerHTML={{ __html: m.structure_svg }}
                    />
                  </td>

                  {/* Compound Name */}
                  <td className="py-2 px-2.5">
                    <div className="font-semibold text-[12px] text-[#0a0a0a]">
                      {m.compound_name}
                    </div>
                  </td>

                  {/* Applicability Domain */}
                  <td className="py-1.5 px-2.5">
                    <span className="inline-flex items-center px-2 py-0.5 bg-[#fafafa] border border-[#d4d4d8] rounded-none shadow-[0_2px_6px_rgba(0,0,0,0.08)] font-sans text-[11px] font-semibold text-[#0a0a0a] whitespace-nowrap">
                      {domainStatus}
                    </span>
                  </td>

                  {/* MW */}
                  <td className="py-2 px-2.5 text-right font-medium text-[#0a0a0a]">
                    {m.physicochemical.molecular_weight.toFixed(2)}
                  </td>

                  {/* Consensus LogP */}
                  <td className="py-2 px-2.5 text-right font-medium text-[#0a0a0a]">
                    {m.lipophilicity.consensus_logp.toFixed(2)}
                  </td>

                  {/* ESOL Solubility */}
                  <td className="py-2 px-2.5">
                    <div className="font-semibold text-[#0a0a0a]">
                      {m.water_solubility.esol.logs !== null ? m.water_solubility.esol.logs.toFixed(2) : 'N/A'}
                    </div>
                    <div className="text-[11px] text-[#27272a]">
                      {m.water_solubility.esol.class_name}
                    </div>
                  </td>

                  {/* GI Absorption */}
                  <td className="py-2 px-2.5 text-center font-semibold text-[#0a0a0a]">
                    {m.pharmacokinetics.gi_absorption}
                  </td>

                  {/* BBB */}
                  <td className="py-2 px-2.5 text-center font-semibold text-[#0a0a0a]">
                    {m.pharmacokinetics.bbb_permeant}
                  </td>

                  {/* P-gp */}
                  <td className="py-2 px-2.5 text-center font-medium text-[#0a0a0a]">
                    {m.pharmacokinetics.pgp_substrate}
                  </td>

                  {/* Lipinski */}
                  <td className="py-2 px-2.5 text-[11.5px] font-medium text-[#0a0a0a]">
                    {lipinskiDisplay}
                  </td>

                  {/* Bioavailability Score */}
                  <td className="py-2 px-2.5 text-center font-semibold text-[#0a0a0a]">
                    {m.druglikeness.bioavailability_score}
                  </td>

                  {/* Alerts (PAINS & Brenk) */}
                  <td className="py-2 px-2.5 text-[11.5px] text-[#27272a]">
                    <div>PAINS: <span className="font-semibold text-[#0a0a0a]">{painsVal}</span></div>
                    <div>Brenk: <span className="font-semibold text-[#0a0a0a]">{brenkVal}</span></div>
                  </td>

                  {/* SA Score */}
                  <td className="py-2 px-2.5 text-right font-semibold text-[#0a0a0a]">
                    {m.medicinal_chemistry.synthetic_accessibility}
                  </td>

                  {/* Actions */}
                  <td className="py-1.5 px-2 text-center" onClick={(e) => e.stopPropagation()}>
                    <div className="flex items-center justify-center gap-1">
                      <button
                        type="button"
                        onClick={() => onOpenDetailedCard(originalIdx)}
                        className="glass-btn px-2 py-0.5 text-[11px] font-medium hover:text-[#0f767a] rounded-md cursor-pointer"
                      >
                        View
                      </button>
                      {m.molblock && (
                        <button
                          type="button"
                          onClick={() => handleDownloadMol(m)}
                          className="glass-btn px-2 py-0.5 text-[11px] font-medium hover:text-[#0f767a] rounded-md cursor-pointer"
                        >
                          .MOL
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
});
