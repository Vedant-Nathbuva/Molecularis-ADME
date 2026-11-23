import React, { useState, useMemo, useEffect } from 'react';
import {
  Download,
  Printer,
  Copy,
  Check,
  ArrowUp,
  X,
  ZoomIn,
  ChevronLeft,
  ChevronRight,
  AlertTriangle,
  ExternalLink,
  ArrowUpDown,
  ChevronDown,
  ChevronUp,
  Search,
  Box,
  Image as ImageIcon,
} from 'lucide-react';
import { Molecule3DViewer } from './Molecule3DViewer';
import type {
  Qsar3DConformer,
  QsarAnalysisResponse,
  QsarEndpointPrediction,
  QsarMoleculeResult,
} from '../../server/qsar/types';

interface QsarResultsViewProps {
  analysis: QsarAnalysisResponse;
  selectedIndex: number;
  onSelectIndex: (index: number) => void;
  onClose: () => void;
  onScrollToInput: () => void;
}

type SortKey = 'row_index' | 'compound_name' | 'pred_p' | 'prob_active' | 'domain';

interface LazyDepictionEntry {
  structure_svg: string;
  inchi: string;
  molblock: string;
  conformer_3d?: Qsar3DConformer;
}

export const QsarResultsView: React.FC<QsarResultsViewProps> = ({
  analysis,
  selectedIndex,
  onSelectIndex,
  onClose,
  onScrollToInput,
}) => {
  // Default cleanly to Ranked Screening Matrix when multiple compounds are screened
  const [viewMode, setViewMode] = useState<'sheet' | 'matrix'>(
    analysis.results.length > 1 ? 'matrix' : 'sheet'
  );
  const [structureMode, setStructureMode] = useState<'3d' | '2d'>('3d');
  const [sourceFilter, setSourceFilter] = useState<'All' | 'OCHEM Live' | 'Curated Targets'>('All');
  const [expandedDetails, setExpandedDetails] = useState<Record<string, boolean>>({});
  const [copiedSmiles, setCopiedSmiles] = useState(false);
  const [copiedInchi, setCopiedInchi] = useState(false);
  const [zoomStructure, setZoomStructure] = useState(false);

  // Lazy depictions & 3D conformer cache when bulk screening deferred SVG/MOL/3D
  const [depictionCache, setDepictionCache] = useState<Record<string, LazyDepictionEntry>>({});

  // Matrix state
  const [matrixModelId, setMatrixModelId] = useState<string>(
    analysis.models_catalog[0]?.id || 'ochem_1'
  );
  const [matrixFilter, setMatrixFilter] = useState<'all' | 'active' | 'in_domain' | 'ood_invalid'>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [sortKey, setSortKey] = useState<SortKey>('pred_p');
  const [sortAsc, setSortAsc] = useState<boolean>(false);
  const [page, setPage] = useState<number>(1);
  const pageSize = 50;

  useEffect(() => {
    setViewMode(analysis.results.length > 1 ? 'matrix' : 'sheet');
    setMatrixModelId(analysis.models_catalog[0]?.id || '');
    setPage(1);
    setSearchQuery('');
    setDepictionCache({});
    setExpandedDetails({});
  }, [analysis.timestamp, analysis.results.length, analysis.models_catalog]);

  const results = analysis.results;
  const mol: QsarMoleculeResult | undefined = results[selectedIndex] || results[0];

  // Fetch lazy 2D SVG/InChI + 3D MMFF94 conformer when inspecting a row from a >50 bulk screening run
  useEffect(() => {
    if (!mol || !mol.valid_structure || !mol.canonical_smiles) return;
    if ((mol.structure_svg && mol.conformer_3d) || depictionCache[mol.canonical_smiles]) return;
    let active = true;
    const smiKey = mol.canonical_smiles;
    fetch('/api/qsar/depict', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ smiles: smiKey }),
    })
      .then((r) => r.json())
      .then((data) => {
        if (active && data?.success) {
          setDepictionCache((prev) => ({
            ...prev,
            [smiKey]: {
              structure_svg: data.structure_svg,
              inchi: data.inchi,
              molblock: data.molblock,
              conformer_3d: data.conformer_3d,
            },
          }));
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [mol, depictionCache]);

  const filteredPredictions = useMemo(() => {
    if (!mol || !mol.valid_structure) return [];
    if (sourceFilter === 'All') return mol.predictions;
    if (sourceFilter === 'OCHEM Live') {
      return mol.predictions.filter((p) => p.engine_source === 'OCHEM Live Model Service');
    }
    return mol.predictions.filter((p) => p.engine_source !== 'OCHEM Live Model Service');
  }, [mol, sourceFilter]);

  // Group predictions cleanly by biological target while preserving deterministic order
  const groupedPredictions = useMemo(() => {
    const groups: Array<{
      targetName: string;
      category: string;
      items: QsarEndpointPrediction[];
    }> = [];
    const indexByTarget = new Map<string, number>();

    for (const pred of filteredPredictions) {
      const key = pred.target_name;
      const existingIdx = indexByTarget.get(key);
      if (existingIdx !== undefined) {
        groups[existingIdx].items.push(pred);
      } else {
        indexByTarget.set(key, groups.length);
        groups.push({
          targetName: pred.target_name,
          category: pred.category,
          items: [pred],
        });
      }
    }
    return groups;
  }, [filteredPredictions]);

  const sortedMatrixRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const filtered = results.filter((r) => {
      if (q) {
        const hit =
          r.compound_name.toLowerCase().includes(q) ||
          (r.canonical_smiles || r.input_smiles).toLowerCase().includes(q);
        if (!hit) return false;
      }
      if (matrixFilter === 'all') return true;
      if (matrixFilter === 'in_domain') return r.overall_domain_status === 'In Domain';
      if (matrixFilter === 'ood_invalid') {
        return r.overall_domain_status === 'Out of Domain' || r.overall_domain_status === 'Invalid Structure';
      }
      if (matrixFilter === 'active') {
        const pred = r.predictions.find((p) => p.model_id === matrixModelId);
        return (
          pred?.predicted_class === 'Active' ||
          pred?.predicted_class?.startsWith('Active') ||
          (pred && pred.probability_active >= 0.5 && pred.applicability_domain !== 'Out of Domain')
        );
      }
      return true;
    });

    const getVal = (r: QsarMoleculeResult, key: SortKey): string | number => {
      const pred = r.predictions.find((p) => p.model_id === matrixModelId);
      switch (key) {
        case 'row_index':
          return r.row_index;
        case 'compound_name':
          return r.compound_name.toLowerCase();
        case 'pred_p':
          return pred?.predicted_p_value ?? -999;
        case 'prob_active':
          return pred?.probability_active ?? -1;
        case 'domain':
          return pred?.applicability_domain || r.overall_domain_status;
      }
    };

    return [...filtered].sort((a, b) => {
      const va = getVal(a, sortKey);
      const vb = getVal(b, sortKey);
      if (va < vb) return sortAsc ? -1 : 1;
      if (va > vb) return sortAsc ? 1 : -1;
      return a.row_index - b.row_index;
    });
  }, [results, matrixFilter, matrixModelId, searchQuery, sortKey, sortAsc]);

  const totalPages = Math.max(1, Math.ceil(sortedMatrixRows.length / pageSize));
  const pagedRows = useMemo(() => {
    const start = (page - 1) * pageSize;
    return sortedMatrixRows.slice(start, start + pageSize);
  }, [sortedMatrixRows, page]);

  if (!mol) return null;

  const cachedEntry = mol.canonical_smiles ? depictionCache[mol.canonical_smiles] : undefined;
  const resolvedSvg = mol.structure_svg || cachedEntry?.structure_svg || '';
  const resolvedInchi = mol.inchi || cachedEntry?.inchi || '';
  const resolvedMolblock = mol.molblock || cachedEntry?.molblock || '';
  const resolvedConformer3d = mol.conformer_3d || cachedEntry?.conformer_3d;

  const handleSort = (key: SortKey) => {
    if (sortKey === key) setSortAsc(!sortAsc);
    else {
      setSortKey(key);
      setSortAsc(key === 'row_index' || key === 'compound_name');
    }
  };

  const handleCopySmiles = () => {
    if (!mol.canonical_smiles) return;
    navigator.clipboard.writeText(mol.canonical_smiles);
    setCopiedSmiles(true);
    setTimeout(() => setCopiedSmiles(false), 1800);
  };

  const handleCopyInchi = () => {
    if (!resolvedInchi) return;
    navigator.clipboard.writeText(resolvedInchi);
    setCopiedInchi(true);
    setTimeout(() => setCopiedInchi(false), 1800);
  };

  const handleDownloadSvg = () => {
    if (!resolvedSvg) return;
    const blob = new Blob([resolvedSvg], { type: 'image/svg+xml' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${mol.compound_name.replace(/[^a-zA-Z0-9_-]/g, '_')}_QSAR_2D.svg`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleDownloadMol = () => {
    const targetMol =
      structureMode === '3d' && resolvedConformer3d?.molblock_3d
        ? resolvedConformer3d.molblock_3d
        : resolvedMolblock;
    if (!targetMol) return;
    const blob = new Blob([targetMol], { type: 'chemical/x-mdl-molfile' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${mol.compound_name.replace(/[^a-zA-Z0-9_-]/g, '_')}${structureMode === '3d' ? '_3D_MMFF94.sdf' : '.mol'}`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleExportCsv = () => {
    const modelIds = analysis.models_catalog.map((m) => m.id);
    const headers = [
      'Rank_Row',
      'Compound Name',
      'Canonical SMILES',
      'Valid Structure',
      'Overall Domain',
      ...analysis.models_catalog.flatMap((m) => [
        `${m.id} (${m.regression_endpoint})`,
        `${m.id} Value/Call`,
        `${m.id} Units`,
        `${m.id} AD`,
        `${m.id} Score/Prob`,
      ]),
    ];

    const rows = sortedMatrixRows.map((r, idx) => {
      const predMap = new Map<string, QsarEndpointPrediction>();
      for (const p of r.predictions) predMap.set(p.model_id, p);

      return [
        idx + 1,
        `"${r.compound_name.replace(/"/g, '""')}"`,
        `"${(r.canonical_smiles || r.input_smiles).replace(/"/g, '""')}"`,
        r.valid_structure ? 'Yes' : 'No',
        `"${r.overall_domain_status}"`,
        ...modelIds.flatMap((mid) => {
          const p = predMap.get(mid);
          if (!p) return ['', '', '', '', ''];
          const mainVal =
            p.engine_source === 'OCHEM Live Model Service'
              ? p.ochem_raw_value || p.predicted_class
              : p.predicted_p_value;
          const callStr =
            p.engine_source === 'OCHEM Live Model Service'
              ? p.predicted_class
              : `${p.predicted_concentration} ${p.derived_units} (${p.predicted_class})`;
          return [
            mainVal,
            `"${String(callStr).replace(/"/g, '""')}"`,
            `"${p.derived_units}"`,
            `"${p.applicability_domain}"`,
            p.probability_active,
          ];
        }),
      ].join(',');
    });

    const csv = [headers.join(','), ...rows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `molecularis_qsar_screening_${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleExportJson = () => {
    const cleanPayload = {
      platform: 'MOLECULARIS QSAR & OCHEM Screening Engine',
      timestamp: analysis.timestamp,
      rdkit_version: analysis.rdkit_version,
      summary: analysis.summary,
      models_catalog: analysis.models_catalog,
      results: results.map(({ structure_svg, molblock, ...rest }) => rest),
    };
    const blob = new Blob([JSON.stringify(cleanPayload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `molecularis_qsar_report_${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const domainBadgeClass = (status: string) => {
    if (status === 'In Domain') return 'text-[#0c6b70] bg-[#e6f6f7] border-[#96d2d5]';
    if (status === 'Borderline') return 'text-amber-800 bg-amber-50/90 border-amber-300';
    if (status === 'Not Computed by OCHEM Model') return 'text-[#3e5b6e] bg-[#eff6f8] border-[#c4dce4]';
    return 'text-rose-800 bg-rose-50/90 border-rose-300';
  };

  const selectedModelMeta = analysis.models_catalog.find((m) => m.id === matrixModelId);

  return (
    <div className="space-y-3 pb-6 font-sans text-[#0f2438]">
      {/* Top Toolbar Control Strip */}
      <div className="no-print glass-panel rounded-2xl p-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 flex-wrap">
          <div className="inline-flex rounded-xl p-1 bg-[#e5f3f7]/80 border border-[#bedbe5]">
            <button
              type="button"
              onClick={() => setViewMode('matrix')}
              className={`px-3 py-1.5 text-[12.5px] font-semibold rounded-lg transition-colors cursor-pointer ${
                viewMode === 'matrix'
                  ? 'bg-white text-[#0d7a7f] shadow-xs border border-[#c8e2ea]'
                  : 'text-[#355266] hover:text-[#0c2235]'
              }`}
            >
              Ranked Screening ({results.length})
            </button>
            <button
              type="button"
              onClick={() => setViewMode('sheet')}
              className={`px-3 py-1.5 text-[12.5px] font-semibold rounded-lg transition-colors cursor-pointer ${
                viewMode === 'sheet'
                  ? 'bg-white text-[#0d7a7f] shadow-xs border border-[#c8e2ea]'
                  : 'text-[#355266] hover:text-[#0c2235]'
              }`}
            >
              Compound Profile
            </button>
          </div>

          {results.length > 1 && viewMode === 'sheet' && (
            <div className="inline-flex items-center gap-1 bg-white/85 border border-[#bddae3] rounded-xl px-1.5 py-1">
              <button
                type="button"
                onClick={() => onSelectIndex(Math.max(0, selectedIndex - 1))}
                disabled={selectedIndex === 0}
                className="p-1 text-[#355266] hover:text-[#0d7a7f] disabled:opacity-35 cursor-pointer"
                aria-label="Previous compound"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <select
                value={selectedIndex}
                onChange={(e) => onSelectIndex(Number(e.target.value))}
                className="bg-transparent text-[12.5px] font-medium text-[#0c2235] focus:outline-none px-1 max-w-[210px] truncate cursor-pointer"
              >
                {results.slice(0, 250).map((r, i) => (
                  <option key={i} value={i}>
                    {i + 1}/{results.length} — {r.compound_name}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => onSelectIndex(Math.min(results.length - 1, selectedIndex + 1))}
                disabled={selectedIndex === results.length - 1}
                className="p-1 text-[#355266] hover:text-[#0d7a7f] disabled:opacity-35 cursor-pointer"
                aria-label="Next compound"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          )}
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={handleExportCsv}
            className="glass-btn h-8 px-3 rounded-lg text-[12px] font-medium inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5 text-[#0d7a7f]" />
            <span>Export CSV</span>
          </button>
          <button
            type="button"
            onClick={handleExportJson}
            className="glass-btn h-8 px-3 rounded-lg text-[12px] font-medium inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5 text-[#0d7a7f]" />
            <span>JSON</span>
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="glass-btn h-8 px-3 rounded-lg text-[12px] font-medium inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5 text-[#0d7a7f]" />
            <span>PDF</span>
          </button>
          <button
            type="button"
            onClick={onScrollToInput}
            className="glass-btn-teal h-8 px-3 rounded-lg text-[12px] font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <ArrowUp className="w-3.5 h-3.5" />
            <span>Back to Input</span>
          </button>
          <button
            type="button"
            onClick={onClose}
            className="glass-btn h-8 w-8 rounded-lg inline-flex items-center justify-center text-[#4e6b7f] hover:text-[#0c2235] cursor-pointer"
            title="Clear results"
            aria-label="Close results"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Focused 5-KPI Screening Summary Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
        <div className="glass-panel rounded-xl px-3.5 py-2.5">
          <div className="text-[10.5px] font-semibold uppercase tracking-wider text-[#537083]">Compounds Screened</div>
          <div className="text-[16px] font-bold text-[#0c2235] mt-0.5">
            {analysis.summary.total_submitted.toLocaleString()}
          </div>
          {analysis.summary.source_database && (
            <div className="text-[10px] text-[#0d7a7f] truncate">{analysis.summary.source_database} Library</div>
          )}
        </div>
        <div className="glass-panel rounded-xl px-3.5 py-2.5">
          <div className="text-[10.5px] font-semibold uppercase tracking-wider text-[#537083]">Valid Structures</div>
          <div className="text-[16px] font-bold text-[#0c2235] mt-0.5">
            {analysis.summary.valid_structures.toLocaleString()}
          </div>
          {analysis.summary.invalid_structures > 0 && (
            <div className="text-[10px] text-rose-700">{analysis.summary.invalid_structures} invalid isolated</div>
          )}
        </div>
        <div className="glass-panel rounded-xl px-3.5 py-2.5">
          <div className="text-[10.5px] font-semibold uppercase tracking-wider text-[#537083]">In Domain</div>
          <div className="text-[16px] font-bold text-[#0c6b70] mt-0.5">
            {analysis.summary.in_domain_compounds.toLocaleString()}
          </div>
        </div>
        <div className="glass-panel rounded-xl px-3.5 py-2.5">
          <div className="text-[10.5px] font-semibold uppercase tracking-wider text-[#537083]">Active / Flagged Hits</div>
          <div className="text-[16px] font-bold text-[#0d7a7f] mt-0.5">
            {analysis.summary.active_predictions_count.toLocaleString()}
          </div>
        </div>
        <div className="glass-panel rounded-xl px-3.5 py-2.5">
          <div className="text-[10.5px] font-semibold uppercase tracking-wider text-[#537083]">Models Executed</div>
          <div className="text-[16px] font-bold text-[#0c2235] mt-0.5">
            {analysis.summary.models_executed}
          </div>
          <div className="text-[10px] text-[#4e6d80]">
            {analysis.summary.ochem_models_executed} OCHEM · {analysis.summary.local_models_executed} Curated
          </div>
        </div>
      </div>

      {/* VIEW MODE 1: RANKED CANDIDATE SCREENING MATRIX */}
      {viewMode === 'matrix' && (
        <div className="glass-panel rounded-2xl p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex items-center gap-2 flex-wrap">
              <label className="text-[12px] font-semibold text-[#0c2235]">Rank By Model:</label>
              <select
                value={matrixModelId}
                onChange={(e) => {
                  setMatrixModelId(e.target.value);
                  setPage(1);
                }}
                className="h-8 px-2.5 rounded-lg bg-white/95 border border-[#bddae3] text-[12px] font-medium text-[#0c2235] focus:outline-none focus:border-[#0d7a7f] cursor-pointer max-w-[290px]"
              >
                {analysis.models_catalog.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.name} ({m.regression_endpoint})
                  </option>
                ))}
              </select>

              <div className="relative">
                <Search className="w-3.5 h-3.5 text-[#537083] absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => {
                    setSearchQuery(e.target.value);
                    setPage(1);
                  }}
                  placeholder="Filter name or SMILES..."
                  className="h-8 pl-8 pr-2.5 rounded-lg bg-white/95 border border-[#bddae3] text-[12px] text-[#0c2235] focus:outline-none focus:border-[#0d7a7f] w-44"
                />
              </div>
            </div>

            <div className="flex items-center gap-1.5 flex-wrap">
              {[
                { key: 'all', label: `All (${results.length})` },
                { key: 'active', label: 'Active / Positive' },
                { key: 'in_domain', label: 'In Domain' },
                { key: 'ood_invalid', label: 'Out of Domain / Invalid' },
              ].map((f) => (
                <button
                  key={f.key}
                  type="button"
                  onClick={() => {
                    setMatrixFilter(f.key as any);
                    setPage(1);
                  }}
                  className={`px-2.5 py-1 rounded-lg text-[11.5px] font-semibold border cursor-pointer transition-colors ${
                    matrixFilter === f.key
                      ? 'bg-[#0d7a7f] text-white border-[#0d7a7f]'
                      : 'bg-white/85 text-[#2e4b5f] border-[#c4e0e8] hover:text-[#0d7a7f]'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>

          {selectedModelMeta?.validation_warning && (
            <div className="px-3 py-1.5 rounded-lg bg-amber-50/80 border border-amber-200 text-[11.5px] text-amber-900">
              <strong>Model Note ({selectedModelMeta.name}):</strong> {selectedModelMeta.validation_warning}
            </div>
          )}

          <div className="overflow-x-auto rounded-xl border border-[#c7e2ea] bg-white/92">
            <table className="w-full text-left border-collapse text-[12px]">
              <thead>
                <tr className="bg-[#eaf6f9] border-b border-[#c7e2ea] text-[#0c2235] font-semibold">
                  <th className="py-2.5 px-3 cursor-pointer whitespace-nowrap" onClick={() => handleSort('row_index')}>
                    <span className="inline-flex items-center gap-1">Rank <ArrowUpDown className="w-3 h-3" /></span>
                  </th>
                  <th className="py-2.5 px-3 cursor-pointer whitespace-nowrap" onClick={() => handleSort('compound_name')}>
                    <span className="inline-flex items-center gap-1">Compound / SMILES <ArrowUpDown className="w-3 h-3" /></span>
                  </th>
                  <th className="py-2.5 px-3 cursor-pointer whitespace-nowrap" onClick={() => handleSort('pred_p')}>
                    <span className="inline-flex items-center gap-1">Predicted Activity <ArrowUpDown className="w-3 h-3" /></span>
                  </th>
                  <th className="py-2.5 px-3 whitespace-nowrap">Endpoint &amp; Units</th>
                  <th className="py-2.5 px-3 cursor-pointer whitespace-nowrap" onClick={() => handleSort('domain')}>
                    <span className="inline-flex items-center gap-1">Applicability Domain <ArrowUpDown className="w-3 h-3" /></span>
                  </th>
                  <th className="py-2.5 px-3 whitespace-nowrap">Model &amp; Validation</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#e3eff3]">
                {pagedRows.map((r, localIdx) => {
                  const origIdx = results.indexOf(r);
                  const globalRank = (page - 1) * pageSize + localIdx + 1;
                  const pred = r.predictions.find((p) => p.model_id === matrixModelId);
                  const isOchem = pred?.engine_source === 'OCHEM Live Model Service';
                  return (
                    <tr
                      key={`${r.row_index}-${r.compound_name}`}
                      onClick={() => {
                        onSelectIndex(origIdx >= 0 ? origIdx : 0);
                        setViewMode('sheet');
                      }}
                      className="hover:bg-[#eef8fa] cursor-pointer transition-colors"
                    >
                      <td className="py-2 px-3 font-mono text-[#537083]">#{globalRank}</td>
                      <td className="py-2 px-3">
                        <div className="font-semibold text-[#0c2235]">{r.compound_name}</div>
                        <div className="font-mono text-[10.5px] text-[#537083] max-w-[260px] truncate">
                          {r.canonical_smiles || r.input_smiles}
                        </div>
                      </td>
                      <td className="py-2 px-3">
                        {pred ? (
                          <div>
                            <span className="font-semibold text-[#0c2235]">
                              {isOchem
                                ? `${pred.predicted_class}`
                                : `${pred.predicted_p_value.toFixed(2)} ± ${pred.uncertainty_sd.toFixed(2)} (${pred.predicted_class})`}
                            </span>
                            {!isOchem && (
                              <span className="block text-[10.5px] font-mono text-[#4e6d80]">
                                ≈ {pred.predicted_concentration} {pred.derived_units} · P={(pred.probability_active * 100).toFixed(0)}%
                              </span>
                            )}
                          </div>
                        ) : (
                          <span className="text-rose-700 font-medium">{r.validation_error || 'Invalid SMILES'}</span>
                        )}
                      </td>
                      <td className="py-2 px-3 text-[11.5px] text-[#2e4b5f]">
                        {pred ? `${pred.regression_endpoint} (${pred.derived_units})` : '—'}
                      </td>
                      <td className="py-2 px-3">
                        <span
                          className={`px-2 py-0.5 rounded border text-[10.5px] font-semibold whitespace-nowrap ${domainBadgeClass(
                            pred?.applicability_domain || r.overall_domain_status
                          )}`}
                        >
                          {pred?.applicability_domain || r.overall_domain_status}
                        </span>
                      </td>
                      <td className="py-2 px-3 text-[11px] text-[#355266]">
                        {pred ? (
                          isOchem ? (
                            <span>OCHEM #{pred.ochem_model_id}</span>
                          ) : (
                            <span>
                              {pred.target_id} · AUC={pred.test_classification.roc_auc.toFixed(2)}
                            </span>
                          )
                        ) : (
                          '—'
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {totalPages > 1 && (
            <div className="flex items-center justify-between text-[12px] text-[#355266] pt-1">
              <span>
                Showing {(page - 1) * pageSize + 1}–{Math.min(sortedMatrixRows.length, page * pageSize)} of{' '}
                {sortedMatrixRows.length} matching entries
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="glass-btn h-7 px-2.5 rounded-lg disabled:opacity-40 cursor-pointer"
                >
                  Previous
                </button>
                <span className="font-mono px-2">
                  Page {page}/{totalPages}
                </span>
                <button
                  type="button"
                  disabled={page >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  className="glass-btn h-7 px-2.5 rounded-lg disabled:opacity-40 cursor-pointer"
                >
                  Next
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* VIEW MODE 2: REORGANISED COMPOUND PROFILE (A, B, C, D) */}
      {viewMode === 'sheet' && (
        <div className="space-y-3">
          <div className="glass-panel rounded-2xl p-4 sm:p-5">
            {/* A. COMPOUND INFORMATION HEADER (Molecular Name, Domain Status, Molecular Weight) */}
            <div className="flex flex-wrap items-start justify-between gap-3 pb-3 border-b border-[#cbe2ea]">
              <div>
                <div className="text-[10.5px] font-semibold uppercase tracking-wider text-[#537083] mb-0.5">
                  A · Compound Information
                </div>
                <div className="flex flex-wrap items-center gap-2.5">
                  <h2 className="text-[20px] font-bold tracking-tight text-[#0c2235]">{mol.compound_name}</h2>
                  <span
                    className={`px-2.5 py-0.5 rounded-md border text-[11px] font-semibold ${domainBadgeClass(
                      mol.overall_domain_status
                    )}`}
                  >
                    {mol.overall_domain_status}
                  </span>
                  {mol.salt_stripped && (
                    <span className="px-2.5 py-0.5 rounded-md border border-[#b7dbe5] bg-white/80 text-[11px] font-medium text-[#2c475a]">
                      Salt Stripped
                    </span>
                  )}
                </div>
              </div>
              {mol.descriptors && (
                <div className="text-right text-[12px] text-[#355266] font-mono">
                  <div className="text-[10.5px] font-sans font-semibold uppercase tracking-wider text-[#537083]">
                    Molecular Weight
                  </div>
                  <div className="font-bold text-[15px] text-[#0c2235]">
                    {mol.descriptors.molecular_weight.toFixed(2)} g/mol
                  </div>
                  <div className="text-[11px] text-[#4e6d80]">{mol.descriptors.formula}</div>
                </div>
              )}
            </div>

            {mol.overall_warnings.length > 0 && (
              <div className="mt-3 space-y-1.5">
                {mol.overall_warnings.map((w, idx) => (
                  <div
                    key={idx}
                    className="px-3 py-1.5 rounded-lg border border-amber-300/80 bg-amber-50/75 text-[11.5px] text-amber-900 flex items-start gap-2"
                  >
                    <AlertTriangle className="w-3.5 h-3.5 text-amber-700 shrink-0 mt-0.5" />
                    <span>{w}</span>
                  </div>
                ))}
              </div>
            )}

            {!mol.valid_structure ? (
              <div className="mt-4 p-4 rounded-xl bg-rose-50/90 border border-rose-200 text-rose-800 text-[13px]">
                <strong>Invalid Molecular Input:</strong> {mol.validation_error || 'Unable to parse SMILES.'}
              </div>
            ) : (
              <div className="mt-4 grid grid-cols-1 lg:grid-cols-[335px_minmax(0,1fr)] gap-4 items-start">
                {/* Left Column: Prominent 3D/2D Molecular Structure + Collapsible Technical Compound Details */}
                <div className="space-y-3">
                  <div className="bg-white/92 border border-[#c4e0e8] rounded-xl p-3 space-y-2.5">
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <div className="inline-flex rounded-lg p-0.5 bg-[#eaf6f8] border border-[#c0dce5]">
                        <button
                          type="button"
                          onClick={() => setStructureMode('3d')}
                          className={`px-2 py-0.5 rounded-md text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer transition-colors ${
                            structureMode === '3d' ? 'bg-[#0d7a7f] text-white' : 'text-[#2e4b5f] hover:text-[#0c2235]'
                          }`}
                        >
                          <Box className="w-3 h-3" />
                          <span>3D Conformer</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setStructureMode('2d')}
                          className={`px-2 py-0.5 rounded-md text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer transition-colors ${
                            structureMode === '2d' ? 'bg-[#0d7a7f] text-white' : 'text-[#2e4b5f] hover:text-[#0c2235]'
                          }`}
                        >
                          <ImageIcon className="w-3 h-3" />
                          <span>2D Structure</span>
                        </button>
                      </div>

                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => setZoomStructure(true)}
                          className="glass-btn px-2 py-0.5 rounded-md text-[11px] inline-flex items-center gap-1 cursor-pointer"
                        >
                          <ZoomIn className="w-3 h-3" />
                          <span>Zoom</span>
                        </button>
                        {structureMode === '2d' && (
                          <button
                            type="button"
                            onClick={handleDownloadSvg}
                            className="glass-btn px-2 py-0.5 rounded-md text-[11px] cursor-pointer"
                          >
                            SVG
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={handleDownloadMol}
                          className="glass-btn px-2 py-0.5 rounded-md text-[11px] cursor-pointer"
                          title={structureMode === '3d' ? 'Download 3D SDF conformer' : 'Download 2D MOL file'}
                        >
                          {structureMode === '3d' ? 'SDF' : 'MOL'}
                        </button>
                      </div>
                    </div>

                    {structureMode === '3d' ? (
                      <>
                        <Molecule3DViewer
                          conformer={resolvedConformer3d}
                          compoundName={mol.compound_name}
                          heightClass="h-[215px]"
                          loading={!resolvedConformer3d && analysis.depictions_deferred}
                        />
                        <div className="text-[10.5px] text-[#456377] bg-[#f4fafc] border border-[#d7e9ee] rounded-md px-2 py-1 leading-snug">
                          {resolvedConformer3d?.provenance_note ||
                            'Computed 3D conformer generated via RDKit standardization and MMFF94 optimization (not an experimental crystal structure).'}
                        </div>
                      </>
                    ) : resolvedSvg ? (
                      <div
                        onClick={() => setZoomStructure(true)}
                        className="w-full h-[215px] bg-white rounded-lg border border-[#dcecf1] flex items-center justify-center overflow-hidden cursor-zoom-in p-2"
                        dangerouslySetInnerHTML={{ __html: resolvedSvg }}
                      />
                    ) : (
                      <div className="w-full h-[215px] bg-white rounded-lg border border-[#dcecf1] flex items-center justify-center overflow-hidden p-2">
                        <span className="text-xs text-slate-400">Rendering 2D depiction...</span>
                      </div>
                    )}
                  </div>

                  {/* Expandable Technical Details inside Compound Information (SMILES, InChI, Scaffold & Descriptors) */}
                  <details className="bg-white/90 border border-[#c4e0e8] rounded-xl overflow-hidden">
                    <summary className="px-3.5 py-2 bg-[#edf8fa] text-[12px] font-semibold text-[#0c2235] cursor-pointer select-none">
                      Technical Details (SMILES, InChI, Scaffold &amp; Descriptors)
                    </summary>
                    <div className="divide-y divide-[#e2eff3] text-[11.5px]">
                      {mol.canonical_smiles && (
                        <div className="px-3 py-2">
                          <div className="flex items-center justify-between text-[#537083] mb-0.5">
                            <span className="font-semibold">Canonical SMILES</span>
                            <button
                              type="button"
                              onClick={handleCopySmiles}
                              className="text-[#0d7a7f] hover:underline inline-flex items-center gap-1 cursor-pointer"
                            >
                              {copiedSmiles ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                              <span>{copiedSmiles ? 'Copied' : 'Copy'}</span>
                            </button>
                          </div>
                          <div className="font-mono text-[10.5px] text-[#0c2235] bg-[#f4fafc] border border-[#d7e9ee] rounded px-2 py-1 break-all">
                            {mol.canonical_smiles}
                          </div>
                        </div>
                      )}

                      {resolvedInchi && (
                        <div className="px-3 py-2">
                          <div className="flex justify-between text-[#537083] mb-0.5">
                            <span className="font-semibold">InChI</span>
                            <button
                              type="button"
                              onClick={handleCopyInchi}
                              className="text-[#0d7a7f] hover:underline cursor-pointer"
                            >
                              {copiedInchi ? 'Copied' : 'Copy'}
                            </button>
                          </div>
                          <div className="font-mono text-[10px] break-all text-[#355266]">{resolvedInchi}</div>
                        </div>
                      )}

                      {mol.descriptors &&
                        [
                          ['Murcko Scaffold', mol.descriptors.murcko_scaffold],
                          ['Exact Mass', `${mol.descriptors.exact_mass} Da`],
                          ['Crippen LogP', `${mol.descriptors.crippen_logp}`],
                          ['TPSA', `${mol.descriptors.tpsa} A^2`],
                          ['HBD / HBA', `${mol.descriptors.hbd} / ${mol.descriptors.hba}`],
                          ['Rotatable Bonds', `${mol.descriptors.rotatable_bonds}`],
                          ['Heavy / Aromatic Rings', `${mol.descriptors.heavy_atoms} / ${mol.descriptors.aromatic_rings}`],
                          ['Fraction Csp3', `${mol.descriptors.fraction_csp3}`],
                          ['Molar Refractivity', `${mol.descriptors.molar_refractivity}`],
                          ['Labute ASA', `${mol.descriptors.labute_asa}`],
                          ['Formal Net Charge', `${mol.net_charge}`],
                        ].map(([k, v]) => (
                          <div key={k} className="px-3 py-1.5 flex items-center justify-between gap-2">
                            <span className="text-[#456377]">{k}</span>
                            <span
                              className="font-semibold text-[#0c2235] font-mono text-[11px] truncate max-w-[175px]"
                              title={v}
                            >
                              {v}
                            </span>
                          </div>
                        ))}

                      {resolvedConformer3d?.status === 'generated' && (
                        <div className="px-3 py-1.5 space-y-0.5 bg-[#f7fbfd]">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[#456377]">3D Conformer Method</span>
                            <span className="font-mono text-[10.5px] text-[#0c2235]">
                              {resolvedConformer3d.minimized ? 'Torsion + MMFF94' : 'Torsion Embedding'}
                            </span>
                          </div>
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[#456377]">3D Atoms / Explicit H</span>
                            <span className="font-mono text-[10.5px] text-[#0c2235]">
                              {resolvedConformer3d.atom_count} ({resolvedConformer3d.explicit_h_count} H)
                            </span>
                          </div>
                          {typeof resolvedConformer3d.energy_kcal_mol === 'number' && (
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-[#456377]">MMFF94 Potential Energy</span>
                              <span className="font-mono text-[10.5px] text-[#0c6b70] font-semibold">
                                {resolvedConformer3d.energy_kcal_mol} kcal/mol
                              </span>
                            </div>
                          )}
                        </div>
                      )}

                      {mol.experimental_chembl_reference && (
                        <div className="px-3 py-2 bg-[#f3fafc] text-[11px] text-[#2e4b5f] space-y-1">
                          <div>{mol.experimental_chembl_reference.note}</div>
                          {mol.experimental_chembl_reference.source_url && (
                            <a
                              href={mol.experimental_chembl_reference.source_url}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1 text-[#0d7a7f] font-semibold hover:underline"
                            >
                              <span>View {mol.experimental_chembl_reference.molecule_chembl_id} in ChEMBL</span>
                              <ExternalLink className="w-3 h-3" />
                            </a>
                          )}
                        </div>
                      )}
                    </div>
                  </details>
                </div>

                {/* B. BIOLOGICAL ACTIVITY PREDICTIONS (Grouped by Biological Target) */}
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-[#537083]">
                      B · Biological Activity Predictions (Grouped by Target)
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {(['All', 'OCHEM Live', 'Curated Targets'] as const).map((src) => (
                        <button
                          key={src}
                          type="button"
                          onClick={() => setSourceFilter(src)}
                          className={`px-3 py-1 rounded-lg text-[11.5px] font-semibold transition-colors cursor-pointer border ${
                            sourceFilter === src
                              ? 'bg-[#0d7a7f] text-white border-[#0d7a7f]'
                              : 'bg-white/85 text-[#2e4b5f] border-[#c4e0e8] hover:text-[#0d7a7f]'
                          }`}
                        >
                          {src}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="space-y-3">
                    {groupedPredictions.map((group) => (
                      <div key={group.targetName} className="space-y-2">
                        <div className="flex items-center justify-between gap-2 px-1">
                          <div className="text-[12px] font-bold text-[#0c2235] truncate">
                            {group.targetName}
                          </div>
                          <span className="text-[10.5px] font-semibold text-[#4e6d80] shrink-0">
                            {group.category}
                          </span>
                        </div>

                        <div className="grid grid-cols-1 xl:grid-cols-2 gap-2.5">
                          {group.items.map((pred) => {
                            const detailsOpen = !!expandedDetails[pred.model_id];
                            const isOchem = pred.engine_source === 'OCHEM Live Model Service';

                            return (
                              <div
                                key={pred.model_id}
                                className="bg-white/94 border border-[#c1dfe8] rounded-xl p-3.5 shadow-[0_4px_14px_-8px_rgba(14,68,86,0.12)] flex flex-col justify-between gap-2"
                              >
                                <div>
                                  <div className="flex items-start justify-between gap-2 mb-2">
                                    <div>
                                      <div className="text-[10.5px] font-semibold uppercase tracking-wider text-[#0d7a7f]">
                                        {isOchem ? `OCHEM Live #${pred.ochem_model_id}` : `Curated ${pred.target_id}`}
                                      </div>
                                      <h3 className="text-[13.5px] font-bold text-[#0c2235] leading-snug">
                                        {pred.model_name}
                                      </h3>
                                    </div>
                                    <span
                                      className={`px-2 py-0.5 rounded-md border text-[10.5px] font-semibold shrink-0 ${domainBadgeClass(
                                        pred.applicability_domain
                                      )}`}
                                    >
                                      {pred.applicability_domain}
                                    </span>
                                  </div>

                                  {/* Strictly prioritized primary output: Predicted Activity, Endpoint, Units, Classification */}
                                  <div className="p-2.5 rounded-lg bg-[#f3fafc] border border-[#d6ebf0] flex items-center justify-between gap-3">
                                    <div>
                                      <div className="text-[10px] font-semibold uppercase tracking-wider text-[#537083]">
                                        {pred.regression_endpoint} · {pred.derived_units}
                                      </div>
                                      <div className="text-[15.5px] font-bold text-[#0c2235] mt-0.5">
                                        {isOchem ? (
                                          pred.ochem_status === 'success' ? (
                                            <span>
                                              {pred.ochem_raw_value}{' '}
                                              {pred.derived_units !== 'CLASS' ? (
                                                <span className="text-[11.5px] font-normal text-[#4e6d80]">
                                                  {pred.derived_units}
                                                </span>
                                              ) : null}
                                            </span>
                                          ) : (
                                            <span className="text-[13px] text-amber-800">{pred.predicted_class}</span>
                                          )
                                        ) : (
                                          <span>
                                            {pred.predicted_p_value.toFixed(2)}{' '}
                                            <span className="text-[11px] font-normal text-[#4e6d80]">
                                              ({pred.predicted_concentration} {pred.derived_units})
                                            </span>
                                          </span>
                                        )}
                                      </div>
                                    </div>

                                    <div className="text-right shrink-0">
                                      <div className="text-[12.5px] font-bold text-[#0c6b70]">
                                        {pred.predicted_class}
                                      </div>
                                      <div className="text-[10.5px] text-[#4e6d80]">{pred.regression_endpoint}</div>
                                    </div>
                                  </div>
                                </div>

                                {/* Expandable secondary metrics, nearest training analogues & technical details */}
                                <div className="pt-1.5 border-t border-[#e0eff3]">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setExpandedDetails((prev) => ({
                                        ...prev,
                                        [pred.model_id]: !prev[pred.model_id],
                                      }))
                                    }
                                    className="w-full flex items-center justify-between text-[11px] font-semibold text-[#0d7a7f] hover:text-[#095e62] cursor-pointer"
                                  >
                                    <span>Secondary Metrics, Analogues &amp; Technical Details</span>
                                    {detailsOpen ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                                  </button>

                                  {detailsOpen && (
                                    <div className="mt-2 text-[11px] space-y-1.5 bg-[#f5fbfd] border border-[#d7eaf0] rounded-lg p-2.5 text-[#2e4b5f]">
                                      <p className="leading-relaxed">{pred.scientific_interpretation}</p>

                                      {pred.validation_warning && (
                                        <div className="text-[10.5px] text-amber-900 bg-amber-50/80 border border-amber-200 rounded px-2 py-1">
                                          {pred.validation_warning}
                                        </div>
                                      )}

                                      {pred.domain_warnings.length > 0 && (
                                        <div className="text-[10.5px] text-amber-900 bg-amber-50/80 border border-amber-200 rounded px-2 py-1">
                                          Domain Note: {pred.domain_warnings.join('; ')}
                                        </div>
                                      )}

                                      {isOchem ? (
                                        <div className="space-y-1 pt-1 border-t border-[#deedf2]">
                                          <div className="font-mono text-[10.5px] text-[#355266]">
                                            Raw Score={pred.predicted_p_value.toFixed(3)} · Confidence={pred.confidence_level}
                                            {typeof pred.ochem_dm === 'number' && pred.ochem_dm > 0
                                              ? ` · OCHEM DM=${pred.ochem_dm.toFixed(3)}`
                                              : ''}
                                            {typeof pred.ochem_accuracy === 'number' && pred.ochem_accuracy > 0
                                              ? ` · Est. Acc=${(pred.ochem_accuracy * 100).toFixed(1)}%`
                                              : ''}
                                          </div>
                                          {pred.ochem_model_url && (
                                            <a
                                              href={pred.ochem_model_url}
                                              target="_blank"
                                              rel="noreferrer"
                                              className="inline-flex items-center gap-1 text-[#0d7a7f] font-semibold hover:underline"
                                            >
                                              <span>Inspect Model on ochem.eu</span>
                                              <ExternalLink className="w-3 h-3" />
                                            </a>
                                          )}
                                        </div>
                                      ) : (
                                        <div className="space-y-1 pt-1 border-t border-[#deedf2]">
                                          <div className="font-mono text-[10.5px] text-[#0c2235]">
                                            Uncertainty=±{pred.uncertainty_sd.toFixed(2)} (95% PI: {pred.prediction_interval_95[0]}–{pred.prediction_interval_95[1]}) · P(Active)={(pred.probability_active * 100).toFixed(1)}% · Confidence={pred.confidence_level}
                                          </div>
                                          <div className="font-mono text-[10.5px] text-[#4e6d80]">
                                            Max ECFP4 Tanimoto={pred.max_tanimoto_ecfp4.toFixed(2)} (Top-5={pred.mean_top5_tanimoto.toFixed(2)}) · Leverage h={pred.leverage.toFixed(3)} / h*={pred.critical_leverage.toFixed(3)}
                                          </div>
                                          {pred.nearest_training_analog && (
                                            <div
                                              className="font-mono text-[10px] truncate text-[#4e6d80]"
                                              title={pred.nearest_training_analog.smiles}
                                            >
                                              Nearest Analogue (exp={pred.nearest_training_analog.experimental_p_value}, Tanimoto={pred.nearest_training_analog.tanimoto}):{' '}
                                              {pred.nearest_training_analog.smiles}
                                            </div>
                                          )}
                                        </div>
                                      )}
                                    </div>
                                  )}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* C. MODEL VALIDATION (One Dedicated Expandable Section Showing Only Applicable Metrics Per Model) */}
      <details className="glass-panel rounded-2xl px-4 py-3 text-[12px]">
        <summary className="font-semibold text-[#0c2235] cursor-pointer select-none">
          C · Model Validation &amp; Dataset Benchmarking ({analysis.models_catalog.length} models executed)
        </summary>
        <div className="mt-3 space-y-2.5">
          {analysis.models_catalog.map((m) => {
            const isOchem = m.engine_source === 'OCHEM Live Model Service';
            const isClassificationOchem =
              isOchem && m.derived_units === 'CLASS';

            return (
              <div key={m.id} className="p-3 rounded-xl bg-white/88 border border-[#cce3eb] space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <span className="font-bold text-[#0c2235]">{m.name}</span>
                    <span className="ml-2 text-[11px] text-[#4e6d80]">
                      ({m.target_name} · {m.regression_endpoint})
                    </span>
                  </div>
                  <span className="px-2 py-0.5 rounded bg-[#edf8fa] border border-[#b4dce6] text-[10.5px] font-semibold text-[#0c6b70]">
                    {isOchem ? 'OCHEM Live Service' : 'Bemis-Murcko 80/20 Scaffold Split'}
                  </span>
                </div>

                {isOchem ? (
                  <div className="text-[11px] text-[#355266] space-y-1">
                    <div>
                      <strong>Algorithm:</strong> {m.algorithm} ·{' '}
                      <strong>Mode:</strong> {isClassificationOchem ? `Binary Classification (${m.classification_endpoint})` : `Continuous Regression (${m.regression_units})`}
                    </div>
                    <div>
                      <strong>Validation Scope:</strong> {m.dataset_curation.cv_method}
                    </div>
                    <div className="text-[#4e6d80]">{m.limitations}</div>
                  </div>
                ) : (
                  <div className="text-[11px] text-[#355266] space-y-1">
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-2 font-mono text-[10.5px] bg-[#f4fafc] border border-[#dcecf1] rounded-lg p-2">
                      <div>
                        <div className="font-sans font-semibold text-[#0c2235]">Dataset Curation</div>
                        <div>
                          Curated n={m.dataset_curation.curated_compounds} (Train {m.dataset_curation.train_compounds} / ExtTest {m.dataset_curation.external_test_compounds})
                        </div>
                        <div>Scaffolds: {m.dataset_curation.unique_murcko_scaffolds} · h*={m.critical_leverage}</div>
                      </div>
                      <div>
                        <div className="font-sans font-semibold text-[#0c2235]">5-Fold Scaffold CV</div>
                        <div>
                          R²={m.cv_regression.r2.toFixed(3)} · RMSE={m.cv_regression.rmse.toFixed(3)} · MAE={m.cv_regression.mae.toFixed(3)}
                        </div>
                        <div>
                          ROC-AUC={m.cv_classification.roc_auc.toFixed(3)} · F1={m.cv_classification.f1.toFixed(3)}
                        </div>
                      </div>
                      <div>
                        <div className="font-sans font-semibold text-[#0c2235]">External Scaffold Test</div>
                        <div>
                          R²={m.test_regression.r2.toFixed(3)} · RMSE={m.test_regression.rmse.toFixed(3)} · MAE={m.test_regression.mae.toFixed(3)}
                        </div>
                        <div>
                          ROC-AUC={m.test_classification.roc_auc.toFixed(3)} · Acc={m.test_classification.accuracy.toFixed(3)}
                        </div>
                      </div>
                    </div>
                    {m.validation_warning && (
                      <div className="text-[10.5px] text-amber-900 bg-amber-50/75 border border-amber-200 rounded px-2 py-1">
                        {m.validation_warning}
                      </div>
                    )}
                    <div className="text-[#4e6d80]">
                      <strong>Methodology &amp; Limits:</strong> {m.algorithm}. {m.limitations}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </details>

      {/* D. COMPUTATIONAL ENGINES AND DATA PROVENANCE (One Dedicated Expandable Section) */}
      <details className="glass-panel rounded-2xl px-4 py-3 text-[12px]">
        <summary className="font-semibold text-[#0c2235] cursor-pointer select-none">
          D · Computational Engines &amp; Data Provenance ({analysis.engine_statuses.length} subsystems)
        </summary>
        <div className="mt-3 space-y-2.5">
          <div className="text-[11px] text-[#355266] bg-[#f4fafc] border border-[#dcecf1] rounded-lg px-3 py-2 flex flex-wrap items-center justify-between gap-2">
            <span>
              <strong>Runtime:</strong> RDKit WASM v{analysis.rdkit_version}
              {analysis.summary.duration_ms ? ` · Execution: ${(analysis.summary.duration_ms / 1000).toFixed(2)}s` : ''}
              {analysis.summary.source_database ? ` · Source Library: ${analysis.summary.source_database} (${analysis.summary.source_target_label || ''})` : ''}
            </span>
            <span className="text-[#4e6d80]">
              3D conformers are computationally generated for inspection only and do not alter 2D QSAR predictions.
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {analysis.engine_statuses.map((eng) => (
              <div key={eng.engine} className="p-2.5 rounded-lg bg-white/88 border border-[#cce3eb]">
                <div className="flex items-center justify-between gap-2 mb-1">
                  <span className="font-bold text-[#0c2235]">{eng.engine}</span>
                  <span className="px-2 py-0.5 rounded bg-[#e6f6f7] text-[#0c6b70] border border-[#a8d8db] text-[10px] font-semibold shrink-0">
                    {eng.status}
                  </span>
                </div>
                <div className="text-[10.5px] font-medium text-[#0d7a7f] mb-1">{eng.role}</div>
                <p className="text-[11px] text-[#456377]">{eng.details}</p>
              </div>
            ))}
          </div>
        </div>
      </details>

      {/* Structure Zoom Modal (Interactive 3D or 2D depending on active tab) */}
      {zoomStructure && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#0c2235]/35 backdrop-blur-sm p-4"
          onClick={() => setZoomStructure(false)}
        >
          <div
            className="glass-panel-strong max-w-2xl w-full p-5 rounded-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-3 mb-3 border-b border-[#c8e2ea]">
              <h3 className="text-[15px] font-bold text-[#0c2235]">
                {mol.compound_name} — {structureMode === '3d' ? 'Interactive 3D MMFF94 Conformer' : '2D Chemical Structure'}
              </h3>
              <button
                type="button"
                onClick={() => setZoomStructure(false)}
                className="glass-btn p-1.5 rounded-lg cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            {structureMode === '3d' ? (
              <Molecule3DViewer
                conformer={resolvedConformer3d}
                compoundName={mol.compound_name}
                heightClass="h-[380px]"
              />
            ) : resolvedSvg ? (
              <div
                className="w-full h-[360px] bg-white rounded-xl border border-[#cde3e9] flex items-center justify-center p-4 [&_svg]:w-full [&_svg]:h-full"
                dangerouslySetInnerHTML={{ __html: resolvedSvg }}
              />
            ) : null}
          </div>
        </div>
      )}
    </div>
  );
};
