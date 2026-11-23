import type { RadarAxis } from '../src/types';

export const BIOAVAILABILITY_RADAR_GEOMETRY = {
  cx: 135,
  cy: 135,
  minRadius: 12,
  optimalInnerR: 35,
  optimalOuterR: 68,
  maxRadius: 100,
} as const;

export type RadarAxisKey = 'lipo' | 'size' | 'polar' | 'insolu' | 'insatu' | 'flex';

export type RadarAxisStatus = 'optimal' | 'below_min' | 'above_max' | 'high_solubility';

/**
 * Computes the radial distance in SVG coordinates for each Bioavailability Radar axis.
 * Follows the published SwissADME Bioavailability Radar convention (Daina et al., Sci. Rep. 2017):
 * - Pink optimal annulus spans [optimalInnerR, optimalOuterR] = [35, 68].
 * - LIPO (WLOGP: -0.7..+5.0), SIZE (MW: 150..500), POLAR (TPSA: 20..130), FLEX (RB: 0..9)
 *   increase radially outward from inner to outer boundary.
 * - INSOLU (ESOL Log S: optimal -6.0..0.0 -> insolubility -Log S: 0..6)
 *   increases radially outward as solubility worsens (more negative Log S).
 * - INSATU (Fraction Csp3: optimal 0.25..1.0 -> unsaturation 1 - Fsp3: 0..0.75)
 *   increases radially outward as unsaturation increases (lower Fsp3).
 * Outer extensions preserve slope continuity (C^1) wherever physically unbounded so mild vs. severe
 * violations remain proportionally represented without sudden kinks or premature saturation.
 */
export function computeBioavailabilityRadarRadius(
  key: RadarAxisKey | string,
  item: Pick<RadarAxis, 'value' | 'min' | 'max'> | undefined
): number {
  const { minRadius, optimalInnerR, optimalOuterR, maxRadius } = BIOAVAILABILITY_RADAR_GEOMETRY;
  if (!item || !Number.isFinite(item.value) || !Number.isFinite(item.min) || !Number.isFinite(item.max)) {
    return optimalInnerR;
  }

  const { value, min, max } = item;
  const bandSpan = optimalOuterR - optimalInnerR; // 33 px
  const innerSpan = optimalInnerR - minRadius;    // 23 px
  const outerSpan = maxRadius - optimalOuterR;    // 32 px

  if (key === 'lipo') {
    const domainSpan = max - min; // 5.7 log units
    const slope = bandSpan / domainSpan; // ~5.789 px per log unit
    if (value < min) {
      return Math.max(minRadius, optimalInnerR - (min - value) * slope);
    }
    if (value > max) {
      return Math.min(maxRadius, optimalOuterR + (value - max) * slope);
    }
    return optimalInnerR + (value - min) * slope;
  }

  if (key === 'size') {
    const domainSpan = max - min; // 350 g/mol
    const slope = bandSpan / domainSpan; // ~0.0943 px per g/mol
    if (value < min) {
      const clamped = Math.max(0, value);
      return Math.max(minRadius, optimalInnerR - ((min - clamped) / Math.max(1, min)) * innerSpan);
    }
    if (value > max) {
      return Math.min(maxRadius, optimalOuterR + (value - max) * slope);
    }
    return optimalInnerR + (value - min) * slope;
  }

  if (key === 'polar') {
    const domainSpan = max - min; // 110 Å²
    const slope = bandSpan / domainSpan; // 0.30 px per Å²
    if (value < min) {
      const clamped = Math.max(0, value);
      return Math.max(minRadius, optimalInnerR - ((min - clamped) / Math.max(1, min)) * innerSpan);
    }
    if (value > max) {
      return Math.min(maxRadius, optimalOuterR + (value - max) * slope);
    }
    return optimalInnerR + (value - min) * slope;
  }

  if (key === 'insolu') {
    // Inverted scale: Log S = max (0.0, low insolubility) -> optimalInnerR (35)
    // Log S = min (-6.0, upper insolubility limit) -> optimalOuterR (68)
    // Log S < min (-6.0, poorly soluble down to -10.0 insoluble) -> protrudes outside pink band (68..100)
    // Log S > max (0.0, highly water-soluble up to +2.5) -> sits inside inner ring (35..12)
    if (value < min) {
      return Math.min(maxRadius, optimalOuterR + ((min - value) / 4.0) * outerSpan);
    }
    if (value > max) {
      return Math.max(minRadius, optimalInnerR - ((value - max) / 2.5) * innerSpan);
    }
    const ratio = (max - value) / (max - min);
    return optimalInnerR + ratio * bandSpan;
  }

  if (key === 'insatu') {
    // Inverted scale: Fsp3 = max (1.0, 0% unsaturation) -> optimalInnerR (35)
    // Fsp3 = min (0.25, 75% unsaturation limit) -> optimalOuterR (68)
    // Fsp3 < min (0.25, excessive aromatic/sp2 flatness down to Fsp3=0) -> protrudes outside pink band (68..100)
    const clamped = Math.min(max, Math.max(0, value));
    if (clamped < min) {
      const violationRatio = (min - clamped) / min;
      return Math.min(maxRadius, optimalOuterR + violationRatio * outerSpan);
    }
    const ratio = (max - clamped) / (max - min);
    return optimalInnerR + ratio * bandSpan;
  }

  if (key === 'flex') {
    const nonNegative = Math.max(0, value);
    const domainSpan = max - min; // 9 rotatable bonds
    const slope = bandSpan / domainSpan; // ~3.667 px per bond
    if (nonNegative > max) {
      return Math.min(maxRadius, optimalOuterR + (nonNegative - max) * slope);
    }
    return optimalInnerR + (nonNegative - min) * slope;
  }

  return (optimalInnerR + optimalOuterR) / 2;
}

export function getBioavailabilityRadarAxisStatus(
  key: RadarAxisKey | string,
  item: Pick<RadarAxis, 'value' | 'min' | 'max'> | undefined
): RadarAxisStatus {
  if (!item || !Number.isFinite(item.value)) return 'below_min';
  if (key === 'insolu') {
    if (item.value < item.min) return 'below_min';
    if (item.value > item.max) return 'high_solubility';
    return 'optimal';
  }
  if (item.value < item.min) return 'below_min';
  if (item.value > item.max) return 'above_max';
  return 'optimal';
}

export function isBioavailabilityRadarAxisOptimal(
  key: RadarAxisKey | string,
  item: Pick<RadarAxis, 'value' | 'min' | 'max'> | undefined
): boolean {
  const status = getBioavailabilityRadarAxisStatus(key, item);
  // Scientifically, high aqueous solubility (ESOL Log S > 0, i.e. -Log S <= 6) is not an insolubility liability,
  // even though it plots inside the inner boundary of the [-6, 0] INSOLU ring.
  return status === 'optimal' || status === 'high_solubility';
}

export function formatRadarAxisValue(key: RadarAxisKey | string, value: number): string {
  if (!Number.isFinite(value)) return 'N/A';
  if (key === 'flex') return String(Math.round(value));
  return value.toFixed(2);
}
