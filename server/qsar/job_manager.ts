/**
 * Asynchronous Background Job Manager for High-Throughput QSAR & DB Screening
 * Supports multi-thousand compound retrieval (ChEMBL / PubChem) + chunked RDKit/ML screening
 * + asynchronous OCHEM metaserver batch polling without blocking HTTP connections.
 */

import crypto from 'crypto';
import { retrieveCompoundsFromDatabase } from './db_retriever.ts';
import { runQsarBatchAnalysis, type ParsedInputItem } from './qsar_engine.ts';
import type { CompoundDatabaseSource, QsarScreeningJobStatus } from './types.ts';

interface InternalJobRecord extends QsarScreeningJobStatus {
  cancelled: boolean;
  createdAtMs: number;
}

const jobs = new Map<string, InternalJobRecord>();
const MAX_STORED_JOBS = 20;
const JOB_TTL_MS = 1000 * 60 * 30;

function pruneOldJobs() {
  const now = Date.now();
  for (const [id, rec] of jobs.entries()) {
    if (now - rec.createdAtMs > JOB_TTL_MS) {
      jobs.delete(id);
    }
  }
  if (jobs.size > MAX_STORED_JOBS) {
    const ordered = Array.from(jobs.values()).sort((a, b) => a.createdAtMs - b.createdAtMs);
    for (let i = 0; i < ordered.length - MAX_STORED_JOBS; i++) {
      jobs.delete(ordered[i].job_id);
    }
  }
}

export interface StartScreeningJobParams {
  text?: string;
  csvText?: string;
  smiles?: string;
  name?: string;
  selectedModelIds?: string[];
  includeChemblLookup?: boolean;
  dbSource?: CompoundDatabaseSource;
  dbTargetId?: string;
  dbTargetLabel?: string;
  dbMaxCompounds?: number;
  maxOchemCompounds?: number;
}

export function startScreeningJob(params: StartScreeningJobParams): QsarScreeningJobStatus {
  pruneOldJobs();
  const jobId = `qsar_${crypto.randomBytes(6).toString('hex')}`;
  const nowIso = new Date().toISOString();

  const record: InternalJobRecord = {
    job_id: jobId,
    status: params.dbSource ? 'retrieving_db' : 'queued',
    stage_label: params.dbSource
      ? `Connecting to ${params.dbSource.toUpperCase()} target ${params.dbTargetId}...`
      : 'Initializing QSAR screening pipeline...',
    processed: 0,
    total: params.dbMaxCompounds || 1,
    percent: 2,
    started_at: nowIso,
    updated_at: nowIso,
    cancelled: false,
    createdAtMs: Date.now(),
  };

  jobs.set(jobId, record);

  // Run asynchronous worker on next tick
  setImmediate(async () => {
    try {
      let dbItems: ParsedInputItem[] | undefined;

      if (params.dbSource && params.dbTargetId) {
        record.status = 'retrieving_db';
        record.stage_label = `Retrieving compounds from ${params.dbSource.toUpperCase()} (${params.dbTargetId})...`;
        record.updated_at = new Date().toISOString();

        const retrieved = await retrieveCompoundsFromDatabase({
          source: params.dbSource,
          targetId: params.dbTargetId,
          maxCompounds: params.dbMaxCompounds ?? 500,
          isCancelled: () => record.cancelled,
          onProgress: ({ retrieved: count, targetMax, status }) => {
            record.processed = count;
            record.total = targetMax;
            record.percent = Math.min(35, Math.max(5, Math.round((count / Math.max(1, targetMax)) * 35)));
            record.stage_label = status;
            record.updated_at = new Date().toISOString();
          },
        });

        dbItems = retrieved.map((c, idx) => ({
          rowIndex: idx + 1,
          smiles: c.smiles,
          name: c.name,
        }));
      }

      const progressBase = params.dbSource ? 35 : 0;
      const result = await runQsarBatchAnalysis({
        text: params.text,
        csvText: params.csvText,
        smiles: params.smiles,
        name: params.name,
        items: dbItems,
        selectedModelIds: params.selectedModelIds,
        includeChemblLookup: params.includeChemblLookup,
        maxBatchLimit: 3000,
        maxOchemCompounds: params.maxOchemCompounds ?? 400,
        sourceDatabase: params.dbSource ? params.dbSource.toUpperCase() : undefined,
        sourceTargetLabel: params.dbTargetLabel || params.dbTargetId,
        isCancelled: () => record.cancelled,
        onProgress: ({ stage, processed, total, stageLabel, ochemDetail }) => {
          record.status = stage;
          record.processed = processed;
          record.total = total;
          record.stage_label = stageLabel;
          record.ochem_detail = ochemDetail;
          if (stage === 'standardizing_local') {
            record.percent = Math.min(82, progressBase + Math.round((processed / Math.max(1, total)) * (82 - progressBase)));
          } else {
            record.percent = Math.min(98, 82 + Math.round((processed / Math.max(1, total)) * 16));
          }
          record.updated_at = new Date().toISOString();
        },
      });

      if (record.cancelled) {
        record.status = 'cancelled';
        record.stage_label = 'Screening cancelled.';
        record.updated_at = new Date().toISOString();
        return;
      }

      record.status = 'completed';
      record.percent = 100;
      record.processed = result.summary.total_submitted;
      record.total = result.summary.total_submitted;
      record.stage_label = `Completed screening ${result.summary.valid_structures} valid structures across ${result.summary.models_executed} models.`;
      record.result = result;
      record.updated_at = new Date().toISOString();
    } catch (err: any) {
      if (record.cancelled) {
        record.status = 'cancelled';
        record.stage_label = 'Screening cancelled.';
      } else {
        const msg = err?.message || 'Screening job failed.';
        record.status = 'failed';
        record.error = msg;
        record.stage_label = msg;
      }
      record.updated_at = new Date().toISOString();
    }
  });

  const { cancelled: _c, createdAtMs: _m, ...publicStatus } = record;
  return publicStatus;
}

export function getScreeningJobStatus(jobId: string): QsarScreeningJobStatus | null {
  const rec = jobs.get(jobId);
  if (!rec) return null;
  const { cancelled: _c, createdAtMs: _m, ...publicStatus } = rec;
  return publicStatus;
}

export function cancelScreeningJob(jobId: string): boolean {
  const rec = jobs.get(jobId);
  if (!rec) return false;
  rec.cancelled = true;
  if (rec.status !== 'completed' && rec.status !== 'failed') {
    rec.status = 'cancelled';
    rec.stage_label = 'Cancelling screening job...';
    rec.updated_at = new Date().toISOString();
  }
  return true;
}
