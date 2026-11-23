import React, { useState } from 'react';
import { MoleculeAnalysis } from '../types';
import { Download, Eye, ArrowUpDown } from 'lucide-react';

interface BatchSummaryTableProps {
  molecules: MoleculeAnalysis[];
  selectedIndex: number;
  onSelectIndex: (index: number) => void;
  onOpenDetailedCard: (index: number) => void;
}

type SortField = 'name' | 'mw' | 'logp' | 'esol' | 'sa' | 'bioavail';

export const BatchSummaryTable: React.FC<BatchSummaryTableProps> = ({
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
        <div className="flex items-center gap-2">
          <span className="font-bold text-[15px] text-[#0c2235] tracking-tight">Comparative Analysis Matrix</span>
          <span className="text-[12px] text-[#537083]">({molecules.length} molecules)</span>
        </div>
        <div className="text-[12px] text-[#537083] hidden sm:block">
          Select any row to inspect full ADME sheet
        </div>
      </div>

      {/* Responsive Table */}
      <div className="overflow-x-auto max-h-[600px] overflow-y-auto">
        <table className="w-full text-left border-collapse text-[12px] font-sans">
          <thead className="bg-[#e8f4f7]/95 backdrop-blur-sm text-[#17364c] font-semibold sticky top-0 z-10 border-b border-[#c5e0e7] select-none text-[12px]">
            <tr>
              <th className="py-2.5 px-2.5 w-10 text-center">#</th>
              <th className="py-2.5 px-2.5 w-16 text-center">Structure</th>
              <th
                className="py-2.5 px-2.5 cursor-pointer hover:bg-[#d8eef2]/70 transition-colors"
                onClick={() => handleSort('name')}
              >
                <div className="flex items-center gap-1">
                  <span>Compound</span>
                  <ArrowUpDown className="w-3 h-3 text-[#68879b]" />
                </div>
              </th>
              <th className="py-2.5 px-2.5">Domain</th>
              <th
                className="py-2.5 px-2.5 cursor-pointer hover:bg-[#d8eef2]/70 transition-colors text-right"
                onClick={() => handleSort('mw')}
              >
                <div className="flex items-center justify-end gap-1">
                  <span>MW (g/mol)</span>
                  <ArrowUpDown className="w-3 h-3 text-[#68879b]" />
                </div>
              </th>
              <th
                className="py-2.5 px-2.5 cursor-pointer hover:bg-[#d8eef2]/70 transition-colors text-right"
                onClick={() => handleSort('logp')}
              >
                <div className="flex items-center justify-end gap-1">
                  <span>Consensus LogP</span>
                  <ArrowUpDown className="w-3 h-3 text-[#68879b]" />
                </div>
              </th>
              <th
                className="py-2.5 px-2.5 cursor-pointer hover:bg-[#d8eef2]/70 transition-colors"
                onClick={() => handleSort('esol')}
              >
                <div className="flex items-center gap-1">
                  <span>ESOL Solubility</span>
                  <ArrowUpDown className="w-3 h-3 text-[#68879b]" />
                </div>
              </th>
              <th className="py-2.5 px-2.5 text-center">GI Abs.</th>
              <th className="py-2.5 px-2.5 text-center">BBB</th>
              <th className="py-2.5 px-2.5 text-center">P-gp</th>
              <th className="py-2.5 px-2.5">Lipinski</th>
              <th
                className="py-2.5 px-2.5 cursor-pointer hover:bg-[#d8eef2]/70 transition-colors text-center"
                onClick={() => handleSort('bioavail')}
              >
                <div className="flex items-center justify-center gap-1">
                  <span>Bioavail.</span>
                  <ArrowUpDown className="w-3 h-3 text-[#68879b]" />
                </div>
              </th>
              <th className="py-2.5 px-2.5">Alerts</th>
              <th
                className="py-2.5 px-2.5 cursor-pointer hover:bg-[#d8eef2]/70 transition-colors text-right"
                onClick={() => handleSort('sa')}
              >
                <div className="flex items-center justify-end gap-1">
                  <span>SA Score</span>
                  <ArrowUpDown className="w-3 h-3 text-[#68879b]" />
                </div>
              </th>
              <th className="py-2.5 px-2 text-center w-20">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#d7e8ed]">
            {sortedMolecules.map(({ m, originalIdx }, rank) => {
              const isSelected = originalIdx === selectedIndex;
              const domainStatus = m.applicability_domain.status;
              return (
                <tr
                  key={originalIdx}
                  onClick={() => onSelectIndex(originalIdx)}
                  className={`hover:bg-[#edf7f9]/85 transition-colors cursor-pointer ${
                    isSelected
                      ? 'bg-[#dff2f3]/80'
                      : rank % 2 === 0
                      ? 'bg-white/70'
                      : 'bg-[#f4fafc]/55'
                  }`}
                >
                  {/* Rank */}
                  <td className="py-1.5 px-2.5 text-center text-[#68879b]">
                    {rank + 1}
                  </td>

                  {/* 2D Preview */}
                  <td className="py-1 px-2 text-center">
                    <div
                      className="w-12 h-10 mx-auto overflow-hidden bg-white border border-[#cde3e9] rounded-md flex items-center justify-center"
                      dangerouslySetInnerHTML={{ __html: m.structure_svg }}
                    />
                  </td>

                  {/* Compound Name & Formula */}
                  <td className="py-1.5 px-2.5">
                    <div className={`font-semibold text-[12.5px] ${isSelected ? 'text-[#0f767a]' : 'text-[#0f2438]'}`}>
                      {m.compound_name}
                    </div>
                    <div className="text-[11px] text-[#5d788c]">
                      {m.physicochemical.formula}
                    </div>
                  </td>

                  {/* Applicability Domain */}
                  <td className="py-1.5 px-2.5 text-[11.5px]">
                    <span className={`font-semibold ${
                      domainStatus === 'In Domain'
                        ? 'text-[#0f767a]'
                        : domainStatus === 'Borderline'
                        ? 'text-amber-700'
                        : 'text-rose-700'
                    }`}>
                      {domainStatus}
                    </span>
                  </td>

                  {/* MW */}
                  <td className="py-1.5 px-2.5 text-right text-[#173247]">
                    {m.physicochemical.molecular_weight.toFixed(2)}
                  </td>

                  {/* Consensus LogP */}
                  <td className="py-1.5 px-2.5 text-right text-[#173247]">
                    {m.lipophilicity.consensus_logp.toFixed(2)}
                  </td>

                  {/* ESOL Solubility */}
                  <td className="py-1.5 px-2.5">
                    <div className="text-[#173247]">
                      {m.water_solubility.esol.logs !== null ? m.water_solubility.esol.logs.toFixed(2) : 'N/A'}
                    </div>
                    <div className="text-[11px] text-emerald-800">
                      {m.water_solubility.esol.class_name}
                    </div>
                  </td>

                  {/* GI Absorption */}
                  <td className="py-1.5 px-2.5 text-center">
                    <span className={`font-semibold ${
                      m.pharmacokinetics.gi_absorption === 'High'
                        ? 'text-emerald-800'
                        : m.pharmacokinetics.gi_absorption.startsWith('Indeterminate')
                        ? 'text-amber-700'
                        : 'text-rose-800'
                    }`}>
                      {m.pharmacokinetics.gi_absorption}
                    </span>
                  </td>

                  {/* BBB */}
                  <td className="py-1.5 px-2.5 text-center">
                    <span className={`text-[12px] font-semibold ${
                      m.pharmacokinetics.bbb_permeant === 'Yes'
                        ? 'text-amber-800'
                        : m.pharmacokinetics.bbb_permeant.startsWith('Indeterminate')
                        ? 'text-amber-700'
                        : 'text-[#5d788c]'
                    }`}>
                      {m.pharmacokinetics.bbb_permeant}
                    </span>
                  </td>

                  {/* P-gp */}
                  <td className="py-1.5 px-2.5 text-center">
                    <span className={`text-[12px] ${
                      m.pharmacokinetics.pgp_substrate === 'Yes' ? 'text-[#0f767a] font-semibold' : 'text-[#5d788c]'
                    }`}>
                      {m.pharmacokinetics.pgp_substrate}
                    </span>
                  </td>

                  {/* Lipinski */}
                  <td className="py-1.5 px-2.5 text-[11.5px]">
                    <span className={m.druglikeness.lipinski.startsWith('Yes') ? 'text-emerald-800' : 'text-amber-800'}>
                      {m.druglikeness.lipinski}
                    </span>
                  </td>

                  {/* Bioavailability Score */}
                  <td className="py-1.5 px-2.5 text-center font-semibold text-[#0f2438]">
                    {m.druglikeness.bioavailability_score}
                  </td>

                  {/* Alerts (PAINS & Brenk) */}
                  <td className="py-1.5 px-2.5 text-[11.5px]">
                    <div>PAINS: {m.medicinal_chemistry.pains.startsWith('0') ? <span className="text-emerald-700">0</span> : <span className="text-rose-700 font-semibold">{m.medicinal_chemistry.pains}</span>}</div>
                    <div>Brenk: {m.medicinal_chemistry.brenk.startsWith('0') ? <span className="text-emerald-700">0</span> : <span className="text-amber-700">{m.medicinal_chemistry.brenk}</span>}</div>
                  </td>

                  {/* SA Score */}
                  <td className="py-1.5 px-2.5 text-right font-medium text-[#173247]">
                    {m.medicinal_chemistry.synthetic_accessibility}
                  </td>

                  {/* Actions */}
                  <td className="py-1.5 px-2 text-center" onClick={(e) => e.stopPropagation()}>
                    <div className="flex items-center justify-center gap-1">
                      <button
                        type="button"
                        onClick={() => onOpenDetailedCard(originalIdx)}
                        className="glass-btn p-1 hover:text-[#0f767a] rounded-md cursor-pointer"
                        title="Open detailed sheet"
                      >
                        <Eye className="w-3.5 h-3.5" />
                      </button>
                      {m.molblock && (
                        <button
                          type="button"
                          onClick={() => handleDownloadMol(m)}
                          className="glass-btn p-1 hover:text-[#0f767a] rounded-md cursor-pointer"
                          title="Download MDL Molfile (.mol)"
                        >
                          <Download className="w-3.5 h-3.5" />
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
};
