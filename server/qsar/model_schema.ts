import type {
  QsarClassificationMetrics,
  QsarDatasetCurationSummary,
  QsarEndpointCategory,
  QsarModelMetadata,
  QsarRegressionMetrics,
} from './types.ts';
import type { NeighborRef, TrainedLogisticModel, TrainedRidgeModel } from './ml_core.ts';

export interface SerializedQsarModel {
  metadata: QsarModelMetadata;
  blendAlphaReg: number;   // Weight of Ridge vs Tanimoto-kNN (e.g. 0.7)
  blendAlphaClf: number;   // Weight of Logistic vs Tanimoto-kNN (e.g. 0.7)
  fullRidge: TrainedRidgeModel;
  foldRidges: TrainedRidgeModel[];
  fullLogistic: TrainedLogisticModel;
  foldLogistics: TrainedLogisticModel[];
  neighborRefs: NeighborRef[];
}

export interface QsarEndpointSpec {
  id: string;
  name: string;
  targetName: string;
  targetId: string;
  category: QsarEndpointCategory;
  sourceType: 'moleculenet_bace' | 'chembl';
  chemblTargetId?: string;
  chemblStandardType?: 'IC50' | 'Ki' | 'EC50' | 'Kd' | 'MIC';
  chemblStandardUnits?: string;
  regressionEndpoint: string;
  regressionUnits: string;
  derivedEndpoint: string;
  derivedUnits: string;
  classificationEndpoint: string;
  activityThresholdLabel: string;
  activityThresholdValue: number;
  maxPages: number;
  limitations: string;
}

export function buildModelCatalogEntry(model: SerializedQsarModel): QsarModelMetadata {
  return model.metadata;
}

export type {
  QsarClassificationMetrics,
  QsarDatasetCurationSummary,
  QsarEndpointCategory,
  QsarModelMetadata,
  QsarRegressionMetrics,
};
