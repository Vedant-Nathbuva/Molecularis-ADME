/**
 * Public Chemical Database Target Search & Compound Library Retriever
 * Supported open sources:
 *  - EBI ChEMBL REST API (target search + paginated compound SMILES retrieval)
 *  - NCBI PubChem PUG REST + Entrez E-Utilities (bioassay & compound class retrieval)
 *  - OCHEM Public Browser Accessibility Check (transparently reports 302 login requirement for bulk record browsing)
 */

import { ochemHttpsRequest } from './ochem_client.ts';
import type {
  CompoundDatabaseSource,
  QsarDatabaseSearchResponse,
  QsarDatabaseTargetHit,
  QsarRetrievedCompound,
} from './types.ts';

export async function searchDatabaseTargets(
  source: CompoundDatabaseSource,
  rawQuery: string
): Promise<QsarDatabaseSearchResponse> {
  const query = rawQuery.trim();
  if (!query) {
    return {
      success: false,
      source,
      query,
      accessible: true,
      access_note: 'Enter a target gene symbol, protein name, or bioassay keyword (e.g., EGFR, BACE1, DRD2, PTGS2).',
      targets: [],
    };
  }

  if (source === 'ochem') {
    // Verify live anonymous accessibility of OCHEM's compound browser (never assume!)
    let redirectsToLogin = true;
    try {
      const resp = await ochemHttpsRequest('https://ochem.eu/molbrowser/show.do?render-mode=full', {
        timeoutMs: 8000,
      });
      const loc = String(resp.headers.location || '');
      redirectsToLogin = resp.status === 302 && loc.includes('login');
    } catch {
      redirectsToLogin = true;
    }

    return {
      success: true,
      source: 'ochem',
      query,
      accessible: !redirectsToLogin,
      access_note: redirectsToLogin
        ? 'OCHEM compound record browser (ochem.eu/molbrowser/show.do) redirects anonymous requests to /login/show.do and requires an authenticated web session. OCHEM QSAR prediction endpoints (modelservice/getPrediction.do) remain publicly active — select ChEMBL or PubChem above to retrieve compound libraries, then screen them on live OCHEM + curated QSAR models.'
        : 'OCHEM browser accessible.',
      targets: [],
    };
  }

  if (source === 'chembl') {
    const url = `https://www.ebi.ac.uk/chembl/api/data/target/search.json?q=${encodeURIComponent(query)}&limit=25`;
    const resp = await fetch(url, { signal: AbortSignal.timeout(12000) });
    if (!resp.ok) {
      throw new Error(`ChEMBL target search returned HTTP ${resp.status}`);
    }
    const data: any = await resp.json();
    const rawTargets: any[] = Array.isArray(data?.targets) ? data.targets : [];

    // Rank SINGLE PROTEIN & Homo sapiens hits cleanly near top
    const ranked = rawTargets
      .map((t) => {
        const isSingle = t.target_type === 'SINGLE PROTEIN';
        const isHuman = String(t.organism || '').toLowerCase() === 'homo sapiens';
        const exactSym = String(t.pref_name || '').toLowerCase().includes(query.toLowerCase());
        const score = (isSingle ? 4 : 0) + (isHuman ? 3 : 0) + (exactSym ? 1 : 0);
        return { t, score };
      })
      .sort((a, b) => b.score - a.score)
      .slice(0, 15)
      .map(
        ({ t }): QsarDatabaseTargetHit => ({
          source: 'chembl',
          target_id: String(t.target_chembl_id),
          name: String(t.pref_name || t.target_chembl_id),
          organism: t.organism ? String(t.organism) : undefined,
          target_type: t.target_type ? String(t.target_type) : undefined,
          source_url: `https://www.ebi.ac.uk/chembl/target_report_card/${t.target_chembl_id}/`,
        })
      );

    return {
      success: true,
      source: 'chembl',
      query,
      accessible: true,
      access_note: `Found ${ranked.length} EBI ChEMBL target entries matching "${query}". Retrieving compounds extracts chemical structures only (SMILES & ChEMBL IDs) without experimental leakage.`,
      targets: ranked,
    };
  }

  // PubChem BioAssay search (gene/target symbol + Entrez pcassay search + compound keyword option)
  const hits: QsarDatabaseTargetHit[] = [];
  const seenAids = new Set<string>();

  try {
    const esearchUrl = `https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esearch.fcgi?db=pcassay&term=${encodeURIComponent(
      query
    )}&retmax=20&sort=relevance&retmode=json`;
    const esRes: any = await fetch(esearchUrl, { signal: AbortSignal.timeout(10000) }).then((r) => r.json());
    const aidList: string[] = esRes?.esearchresult?.idlist || [];

    if (aidList.length > 0) {
      const esumUrl = `https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esummary.fcgi?db=pcassay&id=${aidList
        .slice(0, 15)
        .join(',')}&retmode=json`;
      const esum: any = await fetch(esumUrl, { signal: AbortSignal.timeout(10000) }).then((r) => r.json());
      for (const aid of aidList.slice(0, 15)) {
        const rec = esum?.result?.[aid];
        if (!rec || seenAids.has(aid)) continue;
        seenAids.add(aid);
        const name = rec.assayname || rec.subtitle || `PubChem BioAssay AID ${aid}`;
        const sidCount = Number(rec.sidcountall || rec.cidcountall || 0);
        hits.push({
          source: 'pubchem',
          target_id: `AID:${aid}`,
          name: String(name),
          organism: rec.targetname ? String(rec.targetname) : 'PubChem BioAssay',
          target_type: rec.activityoutcome || 'BioAssay Library',
          record_count_hint: Number.isFinite(sidCount) && sidCount > 0 ? sidCount : undefined,
          source_url: `https://pubchem.ncbi.nlm.nih.gov/bioassay/${aid}`,
        });
      }
    }
  } catch {
    // Continue to PubChem gene-symbol fallback
  }

  // Always offer a direct PubChem compound-keyword / class lookup option too if Entrez had sparse hits
  hits.push({
    source: 'pubchem',
    target_id: `COMPOUND_QUERY:${query}`,
    name: `PubChem Compound Search: "${query}"`,
    organism: 'PubChem Compound Registry',
    target_type: 'Compound Keyword / Structure Series',
    source_url: `https://pubchem.ncbi.nlm.nih.gov/#query=${encodeURIComponent(query)}`,
  });

  return {
    success: true,
    source: 'pubchem',
    query,
    accessible: true,
    access_note: `Discovered ${hits.length} PubChem BioAssay / Compound library source(s) for "${query}".`,
    targets: hits,
  };
}

export async function retrieveCompoundsFromDatabase(params: {
  source: CompoundDatabaseSource;
  targetId: string;
  maxCompounds?: number;
  onProgress?: (info: { retrieved: number; targetMax: number; status: string }) => void;
  isCancelled?: () => boolean;
}): Promise<QsarRetrievedCompound[]> {
  const { source, targetId, maxCompounds = 500, onProgress, isCancelled } = params;
  const clampedMax = Math.max(10, Math.min(3000, Math.round(maxCompounds)));

  if (source === 'ochem') {
    throw new Error(
      'OCHEM bulk compound database export requires an authenticated ochem.eu login session. Use ChEMBL or PubChem for open compound retrieval, then run OCHEM prediction models.'
    );
  }

  if (source === 'chembl') {
    const compounds: QsarRetrievedCompound[] = [];
    const seen = new Set<string>();
    const pageLimit = 500;
    let offset = 0;
    let totalCount = Infinity;

    while (compounds.length < clampedMax && offset < totalCount && offset < 6000) {
      if (isCancelled?.()) throw new Error('Database retrieval cancelled.');

      const url = `https://www.ebi.ac.uk/chembl/api/data/activity.json?target_chembl_id=${encodeURIComponent(
        targetId
      )}&limit=${pageLimit}&offset=${offset}`;
      const resp = await fetch(url, { signal: AbortSignal.timeout(20000) });
      if (!resp.ok) {
        if (compounds.length > 0) break;
        throw new Error(`ChEMBL activity retrieval returned HTTP ${resp.status}`);
      }
      const data: any = await resp.json();
      const acts: any[] = Array.isArray(data?.activities) ? data.activities : [];
      if (typeof data?.page_meta?.total_count === 'number') {
        totalCount = data.page_meta.total_count;
      }
      if (acts.length === 0) break;

      for (const act of acts) {
        const smi = String(act?.canonical_smiles || '').trim();
        const molId = String(act?.molecule_chembl_id || '').trim();
        if (!smi || !molId) continue;
        const dedupKey = molId;
        if (seen.has(dedupKey)) continue;
        seen.add(dedupKey);

        const prefName = act.molecule_pref_name ? String(act.molecule_pref_name).trim() : '';
        const name = prefName ? `${prefName} (${molId})` : molId;
        compounds.push({
          smiles: smi,
          name,
          source_id: molId,
          source_db: 'chembl',
        });

        if (compounds.length >= clampedMax) break;
      }

      offset += pageLimit;
      onProgress?.({
        retrieved: compounds.length,
        targetMax: clampedMax,
        status: `Retrieved ${compounds.length} unique compounds from EBI ChEMBL (${targetId})...`,
      });
    }

    if (compounds.length === 0) {
      throw new Error(`No chemical structures with canonical SMILES were found in ChEMBL for ${targetId}.`);
    }
    return compounds;
  }

  // PubChem retrieval
  let cids: string[] = [];

  if (targetId.startsWith('AID:')) {
    const aid = targetId.slice(4).trim();
    onProgress?.({
      retrieved: 0,
      targetMax: clampedMax,
      status: `Querying PubChem BioAssay AID ${aid} compound CIDs...`,
    });

    // Try PUG REST AID CIDs first (handles both InformationList & IdentifierList schemas)
    try {
      const cidsResp = await fetch(`https://pubchem.ncbi.nlm.nih.gov/rest/pug/assay/aid/${aid}/cids/JSON`, {
        signal: AbortSignal.timeout(15000),
      });
      if (cidsResp.ok) {
        const j: any = await cidsResp.json();
        const rawList = j?.InformationList?.Information?.[0]?.CID || j?.IdentifierList?.CID || [];
        cids = rawList.map((x: any) => String(x)).filter(Boolean);
      }
    } catch {
      // Fallback to Entrez elink
    }

    if (cids.length === 0) {
      const elinkUrl = `https://eutils.ncbi.nlm.nih.gov/entrez/eutils/elink.fcgi?dbfrom=pcassay&db=pccompound&id=${encodeURIComponent(
        aid
      )}&retmode=json`;
      const elinkData: any = await fetch(elinkUrl, { signal: AbortSignal.timeout(15000) }).then((r) => r.json());
      const links: any[] = elinkData?.linksets?.[0]?.linksetdbs?.[0]?.links || [];
      cids = links.map((x) => String(x)).filter(Boolean);
    }
  } else if (targetId.startsWith('COMPOUND_QUERY:')) {
    const kw = targetId.slice('COMPOUND_QUERY:'.length).trim();
    const esUrl = `https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esearch.fcgi?db=pccompound&term=${encodeURIComponent(
      kw
    )}&retmax=${clampedMax}&retmode=json`;
    const es: any = await fetch(esUrl, { signal: AbortSignal.timeout(15000) }).then((r) => r.json());
    cids = (es?.esearchresult?.idlist || []).map((x: any) => String(x));
  }

  const uniqueCids = Array.from(new Set(cids)).slice(0, clampedMax);
  if (uniqueCids.length === 0) {
    throw new Error(`No linked PubChem compounds (CIDs) were found for ${targetId}.`);
  }

  const compounds: QsarRetrievedCompound[] = [];
  const chunkSize = 100;
  for (let i = 0; i < uniqueCids.length; i += chunkSize) {
    if (isCancelled?.()) throw new Error('PubChem compound retrieval cancelled.');
    const batch = uniqueCids.slice(i, i + chunkSize);
    const propUrl = `https://pubchem.ncbi.nlm.nih.gov/rest/pug/compound/cid/${batch.join(
      ','
    )}/property/IsomericSMILES,ConnectivitySMILES,Title/JSON`;
    const propResp = await fetch(propUrl, { signal: AbortSignal.timeout(15000) });
    if (propResp.ok) {
      const pJson: any = await propResp.json();
      const props: any[] = pJson?.PropertyTable?.Properties || [];
      for (const row of props) {
        const smi = String(row.IsomericSMILES || row.CanonicalSMILES || row.ConnectivitySMILES || row.SMILES || '').trim();
        if (!smi || !row.CID) continue;
        const cidStr = `CID${row.CID}`;
        const title = row.Title ? `${String(row.Title).trim()} (${cidStr})` : cidStr;
        compounds.push({
          smiles: smi,
          name: title,
          source_id: cidStr,
          source_db: 'pubchem',
        });
      }
    }
    onProgress?.({
      retrieved: compounds.length,
      targetMax: uniqueCids.length,
      status: `Fetched SMILES for ${compounds.length}/${uniqueCids.length} PubChem compounds...`,
    });
  }

  if (compounds.length === 0) {
    throw new Error(`PubChem returned CIDs for ${targetId} but no SMILES structures could be resolved.`);
  }
  return compounds;
}
