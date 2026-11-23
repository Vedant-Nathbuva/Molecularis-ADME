import React, { useState, useRef, useEffect } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import {
  Play,
  AlertCircle,
  Loader2,
  ChevronDown,
  Trash2,
  X,
  ArrowLeft,
  ArrowRight,
  ArrowDown,
  ChevronRight,
  Info,
  Upload,
  FileSpreadsheet,
  Home,
  Database,
  Search,
  ExternalLink,
  Square,
} from 'lucide-react';
import { ChemicalEditor, ChemicalEditorHandle } from './ChemicalEditor';
import { MolecularBackdrop } from './MolecularBackdrop';
import { QsarResultsView } from './QsarResultsView';
import type {
  CompoundDatabaseSource,
  QsarAnalysisResponse,
  QsarDatabaseTargetHit,
  QsarEngineCapabilityStatus,
  QsarModelMetadata,
  QsarScreeningJobStatus,
} from '../../server/qsar/types';

interface QsarWorkspaceProps {
  onBackExploration: () => void;
  onBackHome: () => void;
}

const GLASS_EASE: [number, number, number, number] = [0.16, 1, 0.3, 1];

interface QsarExamplePreset {
  name: string;
  category: string;
  smiles: string;
}

const QSAR_EXAMPLES: QsarExamplePreset[] = [
  {
    name: 'Gefitinib (EGFR Inhibitor)',
    category: 'Kinase / Anticancer Positive Control',
    smiles: 'COc1cc2ncnc(Nc3ccc(F)c(Cl)c3)c2cc1OCCCN1CCOCC1 Gefitinib',
  },
  {
    name: 'Celecoxib (COX-2 Inhibitor)',
    category: 'Anti-inflammatory Sulfonamide',
    smiles: 'Cc1ccc(-c2cc(C(F)(F)F)nn2-c2ccc(S(N)(=O)=O)cc2)cc1 Celecoxib',
  },
  {
    name: '1-Nitropyrene & Aspirin (AMES Control)',
    category: 'OCHEM AMES Positive / Negative Pair',
    smiles: [
      'O=[N+]([O-])c1ccc2ccc3cccc4ccc1c2c34 1-Nitropyrene',
      'CC(=O)Oc1ccccc1C(=O)O Aspirin',
    ].join('\n'),
  },
  {
    name: 'Haloperidol (DRD2 Antagonist)',
    category: 'Dopamine D2 Receptor Ligand',
    smiles: 'O=C(CCCN1CCC(O)(c2ccc(Cl)cc2)CC1)c1ccc(F)cc1 Haloperidol',
  },
  {
    name: 'Multi-Target QSAR Benchmark (6 Drugs)',
    category: 'Diverse Screening Library',
    smiles: [
      'COc1cc2ncnc(Nc3ccc(F)c(Cl)c3)c2cc1OCCCN1CCOCC1 Gefitinib',
      'Cc1ccc(-c2cc(C(F)(F)F)nn2-c2ccc(S(N)(=O)=O)cc2)cc1 Celecoxib',
      'O=C(CCCN1CCC(O)(c2ccc(Cl)cc2)CC1)c1ccc(F)cc1 Haloperidol',
      'CN(CCOc1ccc(CC2SC(=O)NC2=O)cc1)c1ccccn1 Rosiglitazone',
      'O=C(O)c1cn(C2CC2)c2cc(N3CCNCC3)c(F)cc2c1=O Ciprofloxacin',
      'CC(=O)Oc1ccccc1C(=O)O Aspirin',
    ].join('\n'),
  },
  {
    name: 'Cisplatin (Out-of-Domain Control)',
    category: 'Inorganic Platinum Complex Guard',
    smiles: 'O=[Pt](=O)(N)N Cisplatin',
  },
];

export const QsarWorkspace: React.FC<QsarWorkspaceProps> = ({
  onBackExploration,
  onBackHome,
}) => {
  const prefersReduced = useReducedMotion();
  const [activeSection, setActiveSection] = useState<'input' | 'results'>('input');
  const [workspaceScrollProgress, setWorkspaceScrollProgress] = useState(0);
  const [isMidTransition, setIsMidTransition] = useState(false);

  const chemicalEditorRef = useRef<ChemicalEditorHandle>(null);
  const snapContainerRef = useRef<HTMLDivElement>(null);
  const inputSectionRef = useRef<HTMLElement>(null);
  const resultsSectionRef = useRef<HTMLElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const programmaticLockUntilRef = useRef(0);
  const activeJobIdRef = useRef<string | null>(null);

  const [inputMode, setInputMode] = useState<'smiles' | 'csv' | 'database'>('smiles');
  const [smilesInput, setSmilesInput] = useState<string>(
    'COc1cc2ncnc(Nc3ccc(F)c(Cl)c3)c2cc1OCCCN1CCOCC1 Gefitinib'
  );
  const [csvFileName, setCsvFileName] = useState<string>('');
  const [csvContent, setCsvContent] = useState<string>('');

  // Database target search & screening state
  const [dbSource, setDbSource] = useState<CompoundDatabaseSource>('chembl');
  const [dbQuery, setDbQuery] = useState<string>('EGFR');
  const [dbSearching, setDbSearching] = useState(false);
  const [dbAccessNote, setDbAccessNote] = useState<string>('');
  const [dbTargets, setDbTargets] = useState<QsarDatabaseTargetHit[]>([]);
  const [selectedDbTarget, setSelectedDbTarget] = useState<QsarDatabaseTargetHit | null>(null);
  const [dbMaxCompounds, setDbMaxCompounds] = useState<number>(250);
  const [dbPreviewLoading, setDbPreviewLoading] = useState(false);

  // Catalog state
  const [modelsCatalog, setModelsCatalog] = useState<QsarModelMetadata[]>([]);
  const [engineStatuses, setEngineStatuses] = useState<QsarEngineCapabilityStatus[]>([]);
  const [selectedModelIds, setSelectedModelIds] = useState<string[]>([]);

  // Job / inference state
  const [isPredicting, setIsPredicting] = useState(false);
  const [jobProgress, setJobProgress] = useState<QsarScreeningJobStatus | null>(null);
  const [analysis, setAnalysis] = useState<QsarAnalysisResponse | null>(null);
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [errorMessages, setErrorMessages] = useState<string[]>([]);
  const [exampleDropdownOpen, setExampleDropdownOpen] = useState(false);
  const [activeModal, setActiveModal] = useState<'models' | 'methodology' | null>(null);

  useEffect(() => {
    let active = true;
    fetch('/api/qsar/models')
      .then((r) => r.json())
      .then((data) => {
        if (!active || !data?.success) return;
        const catalog: QsarModelMetadata[] = data.models || [];
        setModelsCatalog(catalog);
        setEngineStatuses(data.engine_statuses || []);
        // Default: all 8 curated targets + OCHEM AMES (#1) & ALOGPS LogPow (#535) for fast default turnaround
        const defaultIds = catalog
          .filter(
            (m) =>
              m.engine_source !== 'OCHEM Live Model Service' ||
              m.ochem_model_id === 1 ||
              m.ochem_model_id === 535
          )
          .map((m) => m.id);
        setSelectedModelIds(defaultIds);
      })
      .catch(() => {
        // Non-blocking
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const container = snapContainerRef.current;
    if (!container) return;

    let rafId = 0;
    const onScroll = () => {
      if (rafId) return;
      rafId = window.requestAnimationFrame(() => {
        rafId = 0;
        const maxScroll = Math.max(1, container.scrollHeight - container.clientHeight);
        const st = container.scrollTop;
        if (!prefersReduced) {
          setWorkspaceScrollProgress(Math.min(1, Math.max(0, st / maxScroll)));
        }
        const target2 = resultsSectionRef.current?.offsetTop ?? container.clientHeight;
        if (analysis && target2 > 10) {
          setIsMidTransition(st > 4 && st < target2 - 4);
          setActiveSection(st >= target2 * 0.45 ? 'results' : 'input');
        } else {
          setIsMidTransition(false);
          setActiveSection('input');
        }
      });
    };

    container.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      container.removeEventListener('scroll', onScroll);
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [analysis, prefersReduced]);

  const scrollToInput = () => {
    setActiveSection('input');
    programmaticLockUntilRef.current = Date.now() + 500;
    snapContainerRef.current?.scrollTo({
      top: 0,
      behavior: prefersReduced ? 'auto' : 'smooth',
    });
  };

  const scrollToResults = () => {
    if (!analysis || !resultsSectionRef.current) return;
    setActiveSection('results');
    programmaticLockUntilRef.current = Date.now() + 500;
    snapContainerRef.current?.scrollTo({
      top: resultsSectionRef.current.offsetTop,
      behavior: prefersReduced ? 'auto' : 'smooth',
    });
  };

  const handleTransferSmiles = (smiles: string) => {
    if (!smiles) return;
    setInputMode('smiles');
    setSmilesInput((prev) => {
      const trimmed = prev.trim();
      return trimmed ? `${trimmed}\n${smiles}` : smiles;
    });
  };

  const handleToggleModel = (id: string) => {
    setSelectedModelIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const content = String(reader.result || '');
      setCsvFileName(file.name);
      setCsvContent(content);
      setInputMode('csv');
      setErrorMessages([]);
    };
    reader.readAsText(file);
  };

  const handleDownloadSampleCsv = () => {
    const sample = [
      'Compound_ID,SMILES',
      'Gefitinib,COc1cc2ncnc(Nc3ccc(F)c(Cl)c3)c2cc1OCCCN1CCOCC1',
      'Celecoxib,Cc1ccc(-c2cc(C(F)(F)F)nn2-c2ccc(S(N)(=O)=O)cc2)cc1',
      'Haloperidol,O=C(CCCN1CCC(O)(c2ccc(Cl)cc2)CC1)c1ccc(F)cc1',
      'Ciprofloxacin,O=C(O)c1cn(C2CC2)c2cc(N3CCNCC3)c(F)cc2c1=O',
    ].join('\n');
    const blob = new Blob([sample], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'molecularis_qsar_sample_batch.csv';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleSearchDatabase = async (sourceOverride?: CompoundDatabaseSource) => {
    const src = sourceOverride || dbSource;
    setDbSearching(true);
    setErrorMessages([]);
    setSelectedDbTarget(null);
    try {
      const resp = await fetch(`/api/qsar/db/targets?source=${encodeURIComponent(src)}&q=${encodeURIComponent(dbQuery.trim() || 'EGFR')}`);
      const data = await resp.json();
      setDbAccessNote(data.access_note || '');
      setDbTargets(Array.isArray(data.targets) ? data.targets : []);
      if (Array.isArray(data.targets) && data.targets.length > 0) {
        setSelectedDbTarget(data.targets[0]);
      }
    } catch (err: any) {
      setErrorMessages([`Database target lookup failed: ${err.message || 'Network error'}`]);
    } finally {
      setDbSearching(false);
    }
  };

  const handleLoadDbToSmiles = async () => {
    if (!selectedDbTarget) return;
    setDbPreviewLoading(true);
    setErrorMessages([]);
    try {
      const resp = await fetch('/api/qsar/db/compounds', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          source: selectedDbTarget.source,
          targetId: selectedDbTarget.target_id,
          maxCompounds: Math.min(500, dbMaxCompounds),
        }),
      });
      const data = await resp.json();
      if (!resp.ok || !data?.success) {
        setErrorMessages([data?.error || 'Failed to retrieve compounds.']);
        return;
      }
      const lines = (data.compounds || []).map((c: any) => `${c.smiles} ${c.name.replace(/\s+/g, '_')}`);
      setSmilesInput(lines.join('\n'));
      setInputMode('smiles');
    } catch (err: any) {
      setErrorMessages([`Failed to load compounds: ${err.message}`]);
    } finally {
      setDbPreviewLoading(false);
    }
  };

  const handleCancelJob = async () => {
    const id = activeJobIdRef.current;
    if (!id) return;
    try {
      await fetch(`/api/qsar/jobs/${encodeURIComponent(id)}`, { method: 'DELETE' });
    } catch {
      // ignore
    }
    activeJobIdRef.current = null;
    setIsPredicting(false);
    setJobProgress(null);
  };

  const handleRunQsar = async () => {
    if (selectedModelIds.length === 0) {
      setErrorMessages(['Please select at least one OCHEM or Curated QSAR endpoint model before running screening.']);
      return;
    }

    if (inputMode === 'csv' && !csvContent.trim()) {
      setErrorMessages(['Please upload a valid CSV dataset file containing a SMILES column.']);
      return;
    }

    if (inputMode === 'smiles' && !smilesInput.trim()) {
      setErrorMessages(['Please enter at least one SMILES entry or transfer a drawn structure first.']);
      return;
    }

    if (inputMode === 'database') {
      if (dbSource === 'ochem') {
        setErrorMessages(['OCHEM record browser requires login. Select ChEMBL or PubChem for compound retrieval, then run OCHEM prediction models below.']);
        return;
      }
      if (!selectedDbTarget) {
        setErrorMessages(['Search and select a ChEMBL or PubChem biological target/assay first.']);
        return;
      }
    }

    setIsPredicting(true);
    setErrorMessages([]);
    setJobProgress(null);

    try {
      const payload =
        inputMode === 'database' && selectedDbTarget
          ? {
              dbSource: selectedDbTarget.source,
              dbTargetId: selectedDbTarget.target_id,
              dbTargetLabel: selectedDbTarget.name,
              dbMaxCompounds,
              selectedModelIds,
              includeChemblLookup: false,
            }
          : {
              text: inputMode === 'smiles' ? smilesInput : undefined,
              csvText: inputMode === 'csv' ? csvContent : undefined,
              selectedModelIds,
              includeChemblLookup: true,
            };

      const startRes = await fetch('/api/qsar/screen', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const startJson = await startRes.json();
      if (!startRes.ok || !startJson?.job?.job_id) {
        setErrorMessages([startJson?.error || 'Failed to launch screening job.']);
        setIsPredicting(false);
        return;
      }

      const jobId: string = startJson.job.job_id;
      activeJobIdRef.current = jobId;
      setJobProgress(startJson.job);

      // Poll async job until completed, failed, or cancelled
      while (activeJobIdRef.current === jobId) {
        await new Promise((r) => setTimeout(r, 850));
        if (activeJobIdRef.current !== jobId) break;

        const pollRes = await fetch(`/api/qsar/jobs/${encodeURIComponent(jobId)}`);
        const pollJson = await pollRes.json();
        if (!pollRes.ok || !pollJson?.job) {
          setErrorMessages([pollJson?.error || 'Lost connection to screening job.']);
          break;
        }
        const st: QsarScreeningJobStatus = pollJson.job;
        setJobProgress(st);

        if (st.status === 'completed' && st.result) {
          const data = st.result;
          setAnalysis(data);
          setSelectedIndex(0);
          if (data.errors?.length) {
            setErrorMessages(data.errors);
          }
          window.requestAnimationFrame(() => {
            window.requestAnimationFrame(() => {
              if (resultsSectionRef.current && snapContainerRef.current) {
                resultsSectionRef.current.scrollTop = 0;
                snapContainerRef.current.scrollTo({
                  top: resultsSectionRef.current.offsetTop,
                  behavior: prefersReduced ? 'auto' : 'smooth',
                });
                setActiveSection('results');
              }
            });
          });
          break;
        }
        if (st.status === 'failed' || st.status === 'cancelled') {
          if (st.error) setErrorMessages([st.error]);
          break;
        }
      }
    } catch (err: any) {
      setErrorMessages([`QSAR prediction server error: ${err.message || 'Server unavailable'}`]);
    } finally {
      activeJobIdRef.current = null;
      setIsPredicting(false);
    }
  };

  const csvPreviewRows = csvContent
    ? csvContent.split(/\r?\n/).filter((l) => l.trim()).length
    : 0;

  const ochemModels = modelsCatalog.filter((m) => m.engine_source === 'OCHEM Live Model Service');
  const localModels = modelsCatalog.filter((m) => m.engine_source !== 'OCHEM Live Model Service');

  return (
    <div className="relative h-dvh flex flex-col overflow-hidden text-[#0f2438] font-sans print-shell">
      <MolecularBackdrop variant="workspace" scrollProgress={workspaceScrollProgress} />

      {/* Top Sticky Header */}
      <header className="no-print shrink-0 z-30 glass-header-bar border-b border-[#bedce5]">
        <div className="max-w-[1440px] mx-auto px-5 sm:px-7 h-14 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={onBackExploration}
              className="glass-btn h-8 px-2.5 rounded-lg text-[12px] font-medium inline-flex items-center gap-1 cursor-pointer shrink-0"
              title="Back to Molecular Exploration"
            >
              <ArrowLeft className="w-3.5 h-3.5 text-[#0d7a7f]" />
              <span className="hidden sm:inline">Back</span>
            </button>

            <div className="flex items-baseline gap-3 min-w-0">
              <button
                type="button"
                onClick={onBackHome}
                className="text-[18px] font-bold tracking-tight text-[#0c2235] hover:text-[#0d7a7f] transition-colors font-sans cursor-pointer whitespace-nowrap"
                title="Return to MOLECULARIS Introduction"
              >
                MOLECULARIS
              </button>
              <span className="hidden lg:inline text-[13px] text-[#4f6d80] font-normal truncate">
                QSAR Modelling &amp; High-Throughput OCHEM Screening
              </span>
            </div>
          </div>

          <nav className="flex items-center gap-4 sm:gap-5 text-[13.5px] font-sans flex-wrap">
            <button
              type="button"
              onClick={scrollToInput}
              className={`py-1.5 transition-colors cursor-pointer whitespace-nowrap border-b-[2.5px] ${
                activeSection === 'input'
                  ? 'text-[#0d7a7f] font-semibold border-[#0d7a7f]'
                  : 'text-[#244054] hover:text-[#0d7a7f] font-medium border-transparent'
              }`}
            >
              QSAR Input
            </button>
            {analysis && (
              <button
                type="button"
                onClick={scrollToResults}
                className={`py-1.5 transition-colors cursor-pointer whitespace-nowrap border-b-[2.5px] ${
                  activeSection === 'results'
                    ? 'text-[#0d7a7f] font-semibold border-[#0d7a7f]'
                    : 'text-[#244054] hover:text-[#0d7a7f] font-medium border-transparent'
                }`}
              >
                Results ({analysis.results.length})
              </button>
            )}
            <span className="hidden sm:inline h-4 w-px bg-[#b6d8e2]" aria-hidden="true" />
            <button
              type="button"
              onClick={() => setActiveModal('models')}
              className="py-1.5 text-[#244054] hover:text-[#0d7a7f] font-medium transition-colors cursor-pointer whitespace-nowrap border-b-[2.5px] border-transparent"
            >
              Models &amp; Validation
            </button>
            <button
              type="button"
              onClick={() => setActiveModal('methodology')}
              className="py-1.5 text-[#244054] hover:text-[#0d7a7f] font-medium transition-colors cursor-pointer whitespace-nowrap border-b-[2.5px] border-transparent"
            >
              Methodology
            </button>
            <button
              type="button"
              onClick={onBackHome}
              className="glass-btn h-8 px-2.5 rounded-lg text-[12px] font-medium inline-flex items-center gap-1 cursor-pointer"
              title="Home"
            >
              <Home className="w-3.5 h-3.5 text-[#0d7a7f]" />
              <span className="hidden sm:inline">Home</span>
            </button>
          </nav>
        </div>
      </header>

      {/* Scroll-Snap Stage Container */}
      <div
        ref={snapContainerRef}
        className="relative z-10 flex-1 overflow-y-auto snap-y snap-mandatory print-scroll-reset"
      >
        {/* SECTION 1: QSAR Input Stage */}
        <section
          ref={inputSectionRef}
          aria-label="QSAR Modelling Input"
          className="no-print h-full snap-start snap-always overflow-y-auto print-scroll-reset"
        >
          <div className="min-h-full max-w-[1440px] w-full mx-auto px-5 sm:px-7 py-3 flex flex-col justify-between gap-2.5">
            <div className="flex flex-col flex-1 space-y-2.5">
              {/* Concise Scope Banner */}
              <motion.div
                initial={prefersReduced ? false : { opacity: 0, y: 8, scale: 0.992 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                transition={{ duration: 0.4, delay: 0.02, ease: GLASS_EASE }}
                className="glass-scope-banner rounded-[14px] px-4 py-2 text-[12.5px] text-[#1e3d52] leading-[1.45] flex items-center gap-3"
              >
                <span className="w-6 h-6 rounded-full bg-[#0d7a7f] text-white flex items-center justify-center shrink-0 shadow-[0_2px_6px_rgba(13,122,127,0.28)]">
                  <Info className="w-3.5 h-3.5" />
                </span>
                <div>
                  <strong className="text-[#0c2235] font-semibold">Integrated QSAR &amp; OCHEM Scope:</strong> Combines live <strong>OCHEM</strong> (ochem.eu) batched QSAR models with native applicability domains and scaffold-validated local target ensembles, plus high-throughput <strong>ChEMBL / PubChem</strong> library retrieval.
                </div>
              </motion.div>

              {/* Error Banner */}
              {errorMessages.length > 0 && (
                <div className="px-4 py-2 bg-rose-50/90 backdrop-blur-sm border border-rose-200 rounded-xl text-xs text-rose-800 flex items-start gap-2.5">
                  <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                  <div className="space-y-0.5">
                    <strong className="block text-rose-900 font-semibold">QSAR Screening Notice</strong>
                    {errorMessages.slice(0, 4).map((msg, idx) => (
                      <p key={idx} className="text-[11px]">{msg}</p>
                    ))}
                  </div>
                </div>
              )}

              {/* Left Chemical Editor + Transfer + Right Multi-Mode Screening Input */}
              <div className="flex-1 flex flex-col lg:grid lg:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] gap-3.5 lg:gap-5 items-stretch min-h-0">
                <motion.div
                  initial={prefersReduced ? false : { opacity: 0, y: 12, scale: 0.99 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  transition={{ duration: 0.46, delay: 0.06, ease: GLASS_EASE }}
                  className="flex flex-col min-w-0"
                >
                  <ChemicalEditor
                    ref={chemicalEditorRef}
                    onTransferSmiles={handleTransferSmiles}
                    currentSmiles={smilesInput.trim().split(/\r?\n/)[0]?.split(/\s+/)[0]}
                    isTransitioning={isMidTransition}
                  />
                </motion.div>

                <motion.div
                  initial={prefersReduced ? false : { opacity: 0, scale: 0.9 }}
                  animate={{ opacity: 1, scale: 1 }}
                  transition={{ duration: 0.4, delay: 0.12, ease: GLASS_EASE }}
                  className="flex items-center justify-center shrink-0"
                >
                  <button
                    type="button"
                    onClick={() => chemicalEditorRef.current?.transferSmiles()}
                    className="w-11 h-11 rounded-full bg-gradient-to-b from-white to-[#edf8fa] backdrop-blur-md border border-[#b8dbe5] shadow-[0_6px_20px_-4px_rgba(14,72,88,0.22),inset_0_1px_0_rgba(255,255,255,0.98)] flex items-center justify-center text-[#0d7a7f] hover:bg-[#0d7a7f] hover:from-[#0d7a7f] hover:to-[#0a6368] hover:text-white hover:border-[#0d7a7f] hover:scale-105 active:scale-95 transition-all cursor-pointer"
                    title="Transfer drawn structure to QSAR SMILES list"
                    aria-label="Transfer drawn structure to QSAR SMILES list"
                  >
                    <ChevronRight className="hidden lg:block w-5 h-5 stroke-[2.25]" />
                    <ArrowDown className="block lg:hidden w-4 h-4" />
                  </button>
                </motion.div>

                {/* Right Panel: SMILES List | CSV Upload | Database Target Screening */}
                <motion.div
                  initial={prefersReduced ? false : { opacity: 0, y: 12, scale: 0.99 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  transition={{ duration: 0.46, delay: 0.1, ease: GLASS_EASE }}
                  className="glass-panel rounded-2xl overflow-hidden flex flex-col min-w-0"
                >
                  <div className="glass-toolbar flex items-center justify-between h-12 px-3.5 border-b border-[#c8e2ea] text-xs gap-2">
                    <div className="inline-flex rounded-lg p-0.5 bg-white/75 border border-[#c0dce5]">
                      <button
                        type="button"
                        onClick={() => setInputMode('smiles')}
                        className={`px-2.5 py-1 rounded-md text-[11.5px] font-semibold transition-colors cursor-pointer ${
                          inputMode === 'smiles' ? 'bg-[#0d7a7f] text-white' : 'text-[#2e4b5f] hover:text-[#0c2235]'
                        }`}
                      >
                        SMILES List
                      </button>
                      <button
                        type="button"
                        onClick={() => setInputMode('csv')}
                        className={`px-2.5 py-1 rounded-md text-[11.5px] font-semibold transition-colors cursor-pointer ${
                          inputMode === 'csv' ? 'bg-[#0d7a7f] text-white' : 'text-[#2e4b5f] hover:text-[#0c2235]'
                        }`}
                      >
                        CSV Batch
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setInputMode('database');
                          if (dbTargets.length === 0 && !dbAccessNote) {
                            handleSearchDatabase(dbSource);
                          }
                        }}
                        className={`px-2.5 py-1 rounded-md text-[11.5px] font-semibold transition-colors cursor-pointer inline-flex items-center gap-1 ${
                          inputMode === 'database' ? 'bg-[#0d7a7f] text-white' : 'text-[#2e4b5f] hover:text-[#0c2235]'
                        }`}
                      >
                        <Database className="w-3 h-3" />
                        <span>Database Screening</span>
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        if (inputMode === 'smiles') setSmilesInput('');
                        else if (inputMode === 'csv') {
                          setCsvContent('');
                          setCsvFileName('');
                        } else {
                          setSelectedDbTarget(null);
                          setDbTargets([]);
                          setDbAccessNote('');
                        }
                        setErrorMessages([]);
                      }}
                      className="glass-btn h-8 px-2.5 text-[11.5px] font-medium hover:text-rose-700 rounded-lg inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5 text-[#3e5c70]" />
                      <span className="hidden sm:inline">Clear</span>
                    </button>
                  </div>

                  {inputMode === 'smiles' && (
                    <div className="p-3.5 pb-2.5 flex-1 flex flex-col">
                      <textarea
                        value={smilesInput}
                        onChange={(e) => setSmilesInput(e.target.value)}
                        placeholder="COc1cc2ncnc(Nc3ccc(F)c(Cl)c3)c2cc1OCCCN1CCOCC1 Gefitinib"
                        rows={7}
                        className="w-full flex-1 min-h-[155px] p-3 font-mono text-[12.5px] border border-[#bedbe4] rounded-xl focus:border-[#0d7a7f] focus:ring-1 focus:ring-[#0d7a7f]/25 outline-none resize-none leading-relaxed text-[#0c2235] placeholder:text-[#7390a3] bg-white/95 shadow-[inset_0_1px_2px_rgba(14,68,86,0.04)]"
                      />
                      <div className="text-[11px] text-[#4e6d80] mt-1.5 flex items-center justify-between">
                        <span>One SMILES entry per line (up to 3,000 compounds via async screening queue).</span>
                        <span className="font-medium text-[#1f3d52]">
                          {smilesInput.split('\n').filter((l) => l.trim()).length} line(s)
                        </span>
                      </div>
                    </div>
                  )}

                  {inputMode === 'csv' && (
                    <div className="p-3.5 flex-1 flex flex-col justify-between gap-2.5">
                      <input
                        ref={fileInputRef}
                        type="file"
                        accept=".csv,.tsv,.txt"
                        onChange={handleFileUpload}
                        className="hidden"
                      />

                      <div
                        onClick={() => fileInputRef.current?.click()}
                        className="flex-1 min-h-[145px] border-2 border-dashed border-[#a6d2de] hover:border-[#0d7a7f] rounded-xl bg-white/85 hover:bg-white/95 transition-colors flex flex-col items-center justify-center p-4 text-center cursor-pointer"
                      >
                        <div className="w-9 h-9 rounded-full bg-[#e8f6f8] border border-[#b4dce6] flex items-center justify-center text-[#0d7a7f] mb-2">
                          {csvFileName ? <FileSpreadsheet className="w-4 h-4" /> : <Upload className="w-4 h-4" />}
                        </div>
                        {csvFileName ? (
                          <>
                            <div className="text-[13px] font-bold text-[#0c2235]">{csvFileName}</div>
                            <div className="text-[11.5px] text-[#0d7a7f] font-medium mt-0.5">
                              {csvPreviewRows} line(s) loaded · Ready for async batch QSAR screening
                            </div>
                            <div className="text-[11px] text-[#537083] mt-0.5">Click to replace CSV dataset</div>
                          </>
                        ) : (
                          <>
                            <div className="text-[13px] font-semibold text-[#0c2235]">
                              Click to upload a CSV / TSV compound library
                            </div>
                            <div className="text-[11.5px] text-[#4e6d80] mt-1 max-w-sm">
                              Auto-detects <code className="font-mono">SMILES</code> &amp;{' '}
                              <code className="font-mono">Name / Compound_ID</code> (screens up to 3,000 compounds).
                            </div>
                          </>
                        )}
                      </div>

                      <div className="flex items-center justify-between text-[11.5px] text-[#4e6d80]">
                        <span>Need a formatted template?</span>
                        <button
                          type="button"
                          onClick={handleDownloadSampleCsv}
                          className="text-[#0d7a7f] font-semibold hover:underline cursor-pointer"
                        >
                          Download Sample CSV
                        </button>
                      </div>
                    </div>
                  )}

                  {inputMode === 'database' && (
                    <div className="p-3.5 flex-1 flex flex-col gap-2 min-h-[180px]">
                      {/* Source + Search Row */}
                      <div className="flex flex-wrap items-center gap-2">
                        <div className="inline-flex rounded-lg p-0.5 bg-white/80 border border-[#bfd9e2]">
                          {(['chembl', 'pubchem', 'ochem'] as CompoundDatabaseSource[]).map((src) => (
                            <button
                              key={src}
                              type="button"
                              onClick={() => {
                                setDbSource(src);
                                handleSearchDatabase(src);
                              }}
                              className={`px-2 py-1 rounded text-[11px] font-semibold uppercase cursor-pointer transition-colors ${
                                dbSource === src ? 'bg-[#0d7a7f] text-white' : 'text-[#355266] hover:text-[#0c2235]'
                              }`}
                            >
                              {src}
                            </button>
                          ))}
                        </div>

                        <div className="flex-1 min-w-[160px] flex items-center gap-1.5">
                          <input
                            type="text"
                            value={dbQuery}
                            onChange={(e) => setDbQuery(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') handleSearchDatabase();
                            }}
                            placeholder="Target gene/assay (e.g. EGFR, DRD2, PTGS2)"
                            className="flex-1 h-8 px-2.5 rounded-lg border border-[#bdd9e2] bg-white/95 text-[12px] text-[#0c2235] focus:outline-none focus:border-[#0d7a7f]"
                          />
                          <button
                            type="button"
                            onClick={() => handleSearchDatabase()}
                            disabled={dbSearching}
                            className="glass-btn-teal h-8 px-3 rounded-lg text-[11.5px] font-semibold inline-flex items-center gap-1 cursor-pointer shrink-0"
                          >
                            {dbSearching ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Search className="w-3.5 h-3.5" />}
                            <span>Find</span>
                          </button>
                        </div>
                      </div>

                      {dbAccessNote && (
                        <div className="text-[11px] text-[#2c4b5f] bg-[#eef8fa]/90 border border-[#c6e2ea] rounded-lg px-2.5 py-1.5">
                          {dbAccessNote}
                        </div>
                      )}

                      {/* Target List */}
                      {dbTargets.length > 0 && (
                        <div className="flex-1 max-h-[120px] overflow-y-auto border border-[#c8e2ea] rounded-xl bg-white/90 divide-y divide-[#e4f0f4]">
                          {dbTargets.map((t) => {
                            const active = selectedDbTarget?.target_id === t.target_id && selectedDbTarget?.source === t.source;
                            return (
                              <div
                                key={`${t.source}-${t.target_id}`}
                                onClick={() => setSelectedDbTarget(t)}
                                className={`px-3 py-1.5 cursor-pointer flex items-center justify-between gap-2 text-[11.5px] transition-colors ${
                                  active ? 'bg-[#e6f6f7]' : 'hover:bg-[#f4fbfc]'
                                }`}
                              >
                                <div className="min-w-0">
                                  <div className="font-semibold text-[#0c2235] truncate">{t.name}</div>
                                  <div className="text-[10.5px] text-[#4e6d80] truncate">
                                    {t.target_id}
                                    {t.organism ? ` · ${t.organism}` : ''}
                                    {t.record_count_hint ? ` · ~${t.record_count_hint.toLocaleString()} records` : ''}
                                  </div>
                                </div>
                                <a
                                  href={t.source_url}
                                  target="_blank"
                                  rel="noreferrer"
                                  onClick={(e) => e.stopPropagation()}
                                  className="text-[#0d7a7f] hover:underline shrink-0"
                                  title="View target in source database"
                                >
                                  <ExternalLink className="w-3.5 h-3.5" />
                                </a>
                              </div>
                            );
                          })}
                        </div>
                      )}

                      {/* Selected Target Library Size Controls */}
                      {selectedDbTarget && (
                        <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[11.5px]">
                          <div className="flex items-center gap-2">
                            <span className="font-semibold text-[#0c2235]">Retrieve Limit:</span>
                            <select
                              value={dbMaxCompounds}
                              onChange={(e) => setDbMaxCompounds(Number(e.target.value))}
                              className="h-7 px-2 rounded-md border border-[#bdd9e2] bg-white text-[11.5px] font-medium text-[#0c2235] cursor-pointer"
                            >
                              <option value={100}>100 compounds</option>
                              <option value={250}>250 compounds</option>
                              <option value={500}>500 compounds</option>
                              <option value={1000}>1,000 compounds</option>
                              <option value={2000}>2,000 compounds</option>
                            </select>
                          </div>

                          <button
                            type="button"
                            onClick={handleLoadDbToSmiles}
                            disabled={dbPreviewLoading}
                            className="glass-btn h-7 px-2.5 rounded-md text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                          >
                            {dbPreviewLoading && <Loader2 className="w-3 h-3 animate-spin" />}
                            <span>Copy Sample to SMILES List</span>
                          </button>
                        </div>
                      )}
                    </div>
                  )}

                  {/* Endpoint & OCHEM Model Selector Strip */}
                  {modelsCatalog.length > 0 && (
                    <div className="glass-toolbar px-3.5 py-2 border-t border-[#c8e2ea]">
                      <div className="flex items-center justify-between mb-1.5 text-[11px] flex-wrap gap-1">
                        <span className="font-semibold text-[#0c2235]">
                          Selected Models ({selectedModelIds.length}/{modelsCatalog.length})
                        </span>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setSelectedModelIds(ochemModels.map((m) => m.id))}
                            className="text-[#0d7a7f] font-semibold hover:underline cursor-pointer"
                          >
                            OCHEM Live ({ochemModels.length})
                          </button>
                          <button
                            type="button"
                            onClick={() => setSelectedModelIds(localModels.map((m) => m.id))}
                            className="text-[#0d7a7f] font-semibold hover:underline cursor-pointer"
                          >
                            Curated ({localModels.length})
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setSelectedModelIds(
                                selectedModelIds.length === modelsCatalog.length
                                  ? []
                                  : modelsCatalog.map((m) => m.id)
                              )
                            }
                            className="text-[#0d7a7f] font-semibold hover:underline cursor-pointer"
                          >
                            {selectedModelIds.length === modelsCatalog.length ? 'Clear' : 'All'}
                          </button>
                        </div>
                      </div>

                      <div className="max-h-[115px] overflow-y-auto space-y-1.5 pr-1">
                        {ochemModels.length > 0 && (
                          <div className="flex flex-wrap gap-1 items-center">
                            <span className="text-[10px] font-bold uppercase tracking-wider text-[#0c6b70] mr-1">OCHEM:</span>
                            {ochemModels.map((m) => {
                              const checked = selectedModelIds.includes(m.id);
                              return (
                                <button
                                  key={m.id}
                                  type="button"
                                  onClick={() => handleToggleModel(m.id)}
                                  className={`px-2 py-0.5 rounded-md text-[10.5px] font-medium border transition-colors cursor-pointer ${
                                    checked
                                      ? 'bg-[#0d7a7f] text-white border-[#0d7a7f]'
                                      : 'bg-white/75 text-[#49667a] border-[#cbdfe6] hover:text-[#0c2235]'
                                  }`}
                                  title={`${m.name} (${m.ochem_url})`}
                                >
                                  #{m.ochem_model_id} {m.name.split(' (')[0]}
                                </button>
                              );
                            })}
                          </div>
                        )}

                        {localModels.length > 0 && (
                          <div className="flex flex-wrap gap-1 items-center">
                            <span className="text-[10px] font-bold uppercase tracking-wider text-[#4e6d80] mr-1">Curated:</span>
                            {localModels.map((m) => {
                              const checked = selectedModelIds.includes(m.id);
                              return (
                                <button
                                  key={m.id}
                                  type="button"
                                  onClick={() => handleToggleModel(m.id)}
                                  className={`px-2 py-0.5 rounded-md text-[10.5px] font-medium border transition-colors cursor-pointer ${
                                    checked
                                      ? 'bg-[#e6f6f7] text-[#0c6b70] border-[#8fcfd2]'
                                      : 'bg-white/75 text-[#537083] border-[#cbdfe6] hover:text-[#0c2235]'
                                  }`}
                                >
                                  {m.target_name.split(' (')[0]} ({m.regression_endpoint})
                                </button>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                </motion.div>
              </div>
            </div>

            {/* Progress Bar when Running Async Job */}
            {isPredicting && jobProgress && (
              <div className="glass-panel rounded-xl px-4 py-2.5 border border-[#a5d3df]">
                <div className="flex items-center justify-between text-[11.5px] font-medium text-[#0c2235] mb-1">
                  <span className="truncate">{jobProgress.ochem_detail || jobProgress.stage_label}</span>
                  <span className="font-mono font-semibold text-[#0d7a7f] shrink-0 ml-2">
                    {jobProgress.percent}%
                  </span>
                </div>
                <div className="w-full h-1.5 bg-[#d9edf2] rounded-full overflow-hidden">
                  <div
                    className="h-full bg-[#0d7a7f] transition-all duration-300"
                    style={{ width: `${Math.max(4, Math.min(100, jobProgress.percent))}%` }}
                  />
                </div>
              </div>
            )}

            {/* Action Bar */}
            <motion.div
              initial={prefersReduced ? false : { opacity: 0, y: 8, scale: 0.992 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              transition={{ duration: 0.42, delay: 0.14, ease: GLASS_EASE }}
              className="flex flex-col gap-1.5"
            >
              <div className="flex items-center justify-between gap-2 pt-2 border-t border-[#bfe0e8] flex-wrap">
                <div>
                  {analysis && (
                    <button
                      type="button"
                      onClick={scrollToResults}
                      className="glass-btn h-8.5 px-3.5 rounded-lg text-[12.5px] font-medium hover:text-[#0d7a7f] inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <span>View QSAR Results ({analysis.results.length})</span>
                      <ArrowRight className="w-3.5 h-3.5 text-[#0d7a7f]" />
                    </button>
                  )}
                </div>

                <div className="flex items-center gap-2.5">
                  <div className="relative">
                    <button
                      type="button"
                      onClick={() => setExampleDropdownOpen(!exampleDropdownOpen)}
                      className="glass-btn h-8.5 px-3.5 text-[12.5px] font-medium rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <span>Load example</span>
                      <ChevronDown className="w-3.5 h-3.5 text-[#537083]" />
                    </button>

                    {exampleDropdownOpen && (
                      <div className="glass-panel-strong absolute right-0 bottom-full mb-1.5 w-72 rounded-xl py-1 z-30 divide-y divide-[#d7e8ed] text-xs max-h-80 overflow-y-auto">
                        {QSAR_EXAMPLES.map((ex, i) => (
                          <button
                            key={i}
                            type="button"
                            onClick={() => {
                              setInputMode('smiles');
                              setSmilesInput(ex.smiles);
                              setExampleDropdownOpen(false);
                              setErrorMessages([]);
                            }}
                            className="w-full text-left px-3 py-1.5 hover:bg-[#eaf6f8] transition-colors flex flex-col cursor-pointer"
                          >
                            <span className="font-semibold text-[#0c2235]">{ex.name}</span>
                            <span className="text-[10.5px] text-[#537083]">{ex.category}</span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>

                  {isPredicting && (
                    <button
                      type="button"
                      onClick={handleCancelJob}
                      className="glass-btn h-8.5 px-3 rounded-lg text-[12px] font-semibold text-rose-700 hover:bg-rose-50 inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Square className="w-3 h-3 fill-current" />
                      <span>Cancel</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={handleRunQsar}
                    disabled={isPredicting}
                    className="h-8.5 px-5 bg-[#0d7a7f] hover:bg-[#095e62] disabled:opacity-50 text-white text-[12.5px] font-semibold rounded-lg shadow-[0_4px_12px_rgba(13,122,127,0.24)] transition-all active:scale-[0.98] inline-flex items-center gap-2 cursor-pointer"
                  >
                    {isPredicting ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        <span>Screening...</span>
                      </>
                    ) : (
                      <>
                        <Play className="w-3.5 h-3.5 fill-current" />
                        <span>
                          {inputMode === 'database' && selectedDbTarget
                            ? `Screen ${dbMaxCompounds} Compounds`
                            : 'Run QSAR Screening'}
                        </span>
                      </>
                    )}
                  </button>
                </div>
              </div>

              {!analysis && (
                <footer className="pt-1 flex flex-col sm:flex-row items-center justify-between gap-2 text-[11px] text-[#537083]">
                  <div>
                    <strong className="text-[#163246]">MOLECULARIS</strong> &copy; 2026 · QSAR Target &amp; OCHEM Screening
                  </div>
                  <div>Live OCHEM REST · ChEMBL &amp; PubChem · Scaffold-Validated Ensembles</div>
                </footer>
              )}
            </motion.div>
          </div>
        </section>

        {/* SECTION 2: QSAR Results Stage */}
        {analysis && (
          <section
            ref={resultsSectionRef}
            aria-label="QSAR Prediction Results"
            className="h-full snap-start snap-always overflow-y-auto print-scroll-reset border-t border-[#bfe0e8]"
          >
            <div className="min-h-full max-w-[1440px] w-full mx-auto px-5 sm:px-7 py-3.5 flex flex-col justify-between gap-4">
              <div className="space-y-2.5">
                <div className="no-print flex items-center gap-3">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-[#4e6b7f] whitespace-nowrap">
                    QSAR Screening Results · {analysis.results.length}{' '}
                    {analysis.results.length === 1 ? 'compound' : 'compounds'}
                  </span>
                  <div className="h-px flex-1 bg-[#c9e1e8]" />
                </div>

                <QsarResultsView
                  analysis={analysis}
                  selectedIndex={selectedIndex}
                  onSelectIndex={setSelectedIndex}
                  onClose={() => {
                    scrollToInput();
                    setAnalysis(null);
                    setActiveSection('input');
                  }}
                  onScrollToInput={scrollToInput}
                />
              </div>

              <footer className="no-print pt-2 border-t border-[#cbe2e8] flex flex-col sm:flex-row items-center justify-between gap-2 text-[11px] text-[#537083]">
                <div>
                  <strong className="text-[#163246]">MOLECULARIS</strong> &copy; 2026 · QSAR Target &amp; OCHEM Screening
                </div>
                <div>RDKit WASM v{analysis.rdkit_version} · Live OCHEM ModelService &amp; Scaffold Ensembles</div>
              </footer>
            </div>
          </section>
        )}
      </div>

      {/* Modal: Models & Cross-Validation Performance */}
      {activeModal === 'models' && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#0c2235]/35 backdrop-blur-sm p-4"
          onClick={() => setActiveModal(null)}
        >
          <div
            className="glass-panel-strong max-w-5xl w-full p-5 rounded-2xl max-h-[86vh] overflow-y-auto text-[12.5px] text-[#2c475a]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex justify-between items-start gap-3 pb-3 mb-4 border-b border-[#c8e2ea]">
              <div>
                <h2 className="text-[15.5px] font-bold text-[#0c2235]">Integrated OCHEM &amp; Curated QSAR Models</h2>
                <p className="text-[12px] text-[#4e6d80] mt-0.5">
                  Live OCHEM REST public models report per-prediction accuracy &amp; DM applicability domains; local models report full 80/20 Bemis–Murcko scaffold CV and external test validation metrics.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setActiveModal(null)}
                className="glass-btn p-1.5 rounded-lg cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="overflow-x-auto border border-[#cde3e9] rounded-xl bg-white/85 mb-4">
              <table className="w-full text-left border-collapse text-[11.5px]">
                <thead>
                  <tr className="bg-[#eaf6f9] border-b border-[#cde3e9] text-[#0c2235] font-semibold">
                    <th className="py-2 px-3">Model / Engine</th>
                    <th className="py-2 px-3">Source / Target</th>
                    <th className="py-2 px-3">Dataset / Reference</th>
                    <th className="py-2 px-3">5-Fold CV (R² / RMSE)</th>
                    <th className="py-2 px-3">Ext. Test (R² / AUC)</th>
                    <th className="py-2 px-3">Notes / Limitations</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#e2eff3]">
                  {modelsCatalog.map((m) => {
                    const isOchem = m.engine_source === 'OCHEM Live Model Service';
                    return (
                      <tr key={m.id}>
                        <td className="py-2 px-3 font-semibold text-[#0c2235]">
                          <div>{m.name}</div>
                          <div className="text-[10.5px] font-normal text-[#0d7a7f]">
                            {m.regression_endpoint} · {m.category}
                          </div>
                        </td>
                        <td className="py-2 px-3">
                          {isOchem && m.ochem_url ? (
                            <a href={m.ochem_url} target="_blank" rel="noreferrer" className="text-[#0d7a7f] font-semibold hover:underline">
                              {m.target_id}
                            </a>
                          ) : (
                            m.target_id
                          )}
                        </td>
                        <td className="py-2 px-3 font-mono">
                          {isOchem
                            ? 'Live on ochem.eu'
                            : `${m.dataset_curation.curated_compounds} (${m.dataset_curation.train_compounds}/${m.dataset_curation.external_test_compounds})`}
                        </td>
                        <td className="py-2 px-3 font-mono">
                          {isOchem ? 'Live OCHEM Acc/DM' : `${m.cv_regression.r2.toFixed(2)} / ${m.cv_regression.rmse.toFixed(2)}`}
                        </td>
                        <td className="py-2 px-3 font-mono">
                          {isOchem ? 'External Hosted' : `${m.test_regression.r2.toFixed(2)} / ${m.test_classification.roc_auc.toFixed(3)}`}
                        </td>
                        <td className="py-2 px-3 text-[11px] max-w-[260px]">
                          {m.validation_warning || m.limitations}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {engineStatuses.length > 0 && (
              <div className="space-y-2">
                <h3 className="text-[13px] font-bold text-[#0c2235]">Computational Engine &amp; API Status</h3>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                  {engineStatuses.map((s) => (
                    <div key={s.engine} className="p-3 rounded-xl bg-white/80 border border-[#cde3e9] text-[11.5px]">
                      <div className="flex items-center justify-between gap-2 mb-1">
                        <strong className="text-[#0c2235]">{s.engine}</strong>
                        <span className="px-2 py-0.5 rounded bg-[#edf8fa] border border-[#b4dce6] text-[10px] font-semibold text-[#0c6b70]">
                          {s.status}
                        </span>
                      </div>
                      <p className="text-[#456377]">{s.details}</p>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Modal: Scientific Methodology */}
      {activeModal === 'methodology' && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#0c2235]/35 backdrop-blur-sm p-4"
          onClick={() => setActiveModal(null)}
        >
          <div
            className="glass-panel-strong max-w-2xl w-full p-5 rounded-2xl max-h-[86vh] overflow-y-auto text-[12.5px] leading-relaxed text-[#2c475a]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex justify-between items-start gap-3 pb-3 mb-4 border-b border-[#c8e2ea]">
              <div>
                <h2 className="text-[15.5px] font-bold text-[#0c2235]">Hybrid OCHEM + Curated QSAR Architecture</h2>
                <p className="text-[12px] text-[#4e6d80] mt-0.5">
                  Live OCHEM REST integration, database screening retrieval, and applicability domain diagnostics.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setActiveModal(null)}
                className="glass-btn p-1.5 rounded-lg cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="divide-y divide-[#d7e8ed]">
              <div className="pb-3">
                <h3 className="font-semibold text-[#0c2235] text-[13px] mb-1">1. Live OCHEM REST Prediction Service</h3>
                <p>
                  Canonicalized parent SMILES are submitted via TLS-verified SDF (<code className="font-mono">$$$$</code>) batches to{' '}
                  <code className="font-mono">ochem.eu/modelservice/getPrediction.do</code> and polled asynchronously until completion. Native OCHEM applicability domains (<code className="font-mono">insideAD</code>, DM distance, estimated accuracy) are reported verbatim without emulation.
                </p>
              </div>
              <div className="py-3">
                <h3 className="font-semibold text-[#0c2235] text-[13px] mb-1">2. High-Throughput Compound Database Retrieval</h3>
                <p>
                  Targets and bioassays searched on EBI ChEMBL and NCBI PubChem retrieve only molecular structures and IDs cleanly through asynchronous chunked screening jobs—never leaking external assay readouts into QSAR predictors.
                </p>
              </div>
              <div className="py-3">
                <h3 className="font-semibold text-[#0c2235] text-[13px] mb-1">3. Scaffold-Validated Target Ensembles</h3>
                <p>
                  Curated target models blend L2-Ridge Regression, Newton-IRLS L2-Logistic Classification, and ECFP4 Tanimoto-kNN trained inside 80/20 Bemis–Murcko scaffold splits with leverage <code className="font-mono">h/h*</code> applicability domains.
                </p>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
