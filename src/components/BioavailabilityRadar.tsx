import React, { useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { RadarAxis } from '../types';
import {
  BIOAVAILABILITY_RADAR_GEOMETRY,
  computeBioavailabilityRadarRadius,
  formatRadarAxisValue,
  getBioavailabilityRadarAxisStatus,
  isBioavailabilityRadarAxisOptimal,
} from '../../shared/bioavailabilityRadar';

interface BioavailabilityRadarProps {
  radarData: Record<string, RadarAxis>;
  compoundName?: string;
}

export const BioavailabilityRadar: React.FC<BioavailabilityRadarProps> = ({ radarData }) => {
  const [hoveredAxis, setHoveredAxis] = useState<string | null>(null);
  const prefersReduced = useReducedMotion();

  // 6 ordered axes in clockwise order matching SwissADME (Daina et al., Sci. Rep. 2017):
  // Top: LIPO (-pi/2), Top-Right: SIZE, Bottom-Right: POLAR,
  // Bottom: INSOLU, Bottom-Left: INSATU, Top-Left: FLEX
  const axesKeys = ['lipo', 'size', 'polar', 'insolu', 'insatu', 'flex'] as const;
  const labels: Record<string, string> = {
    lipo: 'LIPO',
    size: 'SIZE',
    polar: 'POLAR',
    insolu: 'INSOLU',
    insatu: 'INSATU',
    flex: 'FLEX',
  };

  const { cx, cy, minRadius, maxRadius, optimalInnerR, optimalOuterR } =
    BIOAVAILABILITY_RADAR_GEOMETRY;

  const getAngle = (i: number) => -Math.PI / 2 + (i * 2 * Math.PI) / 6;

  const buildHexagonVertices = (r: number) =>
    axesKeys.map((_, i) => {
      const angle = getAngle(i);
      return {
        x: cx + r * Math.cos(angle),
        y: cy + r * Math.sin(angle),
      };
    });

  const formatPoints = (pts: Array<{ x: number; y: number }>) =>
    pts.map((p) => `${p.x.toFixed(2)},${p.y.toFixed(2)}`).join(' ');

  const buildRingPath = (rOuter: number, rInner: number) => {
    const outerPts = buildHexagonVertices(rOuter);
    const innerPts = buildHexagonVertices(rInner);
    const outerD =
      outerPts
        .map((p, idx) => `${idx === 0 ? 'M' : 'L'}${p.x.toFixed(2)},${p.y.toFixed(2)}`)
        .join(' ') + ' Z';
    const innerD =
      innerPts
        .map((p, idx) => `${idx === 0 ? 'M' : 'L'}${p.x.toFixed(2)},${p.y.toFixed(2)}`)
        .join(' ') + ' Z';
    return `${outerD} ${innerD}`;
  };

  const getCompoundRadius = (key: string): number =>
    computeBioavailabilityRadarRadius(key, radarData[key]);

  const outerOptimalPoints = formatPoints(buildHexagonVertices(optimalOuterR));
  const innerOptimalPoints = formatPoints(buildHexagonVertices(optimalInnerR));
  const optimalAnnulusPath = buildRingPath(optimalOuterR, optimalInnerR);

  const compoundVertices = axesKeys.map((key, i) => {
    const angle = getAngle(i);
    const r = getCompoundRadius(key);
    return {
      key,
      index: i,
      r,
      x: cx + r * Math.cos(angle),
      y: cy + r * Math.sin(angle),
      isOptimal: isBioavailabilityRadarAxisOptimal(key, radarData[key]),
    };
  });

  const compoundPoints = formatPoints(compoundVertices);

  // Concentric reference hexagons aligned to exact geometric thresholds:
  // minRadius (12), optimalInnerR (35), bandMid (51.5), optimalOuterR (68), maxRadius (100)
  const bandMidR = (optimalInnerR + optimalOuterR) / 2;
  const gridLevels = [minRadius, optimalInnerR, bandMidR, optimalOuterR, maxRadius];

  const getAxisLabelPlacement = (i: number) => {
    const angle = getAngle(i);
    if (i === 0) {
      // LIPO (top)
      return {
        x: cx,
        y: cy - maxRadius - 14,
        textAnchor: 'middle' as const,
        dominantBaseline: 'central' as const,
      };
    }
    if (i === 3) {
      // INSOLU (bottom)
      return {
        x: cx,
        y: cy + maxRadius + 15,
        textAnchor: 'middle' as const,
        dominantBaseline: 'central' as const,
      };
    }
    const sideOffsetR = maxRadius + 8;
    const isRightSide = i === 1 || i === 2;
    return {
      x: cx + sideOffsetR * Math.cos(angle),
      y: cy + sideOffsetR * Math.sin(angle),
      textAnchor: isRightSide ? ('start' as const) : ('end' as const),
      dominantBaseline: 'central' as const,
    };
  };

  const hoveredItem = hoveredAxis ? radarData[hoveredAxis] : undefined;
  const hoveredStatus = hoveredAxis
    ? getBioavailabilityRadarAxisStatus(hoveredAxis, hoveredItem)
    : null;

  const getStatusMeta = (key: string, status: ReturnType<typeof getBioavailabilityRadarAxisStatus>) => {
    if (status === 'optimal') {
      return { label: 'Optimal bioavailability range', className: 'text-emerald-300' };
    }
    if (status === 'high_solubility') {
      return { label: 'Highly water-soluble (Log S > 0; ≥ -6)', className: 'text-teal-300' };
    }
    if (status === 'below_min') {
      if (key === 'insolu') return { label: 'Below optimal (poorly soluble, Log S < -6)', className: 'text-rose-300' };
      if (key === 'insatu') return { label: 'Below optimal (excess sp2 flatness, < 0.25)', className: 'text-rose-300' };
      return { label: 'Below optimal minimum', className: 'text-rose-300' };
    }
    return { label: 'Above optimal maximum', className: 'text-rose-300' };
  };

  return (
    <div className="flex flex-col items-center select-none">
      <div className="relative w-[270px] h-[270px]">
        <svg
          viewBox="0 0 270 270"
          className="w-full h-full"
          aria-label="Bioavailability Radar Diagram"
        >
          {/* Concentric mathematically aligned grid hexagons */}
          {gridLevels.map((r) => {
            const pts = formatPoints(buildHexagonVertices(r));
            const isOuterBound = r === maxRadius;
            const isOptimalEdge = r === optimalInnerR || r === optimalOuterR;
            return (
              <polygon
                key={r}
                points={pts}
                fill="none"
                stroke={isOuterBound ? '#CBD5E1' : '#E2E4E8'}
                strokeWidth={isOuterBound ? '0.95' : '0.8'}
                strokeDasharray={isOuterBound || isOptimalEdge ? 'none' : '2,2'}
              />
            );
          })}

          {/* Optimal Oral Bioavailability Pink Annulus (true even-odd ring, crisp bounds) */}
          <motion.g
            initial={prefersReduced ? false : { opacity: 0, scale: 0.96 }}
            whileInView={{ opacity: 1, scale: 1 }}
            viewport={{ once: true, amount: 0.1 }}
            transition={{ duration: 0.38, ease: [0.16, 1, 0.3, 1] }}
            style={{ transformOrigin: `${cx}px ${cy}px` }}
          >
            <path
              d={optimalAnnulusPath}
              fill="#FEE2E2"
              fillOpacity="0.52"
              fillRule="evenodd"
            />
            <polygon
              points={outerOptimalPoints}
              fill="none"
              stroke="#FCA5A5"
              strokeWidth="0.95"
            />
            <polygon
              points={innerOptimalPoints}
              fill="none"
              stroke="#FCA5A5"
              strokeWidth="0.9"
            />
          </motion.g>

          {/* Radial axis spokes terminating cleanly at maxRadius */}
          {axesKeys.map((key, i) => {
            const angle = getAngle(i);
            const x2 = cx + maxRadius * Math.cos(angle);
            const y2 = cy + maxRadius * Math.sin(angle);
            const isHovered = hoveredAxis === key;
            return (
              <line
                key={key}
                x1={cx}
                y1={cy}
                x2={x2}
                y2={y2}
                stroke={isHovered ? '#0d7a7f' : '#CBD5E1'}
                strokeWidth={isHovered ? '1.3' : '0.9'}
                className="transition-colors duration-150"
              />
            );
          })}

          {/* Molecule's actual property polygon & nodes */}
          <motion.g
            initial={prefersReduced ? false : { opacity: 0, scale: 0.93 }}
            whileInView={{ opacity: 1, scale: 1 }}
            viewport={{ once: true, amount: 0.1 }}
            transition={{ duration: 0.46, delay: 0.08, ease: [0.16, 1, 0.3, 1] }}
            style={{ transformOrigin: `${cx}px ${cy}px` }}
          >
            <polygon
              points={compoundPoints}
              fill="#DC2626"
              stroke="#DC2626"
              fillOpacity="0.14"
              strokeWidth="1.8"
              strokeLinejoin="round"
            />

            {compoundVertices.map(({ key, x, y, isOptimal }) => {
              const isHovered = hoveredAxis === key;

              return (
                <g key={key}>
                  {!isOptimal && (
                    <circle
                      cx={x}
                      cy={y}
                      r={isHovered ? 6.5 : 5.2}
                      fill="none"
                      stroke="#DC2626"
                      strokeOpacity="0.45"
                      strokeWidth="1.1"
                      className="pointer-events-none transition-all duration-150"
                    />
                  )}
                  <circle
                    cx={x}
                    cy={y}
                    r={isHovered ? 4.4 : 3.1}
                    fill={isOptimal ? '#DC2626' : '#B91C1C'}
                    stroke="#FFFFFF"
                    strokeWidth="1.2"
                    className="pointer-events-none transition-all duration-150"
                  />
                  {/* Generous transparent hit target for effortless precision hover */}
                  <circle
                    cx={x}
                    cy={y}
                    r={10}
                    fill="transparent"
                    className="cursor-pointer"
                    onMouseEnter={() => setHoveredAxis(key)}
                    onMouseLeave={() => setHoveredAxis(null)}
                  />
                </g>
              );
            })}
          </motion.g>

          {/* Radially anchored Axis Labels (zero vertex overlap) */}
          {axesKeys.map((key, i) => {
            const pos = getAxisLabelPlacement(i);
            const isHovered = hoveredAxis === key;
            const isOptimal = isBioavailabilityRadarAxisOptimal(key, radarData[key]);

            return (
              <text
                key={key}
                x={pos.x}
                y={pos.y}
                textAnchor={pos.textAnchor}
                dominantBaseline={pos.dominantBaseline}
                fontSize="10"
                fontFamily="var(--font-sans)"
                fontWeight={isHovered ? '700' : '600'}
                fill={isHovered ? '#0d7a7f' : isOptimal ? '#2e4b5f' : '#991b1b'}
                className="cursor-pointer transition-colors"
                onMouseEnter={() => setHoveredAxis(key)}
                onMouseLeave={() => setHoveredAxis(null)}
              >
                {labels[key]}
              </text>
            );
          })}
        </svg>

        {/* Dynamic Scientific Tooltip on Hover */}
        {hoveredAxis && hoveredItem && hoveredStatus && (
          <div className="absolute top-2 left-1/2 -translate-x-1/2 bg-[#0c2235]/95 border border-[#2a546a] text-white font-sans px-2.5 py-1.5 rounded-lg text-[11px] shadow pointer-events-none whitespace-nowrap z-30">
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold text-teal-300">{hoveredItem.name}:</span>
              <span className="font-sans text-cyan-200 font-medium">
                {formatRadarAxisValue(hoveredAxis, hoveredItem.value)} {hoveredItem.unit}
              </span>
            </div>
            <div className={`text-[10.5px] font-medium ${getStatusMeta(hoveredAxis, hoveredStatus).className}`}>
              {getStatusMeta(hoveredAxis, hoveredStatus).label}
            </div>
            <div className="text-slate-300 text-[10.5px]">
              Descriptor: {hoveredItem.descriptor_used}
            </div>
            <div className="text-slate-400 text-[10.5px]">
              Optimal band: {hoveredItem.min} to {hoveredItem.max}
              {hoveredAxis === 'insolu' ? ' (≥ -6 favorable)' : ''}
            </div>
          </div>
        )}
      </div>

      <div className="text-[11px] text-[#537083] text-center mt-0.5 leading-snug font-sans">
        <span className="inline-block w-2.5 h-2.5 bg-red-100 border border-red-300 rounded-sm mr-1 align-middle" />
        Pink zone: optimal physicochemical space for oral bioavailability
      </div>
    </div>
  );
};
