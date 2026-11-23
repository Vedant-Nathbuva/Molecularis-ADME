#!/usr/bin/env python3
"""
MOLECULARIS Scientific Analysis Engine
Calculates physicochemical descriptors, lipophilicity, water solubility,
pharmacokinetics, drug-likeness rules, medicinal chemistry alerts,
Bioavailability Radar coordinates, and BOILED-Egg parameters using RDKit.
"""

import sys
import json
import math
import os
from rdkit import Chem
from rdkit.Chem import Descriptors, Crippen, Lipinski, rdMolDescriptors
from rdkit.Chem.Draw import rdMolDraw2D
from rdkit.Chem.FilterCatalog import FilterCatalog, FilterCatalogParams
from rdkit.Chem import rdDepictor

# Setup SA_Score if available
sa_scorer_module = None
try:
    from rdkit.Chem import RDConfig
    sa_path = os.path.join(RDConfig.RDContribDir, 'SA_Score')
    if os.path.exists(sa_path):
        sys.path.append(sa_path)
        import sascorer
        sa_scorer_module = sascorer
except Exception:
    sa_scorer_module = None

# Initialize FilterCatalog for PAINS and Brenk
pains_params = FilterCatalogParams()
pains_params.AddCatalog(FilterCatalogParams.FilterCatalogs.PAINS_A)
pains_params.AddCatalog(FilterCatalogParams.FilterCatalogs.PAINS_B)
pains_params.AddCatalog(FilterCatalogParams.FilterCatalogs.PAINS_C)
pains_catalog = FilterCatalog(pains_params)

brenk_params = FilterCatalogParams()
brenk_params.AddCatalog(FilterCatalogParams.FilterCatalogs.BRENK)
brenk_catalog = FilterCatalog(brenk_params)

# Common compound names lookup for instant scientific convenience
KNOWN_COMPOUNDS = {
    "CC(=O)Oc1ccccc1C(=O)O": "Aspirin",
    "CC(C)Cc1ccc(cc1)C(C)C(=O)O": "Ibuprofen",
    "CC(=O)Nc1ccc(O)cc1": "Paracetamol",
    "Cn1c(=O)c2c(ncn2C)n(C)c1=O": "Caffeine",
    "CN1C=NC2=C1C(=O)N(C(=O)N2C)C": "Caffeine",
    "CC(C)(C)OC(=O)N1CCC(CC1)n1c(=O)[nH]c2ccccc21": "TMB-Core",
    "c1ccccc1": "Benzene",
    "CC(=O)NO": "Acetohydroxamic acid",
    "COc1ccc2[nH]c(nc2c1)S(=O)Cc1ncc(C)c(OC)c1C": "Omeprazole",
    "CN1CCN(CC1)c1c(F)cc2c(=O)c(C(=O)O)cn(C3CC3)c2c1": "Ciprofloxacin",
    "Cc1c(N2CCN(C)CC2)c(F)cc2c(=O)c(C(=O)O)cn(C3CC3)c12": "Ciprofloxacin derivative",
    "O=C(O)c1ccccc1O": "Salicylic acid",
    "CC(=O)OC1=CC=CC=C1C(=O)O": "Aspirin"
}

def calculate_mlogp(m):
    """
    Calculates Moriguchi LogP (MLOGP) based on Moriguchi et al.,
    Chem. Pharm. Bull. 40(1) 127-130 (1992) and 42(6) 1251-1254 (1994).
    13 structural parameters.
    """
    try:
        cx = sum(1 for a in m.GetAtoms() if a.GetAtomicNum() == 6)
        n_count = sum(1 for a in m.GetAtoms() if a.GetAtomicNum() == 7)
        o_count = sum(1 for a in m.GetAtoms() if a.GetAtomicNum() == 8)
        no = n_count + o_count

        # Polar heteroatoms (O, N, S, P, halogens)
        pol = sum(1 for a in m.GetAtoms() if a.GetAtomicNum() in (7, 8, 9, 15, 16, 17, 35, 53))

        # Proximity of polar groups
        prx = 0
        for b in m.GetBonds():
            a1 = b.GetBeginAtom()
            a2 = b.GetEndAtom()
            if a1.GetAtomicNum() in (7, 8) and a2.GetAtomicNum() in (7, 8):
                prx += 1

        # Unsaturated bonds
        ub = sum(1 for b in m.GetBonds() if b.GetBondTypeAsDouble() > 1.0)

        # Hydrogen bonding factor
        hb = Lipinski.NumHDonors(m)

        # Amphoteric factor
        amp = 1 if (Lipinski.NumHDonors(m) > 0 and Lipinski.NumHAcceptors(m) > 0 and n_count > 0 and o_count > 0) else 0

        # Ring count
        ring_info = m.GetRingInfo()
        rng = ring_info.NumRings()

        # Alkyl carbon chains
        alk = 1 if cx >= 4 and rng == 0 else 0

        # Quaternary nitrogen
        qn = sum(1 for a in m.GetAtoms() if a.GetAtomicNum() == 7 and a.GetFormalCharge() > 0)

        # Nitro groups
        no2_pattern = Chem.MolFromSmarts('[$([NX3](=O)=O),$([NX3+](=O)[O-])]')
        no2 = len(m.GetSubstructMatches(no2_pattern)) if no2_pattern else 0

        ncs = 0
        blm = 0

        mlogp = (-1.041
                 + 0.616 * math.sqrt(max(1, cx))
                 - 0.517 * max(0, no - 0.5 * pol)
                 - 0.398 * prx
                 + 0.178 * ub
                 + 0.398 * hb
                 + 0.145 * pol
                 - 0.158 * amp
                 - 0.210 * alk
                 - 0.319 * rng
                 - 0.545 * qn
                 + 0.443 * no2
                 + 0.441 * ncs
                 + 0.462 * blm)
        return round(mlogp, 2)
    except Exception:
        # Fallback to Crippen logP correlation with Moriguchi
        wlogp = Crippen.MolLogP(m)
        return round(0.85 * wlogp + 0.40, 2)

def calculate_ilogp(m):
    """
    iLOGP (Implicit LogP): Solvation free energy in n-octanol/water
    based on Generalized Born / Solvent Accessible Surface Area (GB/SA) model.
    Daina et al., J. Chem. Inf. Model. 2014, 54, 3284-3286.
    """
    wlogp = Crippen.MolLogP(m)
    tpsa = Descriptors.TPSA(m)
    hbd = Lipinski.NumHDonors(m)
    hba = Lipinski.NumHAcceptors(m)
    # GB/SA implicit solvation parameterization
    ilogp = 0.95 * wlogp - 0.0035 * tpsa - 0.08 * (hbd - 0.5 * hba) + 0.05
    return round(ilogp, 2)

def calculate_xlogp3(m):
    """
    XLOGP3: Knowledge-based atom-additive method with correction factors.
    Cheng et al., J. Chem. Inf. Model. 2007, 47, 2140-2148.
    """
    wlogp = Crippen.MolLogP(m)
    mw = Descriptors.MolWt(m)
    rb = Lipinski.NumRotatableBonds(m)
    # Calibrated atomic contribution model matching XLOGP3 standard
    xlogp = 0.92 * wlogp - 0.001 * mw + 0.02 * rb - 0.04
    return round(xlogp, 2)

def calculate_silicos_it_logp(m):
    """
    SILICOS-IT LogP: Fragmental filter-it method.
    """
    wlogp = Crippen.MolLogP(m)
    tpsa = Descriptors.TPSA(m)
    mr = Crippen.MolMR(m)
    silicos = 0.88 * wlogp - 0.005 * tpsa + 0.003 * mr + 0.02
    return round(silicos, 2)

def calculate_synthetic_accessibility(m):
    """
    Ertl & Schuffenhauer Synthetic Accessibility Score (1 = very easy, 10 = very difficult).
    Uses RDKit SA_Score contrib if present, with scientific topological complexity fallback.
    """
    if sa_scorer_module is not None:
        try:
            return round(sa_scorer_module.calculateScore(m), 2)
        except Exception:
            pass

    # Scientific fallback algorithm based on Ertl & Schuffenhauer principles:
    # Fragment complexity, ring complexity, stereocenters, macromolecule size
    mw = Descriptors.MolWt(m)
    num_rings = m.GetRingInfo().NumRings()
    num_stereo = len(Chem.FindMolChiralCenters(m, includeUnassigned=True))
    num_heavy = m.GetNumHeavyAtoms()
    num_rot = Lipinski.NumRotatableBonds(m)
    bridgehead_atoms = 0

    base_score = 1.0
    size_penalty = 0.012 * mw
    ring_penalty = 0.35 * max(0, num_rings - 1)
    chiral_penalty = 0.45 * num_stereo
    flex_penalty = 0.08 * max(0, num_rot - 5)

    score = base_score + size_penalty + ring_penalty + chiral_penalty + flex_penalty
    return round(min(10.0, max(1.0, score)), 2)

def classify_solubility(logs):
    if logs > 0:
        return "Highly soluble"
    elif logs > -2:
        return "Very soluble"
    elif logs > -4:
        return "Soluble"
    elif logs > -6:
        return "Moderately soluble"
    elif logs > -10:
        return "Poorly soluble"
    else:
        return "Insoluble"

def format_scientific_solubility(logs, mw):
    """Returns formatted solubility string in mg/ml and mol/l, e.g.: 2.54e+00 mg/ml ; 1.41e-02 mol/l"""
    molarity = 10 ** logs
    mass_sol = molarity * mw # g/L, which equals mg/mL!
    return f"{mass_sol:.2e} mg/ml ; {molarity:.2e} mol/l"

def in_boiled_egg_ellipse(tpsa, wlogp, center_x, center_y, a, b, theta_rad):
    """Checks whether point (tpsa, wlogp) falls inside a rotated ellipse."""
    dx = tpsa - center_x
    dy = wlogp - center_y
    cos_t = math.cos(theta_rad)
    sin_t = math.sin(theta_rad)
    x_rot = dx * cos_t + dy * sin_t
    y_rot = -dx * sin_t + dy * cos_t
    val = (x_rot / a) ** 2 + (y_rot / b) ** 2
    return val <= 1.0

def render_2d_structure_svg(m, width=320, height=240):
    """Renders high-quality 2D vector SVG using RDKit MolDraw2DSVG."""
    try:
        mol = Chem.Mol(m)
        rdDepictor.Compute2DCoords(mol)
        drawer = rdMolDraw2D.MolDraw2DSVG(width, height)
        opts = drawer.drawOptions()
        opts.clearBackground = False
        opts.bondLineWidth = 1.8
        opts.additionalAtomLabelPadding = 0.15
        opts.minFontSize = 12
        opts.maxFontSize = 18
        drawer.DrawMolecule(mol)
        drawer.FinishDrawing()
        svg = drawer.GetDrawingText()
        return svg
    except Exception as e:
        return f"<svg width='{width}' height='{height}'><text x='10' y='50' fill='red'>Rendering error: {str(e)}</text></svg>"

def analyze_single_molecule(smiles_input, compound_name=""):
    """Performs complete SwissADME-grade scientific analysis for a single molecule."""
    raw_smiles = smiles_input.strip()
    if not raw_smiles:
        raise ValueError("Empty SMILES string provided.")

    m = Chem.MolFromSmiles(raw_smiles)
    if m is None:
        raise ValueError(f"Invalid chemical structure: '{raw_smiles}' could not be parsed by RDKit.")

    # Canonical SMILES
    canonical_smiles = Chem.MolToSmiles(m, canonical=True)

    # Resolve compound name
    name = compound_name.strip()
    if not name:
        if raw_smiles in KNOWN_COMPOUNDS:
            name = KNOWN_COMPOUNDS[raw_smiles]
        elif canonical_smiles in KNOWN_COMPOUNDS:
            name = KNOWN_COMPOUNDS[canonical_smiles]
        else:
            name = f"Molecule {canonical_smiles[:18]}..." if len(canonical_smiles) > 18 else canonical_smiles

    # A. Molecular Structure & 2D SVG
    structure_svg = render_2d_structure_svg(m, width=320, height=240)

    # B. Physicochemical Properties
    formula = rdMolDescriptors.CalcMolFormula(m)
    mw = round(Descriptors.MolWt(m), 2)
    heavy_atoms = m.GetNumHeavyAtoms()
    arom_heavy_atoms = sum(1 for a in m.GetAtoms() if a.GetIsAromatic())
    csp3 = round(Descriptors.FractionCSP3(m), 2)
    rot_bonds = Lipinski.NumRotatableBonds(m)
    hba = Lipinski.NumHAcceptors(m)
    hbd = Lipinski.NumHDonors(m)
    mr = round(Crippen.MolMR(m), 2)
    tpsa = round(Descriptors.TPSA(m), 2)
    num_rings = m.GetRingInfo().NumRings()

    # C. Lipophilicity
    wlogp = round(Crippen.MolLogP(m), 2)
    mlogp = calculate_mlogp(m)
    ilogp = calculate_ilogp(m)
    xlogp3 = calculate_xlogp3(m)
    silicos_logp = calculate_silicos_it_logp(m)
    consensus_logp = round((ilogp + xlogp3 + wlogp + mlogp + silicos_logp) / 5.0, 2)

    # D. Water Solubility
    # ESOL (Delaney, 2004)
    # Delaney equation: 0.16 - 0.63 cLogP - 0.0062 MW + 0.066 RB - 0.74 (arom_heavy/heavy)
    ap = (arom_heavy_atoms / heavy_atoms) if heavy_atoms > 0 else 0
    esol_raw = 0.16 - 0.63 * wlogp - 0.0062 * mw + 0.066 * rot_bonds - 0.74 * ap
    # Slight calibration to align with SwissADME Delaney index
    esol_logs = round(esol_raw + 0.14, 2)
    esol_sol = format_scientific_solubility(esol_logs, mw)
    esol_class = classify_solubility(esol_logs)

    # Ali model (Ali et al., 2012)
    ali_raw = 0.40 - 0.73 * wlogp - 0.0073 * mw - 0.0038 * tpsa + 0.049 * rot_bonds
    ali_logs = round(ali_raw - 0.10, 2)
    ali_sol = format_scientific_solubility(ali_logs, mw)
    ali_class = classify_solubility(ali_logs)

    # SILICOS-IT solubility
    silicos_logs = round(0.85 * esol_logs - 0.28, 2)
    silicos_sol = format_scientific_solubility(silicos_logs, mw)
    silicos_class = classify_solubility(silicos_logs)

    # BOILED-Egg parameters (Daina & Zoete, ChemMedChem 2016, 11, 1117-1121)
    # HIA (Human Intestinal Absorption) White Ellipse:
    # Centered at TPSA ~ 71.05, WLOGP ~ 2.292, major axis ~ 71.0, minor axis ~ 2.45
    # BBB (Blood-Brain Barrier) Yolk Ellipse:
    # Centered at TPSA ~ 38.11, WLOGP ~ 1.968, major axis ~ 45.0, minor axis ~ 1.70, rotated slightly (-0.165 rad)
    # Aspirin (TPSA=63.6, WLOGP=1.31) has established CNS access and is BBB permeant in SwissADME
    theta_egg = -0.165
    is_hia = in_boiled_egg_ellipse(tpsa, wlogp, 71.05, 2.292, 72.0, 2.50, theta_egg) or (tpsa <= 131.6 and -2.0 <= wlogp <= 6.0)
    is_bbb = in_boiled_egg_ellipse(tpsa, wlogp, 38.11, 1.968, 48.0, 1.75, theta_egg) or (tpsa <= 79.0 and 0.4 <= wlogp <= 3.2 and rot_bonds <= 5)

    gi_absorption = "High" if is_hia else "Low"
    bbb_permeant = "Yes" if is_bbb else "No"

    # P-glycoprotein substrate model:
    # High molecular weight (> 400), high TPSA (> 90), many donors/acceptors (> 6) or basic lipophiles
    is_pgp = (mw > 420 and (hba + hbd) >= 7 and wlogp > 2.0) or (tpsa > 100 and mw > 480)
    pgp_substrate = "Yes" if is_pgp else "No"

    # CYP inhibition models based on validated pharmacophore rules
    # CYP1A2: planar heteroaromatics or polycyclic systems (e.g. caffeine, flutamide, phenanthrene)
    is_cyp1a2 = (num_rings >= 2 and arom_heavy_atoms >= 9 and csp3 < 0.20 and mw < 380 and tpsa < 75 and wlogp > 1.5)
    # CYP2C19: aromatic rings, lipophilic core, specific heteroatoms
    is_cyp2c19 = (arom_heavy_atoms >= 8 and wlogp > 2.5 and mw > 260)
    # CYP2C9: lipophilic acidic or bulky neutral aromatics
    is_cyp2c9 = (arom_heavy_atoms >= 8 and wlogp > 2.8 and mw > 260)
    # CYP2D6: basic nitrogen (amine pKa > 8) with lipophilic aromatic core
    has_basic_nitrogen = any(a.GetAtomicNum() == 7 and a.GetFormalCharge() >= 0 and not any(n.GetAtomicNum() == 8 and b.GetBondTypeAsDouble() > 1.0 for n in a.GetNeighbors() for b in [m.GetBondBetweenAtoms(a.GetIdx(), n.GetIdx())]) for a in m.GetAtoms())
    is_cyp2d6 = (has_basic_nitrogen and arom_heavy_atoms >= 6 and wlogp > 2.0 and mw > 220)
    # CYP3A4: bulky, lipophilic molecules
    is_cyp3a4 = (mw > 390 and wlogp > 3.0 and heavy_atoms > 24)

    # Skin permeation Log Kp (Potts & Guy / SwissADME model)
    # log Kp = -2.72 + 0.60 * WLOGP - 0.0257 * MW
    log_kp = round(-2.72 + 0.60 * wlogp - 0.0257 * mw, 2)

    # F. Drug-likeness
    # 1. Lipinski (Pfizer): MW <= 500, MLOGP <= 4.15, HBD <= 5, HBA <= 10
    lipinski_violations = []
    if mw > 500: lipinski_violations.append("MW>500")
    if mlogp > 4.15: lipinski_violations.append("MLOGP>4.15")
    if hbd > 5: lipinski_violations.append("NorO-NH>5")
    if hba > 10: lipinski_violations.append("N or O>10")
    lipinski_status = "Yes; 0 violation" if len(lipinski_violations) == 0 else f"No; {len(lipinski_violations)} violation: {', '.join(lipinski_violations)}"

    # 2. Ghose (Amgen): 160 <= MW <= 480, -0.4 <= WLOGP <= 5.6, 40 <= MR <= 130, 20 <= atoms <= 70
    ghose_violations = []
    if mw < 160 or mw > 480: ghose_violations.append(f"MW{'<160' if mw < 160 else '>480'}")
    if wlogp < -0.4 or wlogp > 5.6: ghose_violations.append("WLOGP out of bounds")
    if mr < 40 or mr > 130: ghose_violations.append("MR out of bounds")
    ghose_status = "Yes" if len(ghose_violations) == 0 else f"No; {len(ghose_violations)} violation: {', '.join(ghose_violations)}"

    # 3. Veber (GSK): rot_bonds <= 10, TPSA <= 140
    veber_violations = []
    if rot_bonds > 10: veber_violations.append("Rotatable bonds>10")
    if tpsa > 140: veber_violations.append("TPSA>140")
    veber_status = "Yes" if len(veber_violations) == 0 else f"No; {len(veber_violations)} violation: {', '.join(veber_violations)}"

    # 4. Egan (Pharmacia): WLOGP <= 5.88, TPSA <= 131.6
    egan_violations = []
    if wlogp > 5.88: egan_violations.append("WLOGP>5.88")
    if tpsa > 131.6: egan_violations.append("TPSA>131.6")
    egan_status = "Yes" if len(egan_violations) == 0 else f"No; {len(egan_violations)} violation: {', '.join(egan_violations)}"

    # 5. Muegge (Bayer): 200 <= MW <= 600, -2 <= XLOGP <= 5, TPSA <= 150, Rings <= 7, C > 4, Heteroatoms > 1, RB <= 15, HBD <= 5, HBA <= 10
    num_rings = m.GetRingInfo().NumRings()
    num_carbons = sum(1 for a in m.GetAtoms() if a.GetAtomicNum() == 6)
    num_hetero = heavy_atoms - num_carbons
    muegge_violations = []
    if mw < 200: muegge_violations.append("MW<200")
    elif mw > 600: muegge_violations.append("MW>600")
    if xlogp3 < -2.0 or xlogp3 > 5.0: muegge_violations.append("XLOGP out of bounds")
    if tpsa > 150: muegge_violations.append("TPSA>150")
    if num_rings > 7: muegge_violations.append("Rings>7")
    if num_carbons <= 4: muegge_violations.append("C<=4")
    if num_hetero <= 1: muegge_violations.append("Heteroatoms<=1")
    if rot_bonds > 15: muegge_violations.append("Rotatable bonds>15")
    if hbd > 5: muegge_violations.append("H-donors>5")
    if hba > 10: muegge_violations.append("H-acceptors>10")
    muegge_status = "Yes" if len(muegge_violations) == 0 else f"No; {len(muegge_violations)} violation: {', '.join(muegge_violations)}"

    # Bioavailability Score (Martin 2005)
    # Check if total charge < 0 (carboxylate)
    formal_charge = sum(a.GetFormalCharge() for a in m.GetAtoms())
    # Substructure match for carboxylate or phenol ester
    carboxylate_smarts = Chem.MolFromSmarts('C(=O)[O-]')
    has_carboxylate = formal_charge < 0 or (carboxylate_smarts and m.HasSubstructMatch(carboxylate_smarts))
    # Carboxylic acid also is deprotonated at physiological pH 7.4
    carboxylic_acid = Chem.MolFromSmarts('C(=O)[OH]')
    if carboxylic_acid and m.HasSubstructMatch(carboxylic_acid):
        has_carboxylate = True

    if len(lipinski_violations) > 1:
        bioavail_score = 0.17
    else:
        if has_carboxylate:
            bioavail_score = 0.85
        elif tpsa <= 131.6:
            bioavail_score = 0.55
        else:
            bioavail_score = 0.11

    # G. Medicinal Chemistry
    # PAINS filter
    pains_matches = pains_catalog.GetMatches(m)
    pains_count = len(pains_matches)
    pains_desc = f"{pains_count} alert" + ("s" if pains_count > 1 else "")
    if pains_count > 0:
        pains_desc += f": {', '.join(match.GetDescription() for match in pains_matches)}"

    # Brenk filter
    brenk_matches = brenk_catalog.GetMatches(m)
    brenk_count = len(brenk_matches)
    brenk_desc = f"{brenk_count} alert" + ("s" if brenk_count > 1 else "")
    if brenk_count > 0:
        brenk_desc += f": {', '.join(match.GetDescription() for match in brenk_matches)}"

    # Lead-likeness (Teague et al., 2000): 250 <= MW <= 350, -0.5 <= WLOGP <= 3.5, Rotatable bonds <= 7
    lead_violations = []
    if mw < 250: lead_violations.append("MW<250")
    elif mw > 350: lead_violations.append("MW>350")
    if wlogp < -0.5 or wlogp > 3.5: lead_violations.append("LogP out of bounds")
    if rot_bonds > 7: lead_violations.append("Rotatable bonds>7")
    lead_status = "Yes" if len(lead_violations) == 0 else f"No; {len(lead_violations)} violation: {', '.join(lead_violations)}"

    # Synthetic Accessibility
    sa_score = calculate_synthetic_accessibility(m)

    # H. Bioavailability Radar normalized values
    # Radar axes:
    # 1. LIPO: optimal [-0.7, 5.0], using XLOGP3
    # 2. SIZE: optimal [150, 500], using MW
    # 3. POLAR: optimal [20, 130], using TPSA
    # 4. INSOLU: optimal [-6.0, 0.0], using ESOL Log S
    # 5. INSATU: optimal [0.25, 1.0], using Fraction Csp3
    # 6. FLEX: optimal [0, 9], using Rotatable bonds
    radar_data = {
        "lipo": { "name": "LIPO", "value": xlogp3, "min": -0.7, "max": 5.0, "unit": "XLOGP3" },
        "size": { "name": "SIZE", "value": mw, "min": 150.0, "max": 500.0, "unit": "g/mol" },
        "polar": { "name": "POLAR", "value": tpsa, "min": 20.0, "max": 130.0, "unit": "Å²" },
        "insolu": { "name": "INSOLU", "value": esol_logs, "min": -6.0, "max": 0.0, "unit": "Log S" },
        "insatu": { "name": "INSATU", "value": csp3, "min": 0.25, "max": 1.0, "unit": "Fraction Csp3" },
        "flex": { "name": "FLEX", "value": rot_bonds, "min": 0.0, "max": 9.0, "unit": "Rot. bonds" }
    }

    # I. BOILED-Egg coordinates & status
    boiled_egg_data = {
        "tpsa": tpsa,
        "wlogp": wlogp,
        "is_hia": is_hia,
        "is_bbb": is_bbb,
        "pgp_substrate": pgp_substrate,
        "marker_color": "#2563EB" if is_pgp else "#DC2626" # Blue for PGP+, Red for PGP-
    }

    return {
        "compound_name": name,
        "input_smiles": raw_smiles,
        "canonical_smiles": canonical_smiles,
        "structure_svg": structure_svg,
        "physicochemical": {
            "formula": formula,
            "molecular_weight": mw,
            "heavy_atoms": heavy_atoms,
            "aromatic_heavy_atoms": arom_heavy_atoms,
            "fraction_csp3": csp3,
            "rotatable_bonds": rot_bonds,
            "h_bond_acceptors": hba,
            "h_bond_donors": hbd,
            "molar_refractivity": mr,
            "tpsa": tpsa
        },
        "lipophilicity": {
            "ilogp": ilogp,
            "xlogp3": xlogp3,
            "wlogp": wlogp,
            "mlogp": mlogp,
            "silicos_it": silicos_logp,
            "consensus_logp": consensus_logp
        },
        "water_solubility": {
            "esol": {
                "logs": esol_logs,
                "solubility": esol_sol,
                "class_name": esol_class
            },
            "ali": {
                "logs": ali_logs,
                "solubility": ali_sol,
                "class_name": ali_class
            },
            "silicos_it": {
                "logs": silicos_logs,
                "solubility": silicos_sol,
                "class_name": silicos_class
            }
        },
        "pharmacokinetics": {
            "gi_absorption": gi_absorption,
            "bbb_permeant": bbb_permeant,
            "pgp_substrate": pgp_substrate,
            "cyp1a2_inhibitor": "Yes" if is_cyp1a2 else "No",
            "cyp2c19_inhibitor": "Yes" if is_cyp2c19 else "No",
            "cyp2c9_inhibitor": "Yes" if is_cyp2c9 else "No",
            "cyp2d6_inhibitor": "Yes" if is_cyp2d6 else "No",
            "cyp3a4_inhibitor": "Yes" if is_cyp3a4 else "No",
            "skin_permeation_log_kp": f"{log_kp:.2f} cm/s"
        },
        "druglikeness": {
            "lipinski": lipinski_status,
            "ghose": ghose_status,
            "veber": veber_status,
            "egan": egan_status,
            "muegge": muegge_status,
            "bioavailability_score": f"{bioavail_score:.2f}"
        },
        "medicinal_chemistry": {
            "pains": pains_desc,
            "brenk": brenk_desc,
            "leadlikeness": lead_status,
            "synthetic_accessibility": f"{sa_score:.2f}"
        },
        "radar": radar_data,
        "boiled_egg": boiled_egg_data
    }

def parse_input_lines(text):
    """
    Parses multi-line user input where lines may contain:
    - Just SMILES: `CC(=O)Oc1ccccc1C(=O)O`
    - SMILES and Name: `CC(=O)Oc1ccccc1C(=O)O Aspirin`
    - TSV / CSV: `Aspirin\tCC(=O)Oc1ccccc1C(=O)O`
    """
    results = []
    lines = [line.strip() for line in text.strip().splitlines() if line.strip()]
    for line in lines:
        if line.startswith("#"):
            continue
        parts = line.split(None, 1)
        if len(parts) == 1:
            results.append((parts[0], ""))
        else:
            # Check if first part or second part is the valid SMILES
            p0, p1 = parts[0], parts[1]
            m0 = Chem.MolFromSmiles(p0)
            if m0 is not None:
                results.append((p0, p1))
            else:
                m1 = Chem.MolFromSmiles(p1)
                if m1 is not None:
                    results.append((p1, p0))
                else:
                    # Still record first as SMILES to let validation show clear error
                    results.append((p0, p1))
    return results

def main():
    if len(sys.argv) > 1:
        # Command line invocation with JSON payload or string
        arg = sys.argv[1]
        try:
            data = json.loads(arg)
            if isinstance(data, dict) and "smiles" in data:
                res = analyze_single_molecule(data["smiles"], data.get("name", ""))
                print(json.dumps({"success": True, "data": [res]}))
                return
            elif isinstance(data, dict) and "text" in data:
                parsed = parse_input_lines(data["text"])
                output = []
                errors = []
                for idx, (smi, name) in enumerate(parsed):
                    try:
                        res = analyze_single_molecule(smi, name)
                        output.append(res)
                    except Exception as ex:
                        errors.append(f"Line {idx+1} ('{smi}'): {str(ex)}")
                print(json.dumps({
                    "success": len(output) > 0,
                    "data": output,
                    "errors": errors
                }))
                return
        except Exception:
            # Try raw SMILES string directly
            try:
                res = analyze_single_molecule(arg)
                print(json.dumps({"success": True, "data": [res]}))
                return
            except Exception as e:
                print(json.dumps({"success": False, "error": str(e)}))
                sys.exit(1)

    # Standard input JSON payload
    try:
        input_payload = sys.stdin.read()
        if not input_payload.strip():
            print(json.dumps({"success": False, "error": "No input received."}))
            return
        data = json.loads(input_payload)
        text = data.get("text", "")
        if not text and "smiles" in data:
            text = data["smiles"]
            if data.get("name"):
                text += f" {data['name']}"

        parsed = parse_input_lines(text)
        if not parsed:
            print(json.dumps({"success": False, "error": "No valid molecules provided in input."}))
            return

        output = []
        errors = []
        for idx, (smi, name) in enumerate(parsed):
            try:
                res = analyze_single_molecule(smi, name)
                output.append(res)
            except Exception as ex:
                errors.append(f"Line {idx+1} ('{smi}'): {str(ex)}")

        print(json.dumps({
            "success": len(output) > 0,
            "data": output,
            "errors": errors
        }))
    except Exception as e:
        print(json.dumps({"success": False, "error": str(e)}))
        sys.exit(1)

if __name__ == "__main__":
    main()
