import React from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { ArrowLeft, ArrowRight, FlaskConical, Cpu } from 'lucide-react';
import { MolecularExploration3D } from './MolecularExploration3D';

interface ExplorationHubProps {
  onSelectAdme: () => void;
  onSelectQsar: () => void;
  onBackHome: () => void;
}

const GLASS_EASE: [number, number, number, number] = [0.16, 1, 0.3, 1];

export const ExplorationHub: React.FC<ExplorationHubProps> = ({
  onSelectAdme,
  onSelectQsar,
  onBackHome,
}) => {
  const prefersReduced = useReducedMotion();

  return (
    <div className="relative min-h-dvh w-full flex flex-col justify-between overflow-x-hidden text-[#0f2438] font-sans">
      {/* Live 3D Floating Molecular Structures Background (Three.js) */}
      <MolecularExploration3D />

      {/* Top Navigation Bar (Opaque-safe rgba glass styling with zero backdrop-filter over WebGL canvas) */}
      <header
        className="relative z-20 shrink-0 border-b border-[#bedce5]"
        style={{
          background: 'linear-gradient(180deg, rgba(255, 255, 255, 0.88) 0%, rgba(242, 250, 252, 0.82) 100%)',
          boxShadow: '0 2px 14px -4px rgba(14, 68, 86, 0.08)',
        }}
      >
        <div className="max-w-[1440px] mx-auto px-5 sm:px-7 h-14 flex items-center justify-between gap-4">
          <div className="flex items-baseline gap-3.5 min-w-0">
            <button
              type="button"
              onClick={onBackHome}
              className="text-[18px] font-bold tracking-tight text-[#0c2235] hover:text-[#0d7a7f] transition-colors font-sans cursor-pointer whitespace-nowrap"
              title="Return to MOLECULARIS Introduction"
            >
              MOLECULARIS
            </button>
            <span className="hidden md:inline text-[13px] text-[#4f6d80] font-normal truncate">
              Molecular Exploration Hub
            </span>
          </div>

          <button
            type="button"
            onClick={onBackHome}
            className="h-8.5 px-3.5 text-[12.5px] font-medium rounded-lg inline-flex items-center gap-1.5 cursor-pointer border border-[#9eccda] text-[#122d42] hover:text-[#0d7a7f] hover:border-[#0d7a7f]/65 transition-all"
            style={{
              background: 'linear-gradient(180deg, rgba(255, 255, 255, 0.96) 0%, rgba(242, 250, 252, 0.9) 100%)',
              boxShadow: 'inset 0 1px 0 rgba(255, 255, 255, 0.98), 0 2px 6px rgba(14, 68, 86, 0.07)',
            }}
          >
            <ArrowLeft className="w-3.5 h-3.5 text-[#0d7a7f]" />
            <span>Home</span>
          </button>
        </div>
      </header>

      {/* Center Stage: Two Premium Glass Interactive Cards */}
      <main className="relative z-10 flex-1 flex flex-col items-center justify-center px-5 sm:px-8 py-8 sm:py-12">
        <motion.div
          initial={prefersReduced ? false : { opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.48, ease: GLASS_EASE }}
          className="text-center max-w-2xl mx-auto mb-8 sm:mb-10"
        >
          <h1
            className="font-sans font-bold tracking-tight text-[#0c2235] mb-2.5"
            style={{ fontSize: 'clamp(1.85rem, 3.6vw, 2.75rem)' }}
          >
            Molecular Exploration
          </h1>
          <p className="text-[14px] sm:text-[15.5px] text-[#2e4b5f] leading-relaxed">
            Select a computational workbench to evaluate pharmacokinetic drug-likeness or execute Quantitative Structure–Activity Relationship predictions across curated bioactivity models.
          </p>
        </motion.div>

        <div className="w-full max-w-[1040px] mx-auto grid grid-cols-1 md:grid-cols-2 gap-6 lg:gap-8">
          {/* Card 1: ADME Analysis */}
          <motion.button
            type="button"
            onClick={onSelectAdme}
            initial={prefersReduced ? false : { opacity: 0, y: 18, scale: 0.985 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            transition={{ duration: 0.5, delay: 0.06, ease: GLASS_EASE }}
            whileHover={prefersReduced ? undefined : { y: -4, scale: 1.008 }}
            whileTap={prefersReduced ? undefined : { scale: 0.992 }}
            className="group text-left rounded-[22px] p-6 sm:p-7 border border-[#96cbd9]/80 transition-all cursor-pointer flex flex-col justify-between min-h-[290px] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#0d7a7f]"
            style={{
              background:
                'linear-gradient(155deg, rgba(255, 255, 255, 0.89) 0%, rgba(242, 250, 252, 0.84) 60%, rgba(232, 248, 250, 0.86) 100%)',
              boxShadow:
                'inset 0 1px 0 rgba(255, 255, 255, 0.98), 0 18px 42px -12px rgba(14, 68, 86, 0.18), 0 4px 12px -2px rgba(14, 68, 86, 0.07)',
            }}
          >
            <div>
              <div className="flex items-center justify-between gap-3 mb-5">
                <div
                  className="w-11 h-11 rounded-xl flex items-center justify-center border border-[#a9d5e2] text-[#0d7a7f]"
                  style={{
                    background: 'linear-gradient(180deg, #ffffff 0%, #eaf7f9 100%)',
                    boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.95), 0 4px 10px -2px rgba(13,122,127,0.14)',
                  }}
                >
                  <FlaskConical className="w-5 h-5" />
                </div>
                <span className="text-[11px] font-semibold uppercase tracking-wider text-[#0d7a7f]">
                  Pharmacokinetics &amp; Properties
                </span>
              </div>

              <h2 className="text-[21px] sm:text-[23px] font-bold tracking-tight text-[#0c2235] group-hover:text-[#0d7a7f] transition-colors mb-2.5">
                ADME Analysis
              </h2>

              <p className="text-[13.5px] text-[#2e4b5f] leading-relaxed mb-5">
                Compute RDKit physicochemical descriptors, consensus Log Po/w, ESOL &amp; Ali aqueous solubility, BOILED-Egg permeation profiles, CYP450 risk flags, drug-likeness rules, and medicinal chemistry alerts.
              </p>

              <div className="grid grid-cols-2 gap-2 text-[11.5px] text-[#3a596e] pt-3 border-t border-[#cbe2e9]">
                <div>Bioavailability Radar</div>
                <div>BOILED-Egg Permeation</div>
                <div>Lipinski, Veber &amp; Egan</div>
                <div>PAINS &amp; Brenk Alerts</div>
              </div>
            </div>

            <div className="mt-6 pt-3.5 border-t border-[#cbe2e9] flex items-center justify-between">
              <span className="text-[13px] font-semibold text-[#0d7a7f]">
                Open ADME Workbench
              </span>
              <span className="w-8 h-8 rounded-full bg-white border border-[#b6dae4] flex items-center justify-center text-[#0d7a7f] group-hover:bg-[#0d7a7f] group-hover:text-white group-hover:border-[#0d7a7f] transition-colors">
                <ArrowRight className="w-4 h-4" />
              </span>
            </div>
          </motion.button>

          {/* Card 2: QSAR Modelling */}
          <motion.button
            type="button"
            onClick={onSelectQsar}
            initial={prefersReduced ? false : { opacity: 0, y: 18, scale: 0.985 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            transition={{ duration: 0.5, delay: 0.14, ease: GLASS_EASE }}
            whileHover={prefersReduced ? undefined : { y: -4, scale: 1.008 }}
            whileTap={prefersReduced ? undefined : { scale: 0.992 }}
            className="group text-left rounded-[22px] p-6 sm:p-7 border border-[#96cbd9]/80 transition-all cursor-pointer flex flex-col justify-between min-h-[290px] focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#0d7a7f]"
            style={{
              background:
                'linear-gradient(155deg, rgba(255, 255, 255, 0.89) 0%, rgba(242, 250, 252, 0.84) 60%, rgba(232, 248, 250, 0.86) 100%)',
              boxShadow:
                'inset 0 1px 0 rgba(255, 255, 255, 0.98), 0 18px 42px -12px rgba(14, 68, 86, 0.18), 0 4px 12px -2px rgba(14, 68, 86, 0.07)',
            }}
          >
            <div>
              <div className="flex items-center justify-between gap-3 mb-5">
                <div
                  className="w-11 h-11 rounded-xl flex items-center justify-center border border-[#a9d5e2] text-[#0d7a7f]"
                  style={{
                    background: 'linear-gradient(180deg, #ffffff 0%, #eaf7f9 100%)',
                    boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.95), 0 4px 10px -2px rgba(13,122,127,0.14)',
                  }}
                >
                  <Cpu className="w-5 h-5" />
                </div>
                <span className="text-[11px] font-semibold uppercase tracking-wider text-[#0d7a7f]">
                  Target Bioactivity ML
                </span>
              </div>

              <h2 className="text-[21px] sm:text-[23px] font-bold tracking-tight text-[#0c2235] group-hover:text-[#0d7a7f] transition-colors mb-2.5">
                QSAR Modelling
              </h2>

              <p className="text-[13.5px] text-[#2e4b5f] leading-relaxed mb-5">
                Predict quantitative target potency (pIC50, pKi, pEC50, pKd, MIC) and active/inactive probability across curated ChEMBL &amp; MoleculeNet models with Bemis–Murcko scaffold validation and applicability domain diagnostics.
              </p>

              <div className="grid grid-cols-2 gap-2 text-[11.5px] text-[#3a596e] pt-3 border-t border-[#cbe2e9]">
                <div>ECFP4 + MACCS + RDKit</div>
                <div>Leverage &amp; Tanimoto AD</div>
                <div>CSV Batch Screening</div>
                <div>5-Fold Scaffold CV</div>
              </div>
            </div>

            <div className="mt-6 pt-3.5 border-t border-[#cbe2e9] flex items-center justify-between">
              <span className="text-[13px] font-semibold text-[#0d7a7f]">
                Open QSAR Engine
              </span>
              <span className="w-8 h-8 rounded-full bg-white border border-[#b6dae4] flex items-center justify-center text-[#0d7a7f] group-hover:bg-[#0d7a7f] group-hover:text-white group-hover:border-[#0d7a7f] transition-colors">
                <ArrowRight className="w-4 h-4" />
              </span>
            </div>
          </motion.button>
        </div>
      </main>

      {/* Quiet Footer */}
      <footer className="relative z-10 shrink-0 max-w-[1440px] w-full mx-auto px-5 sm:px-7 py-3 flex flex-col sm:flex-row items-center justify-between gap-2 text-[11px] text-[#456377]">
        <div>
          <strong className="text-[#163246]">MOLECULARIS</strong> &copy; 2026 · Computational Chemistry &amp; Bioactivity Prediction
        </div>
        <div>
          RDKit WebAssembly · ChEMBL &amp; MoleculeNet QSAR Benchmarks
        </div>
      </footer>
    </div>
  );
};
