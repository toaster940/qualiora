import { createReview, promote } from './review.js';
import { readdirSync, readFileSync } from 'node:fs';
import { generate } from './run.js';
import { measure } from './measure.js';
const [action, file] = process.argv.slice(2);
const read = (path: string) => JSON.parse(readFileSync(path, 'utf8'));
if (action === 'review') createReview(file);
else if (action === 'report') {
  const dir = 'artifacts/lab/';
  const rows = readdirSync(dir)
    .filter((f) => f.endsWith('.result.json'))
    .sort()
    .map((f) => {
      const r = read(dir + f);
      return {
        model: r.model,
        detected: r.probes?.filter((p: { detected: boolean }) => p.detected).length ?? '—',
        missed: r.probes?.filter((p: { detected: boolean }) => p.detected === false).length ?? '—',
        costUSD: r.costUSD ?? '—',
        promptId: r.promptId?.slice(0, 8) ?? '—',
        prompt: 'V' + r.version,
        source: r.reviewed ? 'review' : 'raw',
        outcome: r.error
          ? r.compiled === false
            ? 'compile failed'
            : 'generation failed'
          : !r.baseline?.valid
            ? 'invalid baseline'
            : r.baseline.passed !== r.cases.length
              ? 'baseline failed'
              : 'healthy',
        compile: r.compiled ?? '—',
        tests: r.cases?.length ?? 0,
        baseline: r.baseline ? r.baseline.passed + '/' + r.cases.length : '—',
        missingParams: r.missingParams ? r.missingParams.join(', ') || 'none' : '—',
        coverage: r.covered ? r.covered.length + '/' + r.requirements : '—',
        ms: r.ms,
        tokens: r.usage ? r.usage.input_tokens + r.usage.output_tokens : '—',
        acceptance: r.acceptance ?? '—',
        file: f,
      };
    });
  console.table(rows);
} else {
  if (!file) throw Error('Supply a reviewed draft path after --');
  const record = promote(read(file));
  if (action === 'generate') generate(record.cases);
  else if (action === 'execute') await measure(record, true);
  else throw Error('Unknown action');
}
