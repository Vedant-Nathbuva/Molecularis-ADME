import React, { useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { BoiledEggData, MoleculeAnalysis } from '../types';
import { BOILED_EGG_WHITE_HIA, BOILED_EGG_YOLK_BBB } from '../../shared/boiledEggGeometry';

interface BoiledEggPlotProps {
  eggData: BoiledEggData;
  compoundName: string;
  allMolecules?: MoleculeAnalysis[];
  selectedIndex?: number;
  onSelectIndex?: (index: number) => void;
}

export const BoiledEggPlot: React.FC<BoiledEggPlotProps> = ({
  eggData,
  compoundName,
  allMolecules,
  selectedIndex = 0,
  onSelectIndex,
}) => {
  const prefersReduced = useReducedMotion();
  const [hoveredMolecule, setHoveredMolecule] = useState<{
    name: string;
    tpsa: number;
    wlogp: number;
    gi_absorption: string;
    bbb_permeant: string;
    pgp_substrate: string;
  } | null>(null);

  const width = 290;
  const height = 230;
  const padding = { top: 20, right: 25, bottom: 35, left: 45 };

  const plotW = width - padding.left - padding.right;
  const plotH = height - padding.top - padding.bottom;

  // TPSA: 0 to 160; WLOGP: -3 to 7
  const minTPSA = 0;
  const maxTPSA = 160;
  const minWLOGP = -3.0;
  const maxWLOGP = 7.0;

  const toSvgX = (tpsa: number) => {
    return padding.left + ((tpsa - minTPSA) / (maxTPSA - minTPSA)) * plotW;
  };

  const toSvgY = (wlogp: number) => {
    return padding.top + ((maxWLOGP - wlogp) / (maxWLOGP - minWLOGP)) * plotH;
  };

  // Exact shared HIA (White) ellipse matching server/rdkit_engine.ts
  const whiteCenterX = toSvgX(BOILED_EGG_WHITE_HIA.centerTpsa);
  const whiteCenterY = toSvgY(BOILED_EGG_WHITE_HIA.centerWlogp);
  const whiteRadiusX = (BOILED_EGG_WHITE_HIA.radiusTpsa / (maxTPSA - minTPSA)) * plotW;
  const whiteRadiusY = (BOILED_EGG_WHITE_HIA.radiusWlogp / (maxWLOGP - minWLOGP)) * plotH;

  // Exact shared BBB (Yolk) ellipse matching server/rdkit_engine.ts
  const yolkCenterX = toSvgX(BOILED_EGG_YOLK_BBB.centerTpsa);
  const yolkCenterY = toSvgY(BOILED_EGG_YOLK_BBB.centerWlogp);
  const yolkRadiusX = (BOILED_EGG_YOLK_BBB.radiusTpsa / (maxTPSA - minTPSA)) * plotW;
  const yolkRadiusY = (BOILED_EGG_YOLK_BBB.radiusWlogp / (maxWLOGP - minWLOGP)) * plotH;

  const tpsaTicks = [0, 40, 80, 120, 160];
  const wlogpTicks = [-2, 0, 2, 4, 6];

  const markersToRender = allMolecules && allMolecules.length > 1
    ? allMolecules.map((m, idx) => ({
        index: idx,
        name: m.compound_name,
        tpsa: m.boiled_egg.tpsa,
        wlogp: m.boiled_egg.wlogp,
        gi_absorption: m.pharmacokinetics.gi_absorption,
        bbb_permeant: m.pharmacokinetics.bbb_permeant,
        pgp_substrate: m.boiled_egg.pgp_substrate,
        color: m.boiled_egg.marker_color,
        isSelected: idx === selectedIndex
      }))
    : [{
        index: 0,
        name: compoundName,
        tpsa: eggData.tpsa,
        wlogp: eggData.wlogp,
        gi_absorption: allMolecules?.[0]?.pharmacokinetics.gi_absorption ?? (eggData.is_hia ? 'High' : 'Low'),
        bbb_permeant: allMolecules?.[0]?.pharmacokinetics.bbb_permeant ?? (eggData.is_bbb ? 'Yes' : 'No'),
        pgp_substrate: eggData.pgp_substrate,
        color: eggData.marker_color,
        isSelected: true
      }];

  return (
    <div className="flex flex-col items-center">
      <div className="relative w-[290px] h-[230px] border border-[#cde3e9] bg-white/85 rounded-lg shadow-2xs overflow-hidden">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="w-full h-full select-none"
          aria-label="BOILED-Egg Model Plot"
        >
          {/* Background grid */}
          {tpsaTicks.map((val) => (
            <line
              key={`x-grid-${val}`}
              x1={toSvgX(val)}
              y1={padding.top}
              x2={toSvgX(val)}
              y2={height - padding.bottom}
              stroke="#E5E7EB"
              strokeWidth="0.7"
              strokeDasharray="2,2"
            />
          ))}

          {wlogpTicks.map((val) => (
            <line
              key={`y-grid-${val}`}
              x1={padding.left}
              y1={toSvgY(val)}
              x2={width - padding.right}
              y2={toSvgY(val)}
              stroke="#E5E7EB"
              strokeWidth="0.7"
              strokeDasharray="2,2"
            />
          ))}

          {/* HIA & BBB Regions (Subtle Glass Surface Emergence) */}
          <motion.g
            initial={prefersReduced ? false : { opacity: 0, scale: 0.97 }}
            whileInView={{ opacity: 1, scale: 1 }}
            viewport={{ once: true, amount: 0.1 }}
            transition={{ duration: 0.4, ease: [0.16, 1, 0.3, 1] }}
            style={{ transformOrigin: `${padding.left + plotW / 2}px ${padding.top + plotH / 2}px` }}
          >
            {/* HIA Ellipse (The Egg White) */}
            <ellipse
              cx={whiteCenterX}
              cy={whiteCenterY}
              rx={whiteRadiusX}
              ry={whiteRadiusY}
              fill="#FFFFFF"
              stroke="#CBD5E1"
              strokeWidth="1.2"
            />

            {/* BBB Ellipse (The Egg Yolk) */}
            <ellipse
              cx={yolkCenterX}
              cy={yolkCenterY}
              rx={yolkRadiusX}
              ry={yolkRadiusY}
              fill="#FEF08A"
              stroke="#FACC15"
              fillOpacity="0.85"
              strokeWidth="1.2"
            />
          </motion.g>

          {/* Axes */}
          <line
            x1={padding.left}
            y1={height - padding.bottom}
            x2={width - padding.right}
            y2={height - padding.bottom}
            stroke="#475569"
            strokeWidth="1"
          />
          <line
            x1={padding.left}
            y1={padding.top}
            x2={padding.left}
            y2={height - padding.bottom}
            stroke="#475569"
            strokeWidth="1"
          />

          {/* Tick numbers */}
          {tpsaTicks.map((val) => (
            <text
              key={`x-lbl-${val}`}
              x={toSvgX(val)}
              y={height - padding.bottom + 14}
              fontSize="9.5"
              textAnchor="middle"
              fill="#537083"
              fontFamily="var(--font-sans)"
            >
              {val}
            </text>
          ))}

          {wlogpTicks.map((val) => (
            <text
              key={`y-lbl-${val}`}
              x={padding.left - 6}
              y={toSvgY(val) + 3}
              fontSize="9.5"
              textAnchor="end"
              fill="#537083"
              fontFamily="var(--font-sans)"
            >
              {val}
            </text>
          ))}

          {/* Axis Titles */}
          <text
            x={padding.left + plotW / 2}
            y={height - 6}
            fontSize="10.5"
            fontWeight="600"
            textAnchor="middle"
            fill="#2e4b5f"
            fontFamily="var(--font-sans)"
          >
            TPSA (Å²)
          </text>

          <text
            x={-height / 2 + 5}
            y={12}
            transform="rotate(-90)"
            fontSize="10.5"
            fontWeight="600"
            textAnchor="middle"
            fill="#2e4b5f"
            fontFamily="var(--font-sans)"
          >
            WLOGP
          </text>

          {/* Compound Markers */}
          <motion.g
            initial={prefersReduced ? false : { opacity: 0, scale: 0.95 }}
            whileInView={{ opacity: 1, scale: 1 }}
            viewport={{ once: true, amount: 0.1 }}
            transition={{ duration: 0.44, delay: 0.08, ease: [0.16, 1, 0.3, 1] }}
            style={{ transformOrigin: `${padding.left + plotW / 2}px ${padding.top + plotH / 2}px` }}
          >
            {markersToRender.map((m) => {
              const mx = Math.max(padding.left, Math.min(width - padding.right, toSvgX(m.tpsa)));
              const my = Math.max(padding.top, Math.min(height - padding.bottom, toSvgY(m.wlogp)));

              return (
                <g
                  key={m.index}
                  className="cursor-pointer"
                  onClick={() => onSelectIndex && onSelectIndex(m.index)}
                  onMouseEnter={() => setHoveredMolecule(m)}
                  onMouseLeave={() => setHoveredMolecule(null)}
                >
                  {m.isSelected && (
                    <circle
                      cx={mx}
                      cy={my}
                      r={8}
                      fill={m.color}
                      fillOpacity="0.3"
                      stroke="#0d7a7f"
                      strokeWidth="1.3"
                    />
                  )}

                  <circle
                    cx={mx}
                    cy={my}
                    r={m.isSelected ? 5.0 : 3.8}
                    fill={m.color}
                    stroke="#FFFFFF"
                    strokeWidth="1.2"
                  />

                  {(m.isSelected || markersToRender.length <= 3) && (
                    <text
                      x={mx + 6}
                      y={my - 4}
                      fontSize="9"
                      fontWeight={m.isSelected ? '700' : '500'}
                      fill={m.isSelected ? '#0d7a7f' : '#2e4b5f'}
                      className="pointer-events-none"
                      fontFamily="var(--font-sans)"
                    >
                      {m.name.length > 10 ? m.name.slice(0, 8) + '..' : m.name}
                    </text>
                  )}
                </g>
              );
            })}
          </motion.g>
        </svg>

        {/* Hover details badge */}
        {hoveredMolecule && (
          <div className="absolute top-2 right-2 bg-[#0c2235]/95 border border-[#2a546a] text-white font-sans px-2.5 py-1.5 rounded-lg text-[11px] leading-snug shadow-md pointer-events-none z-30">
            <div className="font-semibold text-teal-200 border-b border-[#25495c] pb-0.5 mb-1">
              {hoveredMolecule.name}
            </div>
            <div>TPSA: <span className="font-sans text-cyan-200">{hoveredMolecule.tpsa} Å²</span></div>
            <div>WLOGP: <span className="font-sans text-cyan-200">{hoveredMolecule.wlogp}</span></div>
            <div className="mt-0.5 pt-0.5 border-t border-[#1c3d51] text-[10.5px]">
              GI absorption: <span className={hoveredMolecule.gi_absorption === 'High' ? "text-emerald-300 font-semibold" : hoveredMolecule.gi_absorption === 'Low' ? "text-rose-300" : "text-amber-300"}>{hoveredMolecule.gi_absorption}</span>
            </div>
            <div className="text-[10.5px]">
              BBB permeant: <span className={hoveredMolecule.bbb_permeant === 'Yes' ? "text-emerald-300 font-semibold" : "text-slate-300"}>{hoveredMolecule.bbb_permeant}</span>
            </div>
            <div className="text-[10.5px]">
              P-gp substrate: <span className={hoveredMolecule.pgp_substrate === "Yes" ? "text-cyan-300 font-semibold" : hoveredMolecule.pgp_substrate === "Indeterminate" ? "text-amber-300" : "text-slate-300"}>{hoveredMolecule.pgp_substrate}</span>
            </div>
          </div>
        )}
      </div>

      {/* Scientific Legend */}
      <div className="flex flex-wrap items-center justify-center gap-x-2.5 gap-y-1 text-[11px] text-[#537083] font-sans mt-1.5 px-2">
        <span className="inline-flex items-center gap-1">
          <span className="w-2.5 h-2.5 bg-yellow-200 border border-yellow-400 rounded-sm" />
          Yolk: BBB permeant
        </span>
        <span className="inline-flex items-center gap-1">
          <span className="w-2.5 h-2.5 bg-white border border-slate-300 rounded-sm" />
          White: HIA absorpt.
        </span>
        <span className="inline-flex items-center gap-1">
          <span className="w-2.5 h-2.5 rounded-full bg-red-600" />
          Red: PGP-
        </span>
        <span className="inline-flex items-center gap-1">
          <span className="w-2.5 h-2.5 rounded-full bg-blue-600" />
          Blue: PGP+
        </span>
        <span className="inline-flex items-center gap-1">
          <span className="w-2.5 h-2.5 rounded-full bg-amber-600" />
          Amber: Borderline
        </span>
      </div>
    </div>
  );
};
