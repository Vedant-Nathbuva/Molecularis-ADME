import React, { useState, useRef, useEffect } from 'react';
import { AnimatePresence, motion, useMotionValue, useReducedMotion } from 'motion/react';
import { ChemicalEditor, ChemicalEditorHandle } from './components/ChemicalEditor';
import { ResultsReport } from './components/ResultsReport';
import { LandingIntro } from './components/LandingIntro';
import { ExplorationHub } from './components/ExplorationHub';
import { QsarWorkspace } from './components/QsarWorkspace';
import { MolecularBackdrop } from './components/MolecularBackdrop';
import { MoleculeAnalysis, AnalysisResponse, CompoundPreset, ValidationReport } from './types';
import {
  Play,
  AlertCircle,
  Loader2,
  ChevronDown,
  Trash2,
  X,
  ArrowRight,
  ArrowDown,
  ChevronRight,
  Info
} from 'lucide-react';

const GLASS_EASE: [number, number, number, number] = [0.16, 1, 0.3, 1];

type AppView = 'landing' | 'exploration' | 'adme' | 'qsar';

export default function App() {
  const [currentView, setCurrentView] = useState<AppView>('landing');
  const showLanding = currentView !== 'adme';
  const [workspaceScrollProgress, setWorkspaceScrollProgress] = useState<number>(0);
  const [activeSection, setActiveSection] = useState<'workspace' | 'results'>('workspace');
  const [isMidTransition, setIsMidTransition] = useState<boolean>(false);

  const chemicalEditorRef = useRef<ChemicalEditorHandle>(null);
  const snapContainerRef = useRef<HTMLDivElement>(null);
  const editorSectionRef = useRef<HTMLElement>(null);
  const resultsSectionRef = useRef<HTMLElement>(null);
  const lastSettledSectionRef = useRef<'workspace' | 'results'>('workspace');
  const programmaticLockUntilRef = useRef<number>(0);
  const resultsScrollMotion = useMotionValue(0);
  const prefersReduced = useReducedMotion();

  const [smilesInput, setSmilesInput] = useState<string>('CC(=O)Oc1ccccc1C(=O)O Aspirin');
  const [isAnalyzing, setIsAnalyzing] = useState<boolean>(false);
  const [results, setResults] = useState<MoleculeAnalysis[] | null>(null);
  const [selectedIndex, setSelectedIndex] = useState<number>(0);
  const [errorMessages, setErrorMessages] = useState<string[]>([]);
  const [activeModal, setActiveModal] = useState<'docs' | 'models' | 'validation' | 'citing' | null>(null);
  const [exampleDropdownOpen, setExampleDropdownOpen] = useState(false);

  const [validationReport, setValidationReport] = useState<ValidationReport | null>(null);
  const [isValidating, setIsValidating] = useState<boolean>(false);
  const [validationError, setValidationError] = useState<string | null>(null);

  useEffect(() => {
    if (showLanding) {
      setWorkspaceScrollProgress(0);
      setActiveSection('workspace');
      setIsMidTransition(false);
      lastSettledSectionRef.current = 'workspace';
      return;
    }

    const container = snapContainerRef.current;
    if (!container) return;

    let rafId = 0;
    let settleTimerId = 0;

    const getSection2Top = () => resultsSectionRef.current?.offsetTop ?? container.clientHeight;

    const settleIfMidway = () => {
      if (!results) {
        setIsMidTransition(false);
        return;
      }
      if (Date.now() < programmaticLockUntilRef.current) return;

      const target2 = getSection2Top();
      const st = container.scrollTop;
      if (target2 <= 10) return;

      if (st > 2 && st < target2 - 2) {
        const startedAtWorkspace = lastSettledSectionRef.current === 'workspace';
        const goToResults = startedAtWorkspace
          ? st > target2 * 0.16
          : st >= target2 * 0.84;

        const targetTop = goToResults ? target2 : 0;
        programmaticLockUntilRef.current = Date.now() + 450;
        container.scrollTo({
          top: targetTop,
          behavior: prefersReduced ? 'auto' : 'smooth',
        });
      }
    };

    const updateSnapScroll = () => {
      if (settleTimerId) window.clearTimeout(settleTimerId);
      settleTimerId = window.setTimeout(settleIfMidway, 140);

      if (rafId) return;
      rafId = window.requestAnimationFrame(() => {
        rafId = 0;
        const maxScroll = Math.max(1, container.scrollHeight - container.clientHeight);
        const st = container.scrollTop;
        const target2 = getSection2Top();
        const progress = Math.min(1, Math.max(0, st / maxScroll));

        if (!prefersReduced) {
          setWorkspaceScrollProgress(progress);
        }

        if (results && target2 > 10) {
          const mid = st > 4 && st < target2 - 4;
          setIsMidTransition(mid);
          if (st <= 3) {
            lastSettledSectionRef.current = 'workspace';
          } else if (st >= target2 - 3) {
            lastSettledSectionRef.current = 'results';
          }
          setActiveSection(st >= target2 * 0.45 ? 'results' : 'workspace');
        } else {
          setIsMidTransition(false);
          lastSettledSectionRef.current = 'workspace';
          setActiveSection('workspace');
        }
      });
    };

    const handleScrollEnd = () => {
      if (settleTimerId) {
        window.clearTimeout(settleTimerId);
        settleTimerId = 0;
      }
      settleIfMidway();
    };

    container.addEventListener('scroll', updateSnapScroll, { passive: true });
    container.addEventListener('scrollend', handleScrollEnd, { passive: true });
    updateSnapScroll();

    return () => {
      container.removeEventListener('scroll', updateSnapScroll);
      container.removeEventListener('scrollend', handleScrollEnd);
      if (rafId) window.cancelAnimationFrame(rafId);
      if (settleTimerId) window.clearTimeout(settleTimerId);
    };
  }, [showLanding, prefersReduced, results]);

  const navigateTo = (view: AppView) => {
    setCurrentView(view);
    if (view === 'adme') {
      setActiveSection('workspace');
      lastSettledSectionRef.current = 'workspace';
    }
    window.scrollTo({ top: 0, behavior: 'auto' });
  };

  const scrollToEditor = () => {
    setActiveSection('workspace');
    lastSettledSectionRef.current = 'workspace';
    programmaticLockUntilRef.current = Date.now() + 550;
    if (snapContainerRef.current) {
      snapContainerRef.current.scrollTo({ top: 0, behavior: prefersReduced ? 'auto' : 'smooth' });
    } else if (editorSectionRef.current) {
      editorSectionRef.current.scrollIntoView({
        behavior: prefersReduced ? 'auto' : 'smooth',
        block: 'start',
      });
    }
  };

  const scrollToResults = () => {
    if (!results) return;
    setActiveSection('results');
    lastSettledSectionRef.current = 'results';
    programmaticLockUntilRef.current = Date.now() + 550;
    if (snapContainerRef.current && resultsSectionRef.current) {
      snapContainerRef.current.scrollTo({
        top: resultsSectionRef.current.offsetTop,
        behavior: prefersReduced ? 'auto' : 'smooth',
      });
    } else if (resultsSectionRef.current) {
      resultsSectionRef.current.scrollIntoView({
        behavior: prefersReduced ? 'auto' : 'smooth',
        block: 'start',
      });
    }
  };

  useEffect(() => {
    if (showLanding) return;
    const editorEl = editorSectionRef.current;
    const resultsEl = resultsSectionRef.current;

    const onWorkspaceWheel = (e: WheelEvent) => {
      if (!results || e.ctrlKey || e.metaKey) return;
      if (Date.now() < programmaticLockUntilRef.current) {
        if (e.deltaY > 0) e.preventDefault();
        return;
      }
      const target = e.target as HTMLElement | null;
      if (target && target.tagName === 'TEXTAREA' && target.scrollHeight > target.clientHeight + 2) {
        return;
      }
      if (!editorEl) return;
      const atBottom = editorEl.scrollTop + editorEl.clientHeight >= editorEl.scrollHeight - 2;
      if (e.deltaY > 6 && atBottom && snapContainerRef.current && snapContainerRef.current.scrollTop < 6) {
        e.preventDefault();
        scrollToResults();
      }
    };

    const onResultsWheel = (e: WheelEvent) => {
      if (e.ctrlKey || e.metaKey) return;
      if (Date.now() < programmaticLockUntilRef.current) {
        if (e.deltaY < 0) e.preventDefault();
        return;
      }
      if (!resultsEl) return;
      if (e.deltaY < -6 && resultsEl.scrollTop <= 2 && snapContainerRef.current && snapContainerRef.current.scrollTop > 4) {
        e.preventDefault();
        scrollToEditor();
      }
    };

    editorEl?.addEventListener('wheel', onWorkspaceWheel, { passive: false });
    resultsEl?.addEventListener('wheel', onResultsWheel, { passive: false });

    return () => {
      editorEl?.removeEventListener('wheel', onWorkspaceWheel);
      resultsEl?.removeEventListener('wheel', onResultsWheel);
    };
  }, [showLanding, results, prefersReduced]);

  const handleResultsSectionScroll = (e: React.UIEvent<HTMLElement>) => {
    if (prefersReduced) return;
    const el = e.currentTarget;
    const maxScroll = Math.max(1, el.scrollHeight - el.clientHeight);
    resultsScrollMotion.set(Math.min(1, Math.max(0, el.scrollTop / maxScroll)));
  };

  // Available examples
  const examples: CompoundPreset[] = [
    { name: 'Aspirin', smiles: 'CC(=O)Oc1ccccc1C(=O)O Aspirin', category: 'Analgesic / Anti-inflammatory', mw: 180.16 },
    { name: 'Ibuprofen', smiles: 'CC(C)Cc1ccc(cc1)C(C)C(=O)O Ibuprofen', category: 'NSAID / Propionic acid', mw: 206.28 },
    { name: 'Paracetamol', smiles: 'CC(=O)Nc1ccc(O)cc1 Paracetamol', category: 'Analgesic / Antipyretic', mw: 151.16 },
    { name: 'Caffeine', smiles: 'Cn1c(=O)c2c(ncn2C)n(C)c1=O Caffeine', category: 'CNS Stimulant / Methylxanthine', mw: 194.19 },
    { name: 'Atorvastatin', smiles: 'CC(C)c1c(C(=O)Nc2ccccc2)c(-c2ccccc2)c(-c2ccc(F)cc2)n1CC[C@@H](O)C[C@@H](O)CC(=O)O Atorvastatin', category: 'Statin / HMG-CoA reductase inhibitor', mw: 558.64 },
    { name: 'Imatinib', smiles: 'Cc1ccc(cc1Nc1nccc(n1)c1cccnc1)NC(=O)c1ccc(cc1)CN1CCN(C)CC1 Imatinib', category: 'Tyrosine kinase inhibitor (Gleevec)', mw: 493.60 },
    { name: 'Omeprazole', smiles: 'COc1ccc2[nH]c(nc2c1)S(=O)Cc1ncc(C)c(OC)c1C Omeprazole', category: 'Proton-pump inhibitor', mw: 345.42 },
    { name: 'Metformin', smiles: 'CN(C)C(=N)NC(=N)N Metformin', category: 'Biguanide / Antidiabetic', mw: 129.16 },
    { name: 'Ciprofloxacin', smiles: 'O=C(O)c1cn(C2CC2)c2cc(N3CCNCC3)c(F)cc2c1=O Ciprofloxacin', category: 'Fluoroquinolone antibiotic', mw: 331.34 },
    { name: 'Diazepam', smiles: 'CN1C(=O)CN=C(c2ccccc2)c2cc(Cl)ccc21 Diazepam', category: 'Benzodiazepine / Anxiolytic', mw: 284.74 },
    { name: 'Clinical Screening Library (5 Drugs)', smiles: 'CC(=O)Oc1ccccc1C(=O)O Aspirin\nCC(C)Cc1ccc(cc1)C(C)C(=O)O Ibuprofen\nCn1c(=O)c2c(ncn2C)n(C)c1=O Caffeine\nCN(C)C(=N)NC(=N)N Metformin\nCN1C(=O)CN=C(c2ccccc2)c2cc(Cl)ccc21 Diazepam', category: 'Diverse ADME Comparison', mw: 0 }
  ];

  const handleTransferSmiles = (smiles: string) => {
    if (!smiles) return;
    setSmilesInput(prev => {
      const trimmed = prev.trim();
      return trimmed ? `${trimmed}\n${smiles}` : smiles;
    });
  };

  const handleFillExample = (example: CompoundPreset) => {
    setSmilesInput(example.smiles);
    setExampleDropdownOpen(false);
    setErrorMessages([]);
  };

  const handleClear = () => {
    setSmilesInput('');
    setErrorMessages([]);
  };

  const handleOpenValidation = async () => {
    setActiveModal('validation');
    if (validationReport) return;
    setIsValidating(true);
    setValidationError(null);
    try {
      const res = await fetch('/api/validation');
      const data = await res.json();
      if (!res.ok || !data.success) {
        setValidationError(data.error || 'Failed to execute validation suite.');
      } else {
        setValidationReport(data.report);
      }
    } catch (err: any) {
      setValidationError(err.message || 'Validation server request failed.');
    } finally {
      setIsValidating(false);
    }
  };

  const handleRunValidationAgain = async () => {
    setIsValidating(true);
    setValidationError(null);
    try {
      const res = await fetch('/api/validation');
      const data = await res.json();
      if (!res.ok || !data.success) {
        setValidationError(data.error || 'Failed to execute validation suite.');
      } else {
        setValidationReport(data.report);
      }
    } catch (err: any) {
      setValidationError(err.message || 'Validation server request failed.');
    } finally {
      setIsValidating(false);
    }
  };

  const handleRunAnalysis = async () => {
    const text = smilesInput.trim();
    if (!text) {
      setErrorMessages(['Please enter at least one valid SMILES string or draw a molecule first.']);
      return;
    }

    setIsAnalyzing(true);
    setErrorMessages([]);

    try {
      const response = await fetch('/api/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text })
      });

      const data: AnalysisResponse = await response.json();

      if (!response.ok || !data.success) {
        setErrorMessages(data.errors && data.errors.length > 0 ? data.errors : [data.error || 'Failed to calculate molecular properties.']);
        setIsAnalyzing(false);
        return;
      }

      setResults(data.data);
      setSelectedIndex(0);
      if (data.errors && data.errors.length > 0) {
        setErrorMessages(data.errors);
      }
      window.requestAnimationFrame(() => {
        window.requestAnimationFrame(() => {
          if (resultsSectionRef.current) {
            resultsSectionRef.current.scrollTop = 0;
            resultsScrollMotion.set(0);
            lastSettledSectionRef.current = 'results';
            programmaticLockUntilRef.current = Date.now() + 550;
            if (snapContainerRef.current) {
              snapContainerRef.current.scrollTo({
                top: resultsSectionRef.current.offsetTop,
                behavior: prefersReduced ? 'auto' : 'smooth',
              });
            } else {
              resultsSectionRef.current.scrollIntoView({
                behavior: prefersReduced ? 'auto' : 'smooth',
                block: 'start',
              });
            }
            setActiveSection('results');
          }
        });
      });
    } catch (err: any) {
      setErrorMessages([`Network or calculation engine error: ${err.message || 'Server unavailable'}`]);
    } finally {
      setIsAnalyzing(false);
    }
  };

  if (currentView === 'landing') {
    return (
      <AnimatePresence mode="wait">
        <motion.div
          key="landing"
          initial={prefersReduced ? false : { opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          exit={prefersReduced ? undefined : { opacity: 0, y: -16, scale: 0.985 }}
          transition={{ duration: 0.34, ease: GLASS_EASE }}
        >
          <LandingIntro onGetStarted={() => navigateTo('exploration')} />
        </motion.div>
      </AnimatePresence>
    );
  }

  if (currentView === 'exploration') {
    return (
      <AnimatePresence mode="wait">
        <motion.div
          key="exploration"
          initial={prefersReduced ? false : { opacity: 0, y: 20, scale: 0.982 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={prefersReduced ? undefined : { opacity: 0, y: -14, scale: 0.988 }}
          transition={{ duration: 0.38, ease: GLASS_EASE }}
        >
          <ExplorationHub
            onSelectAdme={() => navigateTo('adme')}
            onSelectQsar={() => navigateTo('qsar')}
            onBackHome={() => navigateTo('landing')}
          />
        </motion.div>
      </AnimatePresence>
    );
  }

  if (currentView === 'qsar') {
    return (
      <AnimatePresence mode="wait">
        <motion.div
          key="qsar"
          initial={prefersReduced ? false : { opacity: 0, y: 18, scale: 0.986 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={prefersReduced ? undefined : { opacity: 0, y: -12 }}
          transition={{ duration: 0.36, ease: GLASS_EASE }}
        >
          <QsarWorkspace
            onBackExploration={() => navigateTo('exploration')}
            onBackHome={() => navigateTo('landing')}
          />
        </motion.div>
      </AnimatePresence>
    );
  }

  return (
    <motion.div
      key="adme"
      initial={prefersReduced ? false : { opacity: 0, y: 16, scale: 0.988 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ duration: 0.36, ease: GLASS_EASE }}
      className="relative h-dvh flex flex-col overflow-hidden text-[#0f2438] font-sans print-shell"
    >
      <MolecularBackdrop variant="workspace" scrollProgress={workspaceScrollProgress} />

      {/* Top Sticky Header */}
      <header className="no-print shrink-0 z-30 glass-header-bar border-b border-[#bedce5]">
        <div className="max-w-[1440px] mx-auto px-5 sm:px-7 h-14 flex items-center justify-between gap-4">
          {/* Brand Title & Subtitle */}
          <div className="flex items-baseline gap-3.5 min-w-0">
            <button
              type="button"
              onClick={() => navigateTo('landing')}
              className="text-[18px] font-bold tracking-tight text-[#0c2235] hover:text-[#0d7a7f] transition-colors font-sans cursor-pointer whitespace-nowrap"
              title="Return to MOLECULARIS Introduction"
            >
              MOLECULARIS
            </button>
            <span className="hidden md:inline text-[13px] text-[#4f6d80] font-normal truncate">
              Molecular Informatics &amp; ADME Prediction
            </span>
          </div>

          {/* Primary Navigation */}
          <nav className="flex items-center gap-5 sm:gap-6 text-[13.5px] font-sans flex-wrap">
            <button
              type="button"
              onClick={scrollToEditor}
              className={`py-1.5 transition-colors cursor-pointer whitespace-nowrap border-b-[2.5px] ${
                activeSection === 'workspace'
                  ? 'text-[#0d7a7f] font-semibold border-[#0d7a7f]'
                  : 'text-[#244054] hover:text-[#0d7a7f] font-medium border-transparent'
              }`}
            >
              Molecular Input
            </button>
            {results && (
              <button
                type="button"
                onClick={scrollToResults}
                className={`py-1.5 transition-colors cursor-pointer whitespace-nowrap border-b-[2.5px] ${
                  activeSection === 'results'
                    ? 'text-[#0d7a7f] font-semibold border-[#0d7a7f]'
                    : 'text-[#244054] hover:text-[#0d7a7f] font-medium border-transparent'
                }`}
              >
                Results ({results.length})
              </button>
            )}
            <span className="hidden sm:inline h-4 w-px bg-[#b6d8e2]" aria-hidden="true" />
            <button
              type="button"
              onClick={() => setActiveModal('docs')}
              className="py-1.5 text-[#244054] hover:text-[#0d7a7f] font-medium transition-colors cursor-pointer whitespace-nowrap border-b-[2.5px] border-transparent"
            >
              Documentation
            </button>
            <button
              type="button"
              onClick={() => setActiveModal('models')}
              className="py-1.5 text-[#244054] hover:text-[#0d7a7f] font-medium transition-colors cursor-pointer whitespace-nowrap border-b-[2.5px] border-transparent"
            >
              Models
            </button>
            <button
              type="button"
              onClick={() => setActiveModal('citing')}
              className="py-1.5 text-[#244054] hover:text-[#0d7a7f] font-medium transition-colors cursor-pointer whitespace-nowrap border-b-[2.5px] border-transparent"
            >
              Citing
            </button>
          </nav>
        </div>
      </header>

      {/* Precision Vertical Scroll-Snap Stage Container */}
      <div
        ref={snapContainerRef}
        className="relative z-10 flex-1 overflow-y-auto snap-y snap-mandatory print-scroll-reset"
      >
        {/* SECTION 1: Molecular Workspace (Design, Draw and SMILES Interface) */}
        <section
          id="molecular-workspace"
          ref={editorSectionRef}
          aria-label="Molecular Workspace"
          className="no-print h-full snap-start snap-always overflow-y-auto print-scroll-reset"
        >
          <div className="min-h-full max-w-[1440px] w-full mx-auto px-5 sm:px-7 py-3 flex flex-col justify-between gap-2.5">
            <div className="flex flex-col flex-1 space-y-2.5">
              {/* Concise Scope Notice */}
              <motion.div
                initial={prefersReduced ? false : { opacity: 0, y: 8, scale: 0.992 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                transition={{ duration: 0.4, delay: 0.02, ease: GLASS_EASE }}
                className="glass-scope-banner rounded-[14px] px-4 py-2.5 text-[12.5px] text-[#1e3d52] leading-[1.45] flex items-center gap-3"
              >
                <span className="w-6 h-6 rounded-full bg-[#0d7a7f] text-white flex items-center justify-center shrink-0 shadow-[0_2px_6px_rgba(13,122,127,0.28)]" aria-hidden="true">
                  <Info className="w-3.5 h-3.5" />
                </span>
                <div>
                  <strong className="text-[#0c2235] font-semibold">Scope:</strong> Deterministic RDKit descriptors, peer-reviewed lipophilicity and solubility models, BOILED-Egg permeation profiles, applicability domain diagnostics, and computational provenance. Unavailable models are disclosed explicitly rather than approximated.
                </div>
              </motion.div>

              {/* Error Messages Banner */}
              {errorMessages.length > 0 && (
                <div className="px-4 py-2.5 bg-rose-50/90 backdrop-blur-sm border border-rose-200 rounded-xl text-xs text-rose-800 flex items-start gap-2.5">
                  <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
                  <div className="space-y-1">
                    <strong className="block text-rose-900 font-semibold">Validation &amp; Calculation Notice</strong>
                    {errorMessages.map((msg, idx) => (
                      <p key={idx} className="text-[11px]">{msg}</p>
                    ))}
                  </div>
                </div>
              )}

              {/* Input Section (Chemical Editor on Left, Circular Transfer Arrow in Center, SMILES List on Right) */}
              <div className="flex-1 flex flex-col lg:grid lg:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] gap-3.5 lg:gap-5 items-stretch min-h-0">
                {/* Option A: Chemical Structure Editor */}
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

                {/* Relocated Transfer Button: Arrow inside a White Frosted Circle between both boxes */}
                <motion.div
                  initial={prefersReduced ? false : { opacity: 0, scale: 0.9 }}
                  animate={{ opacity: 1, scale: 1 }}
                  transition={{ duration: 0.4, delay: 0.12, ease: GLASS_EASE }}
                  className="flex items-center justify-center shrink-0"
                >
                  <button
                    type="button"
                    onClick={() => chemicalEditorRef.current?.transferSmiles()}
                    className="w-11 h-11 rounded-full bg-gradient-to-b from-white to-[#edf8fa] backdrop-blur-md border border-[#b8dbe5] shadow-[0_6px_20px_-4px_rgba(14,72,88,0.22),inset_0_1px_0_rgba(255,255,255,0.98)] flex items-center justify-center text-[#0d7a7f] hover:bg-[#0d7a7f] hover:from-[#0d7a7f] hover:to-[#0a6368] hover:text-white hover:border-[#0d7a7f] hover:scale-105 active:scale-95 transition-all cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#0d7a7f]"
                    title="Transfer drawn structure to SMILES list"
                    aria-label="Transfer drawn structure to SMILES list"
                  >
                    <ChevronRight className="hidden lg:block w-5 h-5 stroke-[2.25]" />
                    <ArrowDown className="block lg:hidden w-4 h-4" />
                  </button>
                </motion.div>

                {/* Option B: Enter SMILES List */}
                <motion.div
                  initial={prefersReduced ? false : { opacity: 0, y: 12, scale: 0.99 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  transition={{ duration: 0.46, delay: 0.1, ease: GLASS_EASE }}
                  className="glass-panel rounded-2xl overflow-hidden flex flex-col min-w-0"
                >
                  {/* Header matching ChemicalEditor header height & styling */}
                  <div className="glass-toolbar flex items-center justify-between h-12 px-4 border-b border-[#c8e2ea] text-xs font-sans">
                    <span className="font-bold text-[15px] text-[#0c2235] tracking-tight">Enter a list of SMILES</span>
                    <button
                      type="button"
                      onClick={handleClear}
                      className="glass-btn h-8 px-3.5 text-[12.5px] font-medium hover:text-rose-700 hover:border-rose-300/80 rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
                      title="Clear SMILES list"
                    >
                      <Trash2 className="w-3.5 h-3.5 text-[#3e5c70]" />
                      <span>Clear</span>
                    </button>
                  </div>

                  {/* Textarea inside inset frosted container matching IMAGE 1 */}
                  <div className="p-3.5 pb-2.5 flex-1 flex flex-col">
                    <textarea
                      value={smilesInput}
                      onChange={(e) => setSmilesInput(e.target.value)}
                      placeholder="CC(=O)Oc1ccccc1C(=O)O Aspirin&#10;CC(C)Cc1ccc(cc1)C(C)C(=O)O Ibuprofen&#10;Cn1c(=O)c2c(ncn2C)n(C)c1=O Caffeine"
                      rows={9}
                      className="w-full flex-1 min-h-[190px] p-4 font-mono text-[13px] border border-[#bedbe4] rounded-xl focus:border-[#0d7a7f] focus:ring-1 focus:ring-[#0d7a7f]/25 outline-none resize-none leading-relaxed text-[#0c2235] placeholder:text-[#7390a3] bg-white/95 shadow-[inset_0_1px_2px_rgba(14,68,86,0.04)]"
                    />
                    <div className="text-[11px] text-[#4e6d80] mt-2 flex items-center justify-between font-sans">
                      <span>One SMILES entry per line (optional compound name after space).</span>
                      <span className="font-medium text-[#1f3d52]">{smilesInput.split('\n').filter(l => l.trim()).length} line(s)</span>
                    </div>
                  </div>
                </motion.div>
              </div>
            </div>

            {/* Workspace Action Bar */}
            <motion.div
              initial={prefersReduced ? false : { opacity: 0, y: 8, scale: 0.992 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              transition={{ duration: 0.42, delay: 0.14, ease: GLASS_EASE }}
              className="flex flex-col gap-1.5"
            >
              <div className="flex items-center justify-between gap-2 pt-2 border-t border-[#bfe0e8] flex-wrap">
                <div>
                    {results && (
                      <button
                        type="button"
                        onClick={scrollToResults}
                        className="glass-btn h-8.5 px-3.5 rounded-lg text-[12.5px] font-medium hover:text-[#0d7a7f] inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <span>View Analysis Results ({results.length})</span>
                        <ArrowRight className="w-3.5 h-3.5 text-[#0d7a7f]" />
                      </button>
                    )}
                  </div>

                <div className="flex items-center gap-2.5">
                  {/* Fill with an example Dropdown */}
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
                      <div className="glass-panel-strong absolute right-0 bottom-full mb-1.5 w-64 rounded-xl py-1 z-30 divide-y divide-[#d7e8ed] text-xs max-h-80 overflow-y-auto">
                        {examples.map((ex, i) => (
                          <button
                            key={i}
                            type="button"
                            onClick={() => handleFillExample(ex)}
                            className="w-full text-left px-3 py-1.5 hover:bg-[#eaf6f8] transition-colors flex flex-col cursor-pointer"
                          >
                            <span className="font-semibold text-[#0c2235]">{ex.name}</span>
                            <span className="text-[10.5px] text-[#537083]">{ex.category}</span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Run! Primary Button */}
                  <button
                    type="button"
                    onClick={handleRunAnalysis}
                    disabled={isAnalyzing}
                    className="h-8.5 px-5 bg-[#0d7a7f] hover:bg-[#095e62] disabled:opacity-50 text-white text-[12.5px] font-semibold rounded-lg shadow-[0_4px_12px_rgba(13,122,127,0.24)] transition-all active:scale-[0.98] inline-flex items-center gap-2 cursor-pointer"
                  >
                    {isAnalyzing ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        <span>Analyzing...</span>
                      </>
                    ) : (
                      <>
                        <Play className="w-3.5 h-3.5 fill-current" />
                        <span>Run Analysis</span>
                      </>
                    )}
                  </button>
                </div>
              </div>

              {!results && (
                <footer className="pt-1 flex flex-col sm:flex-row items-center justify-between gap-2 text-[11px] text-[#537083]">
                  <div>
                    <strong className="text-[#163246]">MOLECULARIS</strong> &copy; 2026 · Scientific ADME &amp; Physicochemical Analysis Platform
                  </div>
                  <div>
                    RDKit WebAssembly &amp; Peer-Reviewed QSAR Models
                  </div>
                </footer>
              )}
            </motion.div>
          </div>
        </section>

        {/* SECTION 2: Complete Analysis Results Interface (Full Viewport Snap Stage) */}
        {results && (
          <section
            id="analysis-results"
            ref={resultsSectionRef}
            onScroll={handleResultsSectionScroll}
            aria-label="Analysis Results"
            className="h-full snap-start snap-always overflow-y-auto print-scroll-reset border-t border-[#bfe0e8]"
          >
            <div className="min-h-full max-w-[1440px] w-full mx-auto px-5 sm:px-7 py-3.5 flex flex-col justify-between gap-4">
              <div className="space-y-2.5">
                {/* Understated Structural Section Header */}
                <div className="no-print flex items-center gap-3">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-[#4e6b7f] whitespace-nowrap">
                    Analysis Results · {results.length} {results.length === 1 ? 'molecule' : 'molecules'}
                  </span>
                  <div className="h-px flex-1 bg-[#c9e1e8]" />
                </div>

                <ResultsReport
                  molecules={results}
                  selectedIndex={selectedIndex}
                  onSelectIndex={setSelectedIndex}
                  onClose={() => {
                    scrollToEditor();
                    setResults(null);
                    setActiveSection('workspace');
                  }}
                  onScrollToEditor={scrollToEditor}
                  scrollProgress={resultsScrollMotion}
                />
              </div>

              {/* Quiet Attribution Footer inside Section 2 */}
              <footer className="no-print pt-2 border-t border-[#cbe2e8] flex flex-col sm:flex-row items-center justify-between gap-2 text-[11px] text-[#537083]">
                <div>
                  <strong className="text-[#163246]">MOLECULARIS</strong> &copy; 2026 · Scientific ADME &amp; Physicochemical Analysis Platform
                </div>
                <div>
                  RDKit WebAssembly &amp; Peer-Reviewed QSAR Models
                </div>
              </footer>
            </div>
          </section>
        )}
      </div>

      {/* Modal: Automated Scientific Validation Suite */}
      {activeModal === 'validation' && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0c2235]/35 backdrop-blur-sm p-4" onClick={() => setActiveModal(null)}>
          <div className="glass-panel-strong max-w-4xl w-full p-5 rounded-2xl max-h-[86vh] overflow-y-auto font-sans text-[12.5px] leading-relaxed text-[#2c475a]" onClick={e => e.stopPropagation()}>
            <div className="flex justify-between items-start gap-3 pb-3 mb-4 border-b border-[#c8e2ea]">
              <div>
                <h2 className="text-[15.5px] font-bold text-[#0c2235] tracking-tight">Automated Scientific Validation &amp; Regression Report</h2>
                <p className="text-[12px] text-[#4e6d80] mt-0.5">
                  Live backend execution verifying RDKit descriptors, published QSAR equations, stereochemistry, salts, inorganic domain checks, and SMARTS alerts.
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={handleRunValidationAgain}
                  disabled={isValidating}
                  className="glass-btn-teal h-8 px-3.5 rounded-lg text-[12.5px] font-semibold cursor-pointer disabled:opacity-50"
                >
                  {isValidating ? 'Running...' : 'Re-run Suite'}
                </button>
                <button
                  type="button"
                  onClick={() => setActiveModal(null)}
                  className="glass-btn p-1.5 rounded-lg text-[#4e6d80] hover:text-[#0c2235] cursor-pointer"
                  aria-label="Close"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {isValidating && (
              <div className="py-12 flex flex-col items-center justify-center text-[#355064] gap-2 text-[12.5px]">
                <Loader2 className="w-5 h-5 animate-spin text-[#0f767a]" />
                <span>Executing {validationReport?.total_compounds || 22}-compound reference validation suite via RDKit WASM...</span>
              </div>
            )}

            {validationError && (
              <div className="p-3 bg-rose-50/90 border border-rose-200 rounded-xl text-rose-800 mb-3 text-[12px]">
                {validationError}
              </div>
            )}

            {validationReport && !isValidating && (
              <div className="space-y-4">
                {/* Summary KPI Strip */}
                <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                  <div className="p-3 bg-white/80 border border-[#cde3e9] rounded-xl">
                    <div className="text-[11px] text-[#537083] uppercase font-semibold tracking-wider">Pass Rate</div>
                    <div className={`text-[16px] font-bold tracking-tight mt-0.5 ${validationReport.failed_checks === 0 ? 'text-[#0f767a]' : 'text-amber-800'}`}>
                      {validationReport.passed_checks} / {validationReport.total_checks} ({validationReport.pass_rate_percent}%)
                    </div>
                  </div>
                  <div className="p-3 bg-white/80 border border-[#cde3e9] rounded-xl">
                    <div className="text-[11px] text-[#537083] uppercase font-semibold tracking-wider">Reference Compounds</div>
                    <div className="text-[16px] font-bold tracking-tight text-[#0c2235] mt-0.5">{validationReport.total_compounds}</div>
                  </div>
                  <div className="p-3 bg-white/80 border border-[#cde3e9] rounded-xl">
                    <div className="text-[11px] text-[#537083] uppercase font-semibold tracking-wider">RDKit Engine</div>
                    <div className="text-[16px] font-bold tracking-tight text-[#0c2235] mt-0.5">v{validationReport.rdkit_version} WASM</div>
                  </div>
                  <div className="p-3 bg-white/80 border border-[#cde3e9] rounded-xl">
                    <div className="text-[11px] text-[#537083] uppercase font-semibold tracking-wider">Discrepancies</div>
                    <div className="text-[16px] font-bold tracking-tight text-[#0c2235] mt-0.5">{validationReport.failed_checks}</div>
                  </div>
                </div>

                {/* Coverage & Known Model Limitations */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <div className="border border-[#cde3e9] p-3.5 rounded-xl bg-white/75">
                    <h3 className="font-semibold text-[13px] tracking-tight text-[#0c2235] mb-1.5">Validated Scope &amp; Coverage</h3>
                    <ul className="list-disc pl-4 space-y-1 text-[12px] text-[#2c475a]">
                      {validationReport.coverage.map((c, idx) => <li key={idx}>{c}</li>)}
                    </ul>
                  </div>
                  <div className="border border-amber-200/90 p-3.5 rounded-xl bg-amber-50/45">
                    <h3 className="font-semibold text-[13px] tracking-tight text-amber-900 mb-1.5">Disclosed Model Limitations</h3>
                    <ul className="list-disc pl-4 space-y-1 text-[12px] text-amber-900">
                      {validationReport.model_limitations.map((l, idx) => <li key={idx}>{l}</li>)}
                    </ul>
                  </div>
                </div>

                {/* Per-Compound Test Results */}
                <div className="space-y-2">
                  <h3 className="font-semibold text-[13px] tracking-tight text-[#0c2235]">Benchmark Compound Verification Details</h3>
                  <div className="border border-[#cde3e9] rounded-xl overflow-hidden divide-y divide-[#d7e8ed]">
                    {validationReport.results.map((tc) => (
                      <div key={tc.id} className="p-3.5 bg-white/75">
                        <div className="flex flex-wrap items-center justify-between gap-2 mb-1 text-[12.5px]">
                          <div>
                            <span className="font-semibold text-[#5d788c] mr-2">{tc.id}</span>
                            <span className="font-semibold text-[#0c2235]">{tc.compound_name}</span>
                            <span className="text-[#5d788c] ml-2">({tc.category})</span>
                          </div>
                          <span className={`font-semibold text-[12px] ${tc.passed ? 'text-[#0f767a]' : 'text-rose-700'}`}>
                            {tc.passed ? 'PASS' : 'FAIL'} ({tc.checks.filter(c => c.passed).length}/{tc.checks.length})
                          </span>
                        </div>
                        <div className="font-mono text-[11.5px] text-[#4e6b7f] mb-2 break-all">{tc.smiles}</div>
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-1.5 text-[11.5px]">
                          {tc.checks.map((chk, idx) => (
                            <div key={idx} className="flex justify-between gap-2 px-2.5 py-1 bg-[#f2f9fb] border border-[#d4e7ec] rounded-md">
                              <span className="text-[#355064]">{chk.name}</span>
                              <span className={chk.passed ? 'text-[#0f767a] font-medium' : 'text-rose-700 font-semibold'}>
                                {chk.actual}
                              </span>
                            </div>
                          ))}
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

      {/* Modal: Documentation & FAQ */}
      {activeModal === 'docs' && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0c2235]/35 backdrop-blur-sm p-4" onClick={() => setActiveModal(null)}>
          <div className="glass-panel-strong max-w-2xl w-full p-5 rounded-2xl max-h-[86vh] overflow-y-auto font-sans text-[12.5px] leading-relaxed text-[#2c475a]" onClick={e => e.stopPropagation()}>
            <div className="flex justify-between items-start gap-3 pb-3 mb-4 border-b border-[#c8e2ea]">
              <div>
                <h2 className="text-[15.5px] font-bold text-[#0c2235] tracking-tight">Documentation &amp; FAQ</h2>
                <p className="text-[12px] text-[#4e6d80] mt-0.5">Input formatting, salt stripping, and model availability notes.</p>
              </div>
              <button
                type="button"
                onClick={() => setActiveModal(null)}
                className="glass-btn p-1.5 rounded-lg text-[#4e6d80] hover:text-[#0c2235] cursor-pointer"
                aria-label="Close"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="divide-y divide-[#d7e8ed]">
              <div className="pb-3">
                <h3 className="font-semibold tracking-tight text-[#0c2235] text-[13px] mb-1">What is MOLECULARIS?</h3>
                <p>
                  MOLECULARIS is a computational chemistry and pharmacokinetics evaluation platform built on official RDKit WebAssembly descriptors and transparent, peer-reviewed empirical QSAR equations. It computes physicochemical properties, consensus lipophilicity, aqueous solubility, BOILED-Egg permeation profiles, drug-likeness rules, applicability domain checks, and medicinal chemistry alerts.
                </p>
              </div>
              <div className="py-3">
                <h3 className="font-semibold tracking-tight text-[#0c2235] text-[13px] mb-1">How are salts and stereochemistry handled?</h3>
                <p>
                  Multi-component SMILES (such as sodium or hydrochloride salts) are automatically separated into disconnected fragments; the largest organic parent fragment is evaluated while stripping counterions and recording a salt-stripping notice. Canonical isomeric SMILES preservation and chiral center counts are reported explicitly.
                </p>
              </div>
              <div className="pt-3">
                <h3 className="font-semibold tracking-tight text-[#0c2235] text-[13px] mb-1">Why are certain SwissADME models marked N/A?</h3>
                <p>
                  Models requiring proprietary training libraries or 3D quantum/continuum solvation coordinates (iLOGP, XLOGP3, SILICOS-IT) cannot be executed faithfully in 2D RDKit WASM. Rather than substituting linear approximations, MOLECULARIS reports them transparently as unavailable and computes the Consensus LogP from the three verified descriptors (WLOGP, MLOGP, Mannhold LogP).
                </p>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Models & Calculations */}
      {activeModal === 'models' && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0c2235]/35 backdrop-blur-sm p-4" onClick={() => setActiveModal(null)}>
          <div className="glass-panel-strong max-w-2xl w-full p-5 rounded-2xl max-h-[86vh] overflow-y-auto font-sans text-[12.5px] leading-relaxed text-[#2c475a]" onClick={e => e.stopPropagation()}>
            <div className="flex justify-between items-start gap-3 pb-3 mb-4 border-b border-[#c8e2ea]">
              <div>
                <h2 className="text-[15.5px] font-bold text-[#0c2235] tracking-tight">Prediction Models &amp; Methodologies</h2>
                <p className="text-[12px] text-[#4e6d80] mt-0.5">Mathematical and cheminformatics basis of all reported descriptors.</p>
              </div>
              <button
                type="button"
                onClick={() => setActiveModal(null)}
                className="glass-btn p-1.5 rounded-lg text-[#4e6d80] hover:text-[#0c2235] cursor-pointer"
                aria-label="Close"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="divide-y divide-[#d7e8ed]">
              <div className="pb-3">
                <h3 className="font-semibold tracking-tight text-[#0c2235] text-[13px] mb-1">1. Lipophilicity (Log Po/w)</h3>
                <p>
                  Three open, deterministic models are computed: WLOGP (Wildman-Crippen 68-atom-type method via RDKit), MLOGP (Moriguchi 13-parameter topological equation), and Mannhold LogP (atom-ratio model). Consensus Log Po/w is reported as Mean ± Standard Deviation. Proprietary/3D models (iLOGP, XLOGP3, SILICOS-IT) are explicitly marked N/A.
                </p>
              </div>
              <div className="py-3">
                <h3 className="font-semibold tracking-tight text-[#0c2235] text-[13px] mb-1">2. Water Solubility (Log S)</h3>
                <p>
                  Exact Delaney ESOL (2004, Eq. 5) and Ali MP-free TPSA General Solubility Equation (2012) are computed directly from RDKit descriptors. Results are reported in Log S (mol/L) and mass concentration (mg/mL).
                </p>
              </div>
              <div className="py-3">
                <h3 className="font-semibold tracking-tight text-[#0c2235] text-[13px] mb-1">3. BOILED-Egg &amp; Pharmacokinetics</h3>
                <p>
                  Passive gastrointestinal absorption (HIA white ellipse) and brain access (BBB yolk ellipse) share identical WLOGP/TPSA ellipse math between backend classification and SVG plotting. P-gp efflux uses Didziapetris Rule of 4, Skin permeation uses Potts &amp; Guy (converted to cm/s), and CYP450 isoforms provide rule-based pharmacophore risk profiling.
                </p>
              </div>
              <div className="pt-3">
                <h3 className="font-semibold tracking-tight text-[#0c2235] text-[13px] mb-1">4. Drug-likeness &amp; Applicability Domain</h3>
                <p>
                  Lipinski (allowing at most 1 violation), Ghose (including 20–70 total atom count bounds), Veber, Egan, Muegge (including Carbons &gt; 4 and Heteroatoms &gt; 1), and Martin Abbott Bioavailability Score (including anionic TPSA tiers 0.85 / 0.56 / 0.11). Compounds containing metals, radicals, permanent charges, or extreme MW trigger explicit applicability domain notices.
                </p>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Citing */}
      {activeModal === 'citing' && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#0c2235]/35 backdrop-blur-sm p-4" onClick={() => setActiveModal(null)}>
          <div className="glass-panel-strong max-w-2xl w-full p-5 rounded-2xl max-h-[86vh] overflow-y-auto font-sans text-[12.5px] leading-relaxed text-[#2c475a]" onClick={e => e.stopPropagation()}>
            <div className="flex justify-between items-start gap-3 pb-3 mb-4 border-b border-[#c8e2ea]">
              <div>
                <h2 className="text-[15.5px] font-bold text-[#0c2235] tracking-tight">Literature References &amp; Citing</h2>
                <p className="text-[12px] text-[#4e6d80] mt-0.5">Primary peer-reviewed publications implemented by MOLECULARIS.</p>
              </div>
              <button
                type="button"
                onClick={() => setActiveModal(null)}
                className="glass-btn p-1.5 rounded-lg text-[#4e6d80] hover:text-[#0c2235] cursor-pointer"
                aria-label="Close"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="divide-y divide-[#d7e8ed]">
              <div className="pb-2.5">
                <span className="font-semibold text-[#0c2235] text-[11px] uppercase tracking-wider block mb-0.5">Lipophilicity (WLOGP, MLOGP, Mannhold)</span>
                <p className="leading-normal">
                  Wildman, S. A., &amp; Crippen, G. M. (1999). <span className="italic text-[#0c2235]">J. Chem. Inf. Comput. Sci.</span>, 39(5), 868–873; Moriguchi, I. et al. (1992). <span className="italic text-[#0c2235]">Chem. Pharm. Bull.</span>, 40(1), 127–130; Mannhold, R. et al. (2009). <span className="italic text-[#0c2235]">J. Pharm. Sci.</span>, 98(3), 861–893.
                </p>
              </div>
              <div className="py-2.5">
                <span className="font-semibold text-[#0c2235] text-[11px] uppercase tracking-wider block mb-0.5">BOILED-Egg &amp; P-gp Rule of 4</span>
                <p className="leading-normal">
                  Daina, A., &amp; Zoete, V. (2016). <span className="italic text-[#0c2235]">ChemMedChem</span>, 11(11), 1117–1121; Didziapetris, R. et al. (2003). <span className="italic text-[#0c2235]">J. Drug Target.</span>, 11(6), 391–406.
                </p>
              </div>
              <div className="py-2.5">
                <span className="font-semibold text-[#0c2235] text-[11px] uppercase tracking-wider block mb-0.5">Aqueous Solubility (ESOL &amp; Ali)</span>
                <p className="leading-normal">
                  Delaney, J. S. (2004). <span className="italic text-[#0c2235]">J. Chem. Inf. Comput. Sci.</span>, 44(3), 1000–1005; Ali, J. et al. (2012). <span className="italic text-[#0c2235]">J. Chem. Inf. Model.</span>, 52(2), 420–428.
                </p>
              </div>
              <div className="py-2.5">
                <span className="font-semibold text-[#0c2235] text-[11px] uppercase tracking-wider block mb-0.5">Drug-likeness &amp; Bioavailability</span>
                <p className="leading-normal">
                  Lipinski et al. (1997); Ghose et al. (1999); Egan et al. (2000); Muegge et al. (2001); Veber et al. (2002); Martin, Y. C. (2005). <span className="italic text-[#0c2235]">J. Med. Chem.</span>, 48(9), 3164–3170.
                </p>
              </div>
              <div className="py-2.5">
                <span className="font-semibold text-[#0c2235] text-[11px] uppercase tracking-wider block mb-0.5">Medicinal Chemistry &amp; Complexity</span>
                <p className="leading-normal">
                  Baell, J. B., &amp; Holloway, G. A. (2010). <span className="italic text-[#0c2235]">J. Med. Chem.</span>, 53(7), 2719–2740; Brenk et al. (2008). <span className="italic text-[#0c2235]">ChemMedChem</span>, 3, 435–444; Ertl, P., &amp; Schuffenhauer, A. (2009). <span className="italic text-[#0c2235]">J. Cheminform.</span>, 1(1), 8.
                </p>
              </div>
              <div className="pt-2.5">
                <span className="font-semibold text-[#0c2235] text-[11px] uppercase tracking-wider block mb-0.5">Skin Permeation</span>
                <p className="leading-normal">
                  Potts, R. O., &amp; Guy, R. H. (1992). <span className="italic text-[#0c2235]">Pharmaceutical Research</span>, 9(5), 663–669.
                </p>
              </div>
            </div>
          </div>
        </div>
      )}
    </motion.div>
  );
}
