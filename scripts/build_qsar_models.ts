import path from 'path';
import fs from 'fs';
import { ENDPOINT_SPECS, trainAndSerializeEndpoint } from '../server/qsar/qsar_trainer.ts';
import { buildModelCatalogEntry, type SerializedQsarModel } from '../server/qsar/model_schema.ts';

async function main() {
  const outDir = path.resolve('server/qsar_models');
  const force = process.argv.includes('--force');
  console.log(`Building curated QSAR model artifacts in ${outDir}...`);

  const catalog = [];
  for (const spec of ENDPOINT_SPECS) {
    const modelFile = path.join(outDir, `${spec.id}.json`);
    if (!force && fs.existsSync(modelFile)) {
      const existing = JSON.parse(fs.readFileSync(modelFile, 'utf-8')) as SerializedQsarModel;
      catalog.push(buildModelCatalogEntry(existing));
      console.log(`[QSAR Trainer] Reusing cached artifact ${spec.id}.json`);
    } else {
      const model = await trainAndSerializeEndpoint(spec, outDir);
      catalog.push(buildModelCatalogEntry(model));
    }
  }

  fs.writeFileSync(path.join(outDir, 'registry.json'), JSON.stringify(catalog, null, 2), 'utf-8');
  console.log(`\nSuccessfully built and persisted ${catalog.length} QSAR models.`);
  for (const m of catalog) {
    console.log(
      ` - ${m.id}: n=${m.dataset_curation.curated_compounds} | CV R2=${m.cv_regression.r2} RMSE=${m.cv_regression.rmse} AUC=${m.cv_classification.roc_auc} | ExtTest R2=${m.test_regression.r2} RMSE=${m.test_regression.rmse} AUC=${m.test_classification.roc_auc}`
    );
  }
}

main().catch((err) => {
  console.error('QSAR model build failed:', err);
  process.exit(1);
});
