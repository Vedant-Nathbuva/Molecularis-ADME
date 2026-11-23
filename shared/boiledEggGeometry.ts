/**
 * Shared BOILED-Egg Model Ellipse Geometry
 * Reference: Daina, A., & Zoete, V. (2016). A BOILED-Egg to Predict Gastrointestinal Absorption
 * and Brain Penetration of Small Molecules. ChemMedChem, 11(11), 1117-1121.
 *
 * Shared between backend evaluation (server/rdkit_engine.ts) and frontend SVG visualization
 * (src/components/BoiledEggPlot.tsx) to guarantee 100% geometric consistency.
 */

export interface BoiledEggEllipse {
  centerTpsa: number;
  centerWlogp: number;
  radiusTpsa: number;
  radiusWlogp: number;
}

export const BOILED_EGG_WHITE_HIA: BoiledEggEllipse = {
  centerTpsa: 71.051,
  centerWlogp: 2.292,
  radiusTpsa: 71.0, // spans ~0.05 to ~142.05 Å² along TPSA axis
  radiusWlogp: 4.55, // spans ~-2.26 to ~+6.84 along WLOGP axis
};

export const BOILED_EGG_YOLK_BBB: BoiledEggEllipse = {
  centerTpsa: 38.117,
  centerWlogp: 2.150,
  radiusTpsa: 41.0, // spans up to ~79.1 Å² along TPSA axis
  radiusWlogp: 2.65, // spans ~-0.50 to ~+4.80 along WLOGP axis
};

export function isPointInBoiledEggEllipse(
  tpsa: number,
  wlogp: number,
  ellipse: BoiledEggEllipse
): boolean {
  const dx = (tpsa - ellipse.centerTpsa) / ellipse.radiusTpsa;
  const dy = (wlogp - ellipse.centerWlogp) / ellipse.radiusWlogp;
  return dx * dx + dy * dy <= 1.0;
}
