import { generationSettings } from './generation.js';
import { draft } from './provider.js';
const settings = generationSettings();
const models =
  process.env.MODELS ||
  (settings.provider === 'openai' ? settings.model : 'gpt-6.1-sol,gpt-6.2-sol');
for (let round = 0; round < Number(process.env.REPEATS ?? 1); round++) {
  for (const model of models
    .split(',')
    .map((m) => m.trim())
    .filter(Boolean)) {
    for (const version of [1, 2, 3]) {
      const record = await draft(version, model);
      if ('error' in record) {
        process.exitCode = 1;
        continue;
      }
      const { measure } = await import('./measure.js');
      await measure(record, false);
    }
  }
}
