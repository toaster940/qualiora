import { afterRun } from '../src/agent/failures.js';
import { writeFileSync } from 'node:fs';
import { evaluate } from './run.js';
import { coverage, tasks, missingParams } from './golden.js';
import { scenarios, type Scenario } from './schema.js';
export async function measure(
  record: {
    cases: Scenario[];
    model: string;
    usage?: { input_tokens: number; output_tokens: number };
    version: number;
    proposed: number;
  },
  reviewed: boolean,
) {
  const cases = scenarios.parse(record.cases);
  const result = evaluate(cases);
  const covered =
    result.baseline?.valid && result.baseline.passed === cases.length ? coverage(cases) : null;
  const input = Number(process.env.INPUT_USD_PER_MILLION);
  const output = Number(process.env.OUTPUT_USD_PER_MILLION);
  const costUSD =
    record.usage && Number.isFinite(input) && Number.isFinite(output) && input >= 0 && output >= 0
      ? (record.usage.input_tokens * input + record.usage.output_tokens * output) / 1e6
      : null;
  const row = {
    ...record,
    ...result,
    costUSD,
    datasetVersion: 1,
    reviewed,
    acceptance: reviewed ? cases.length / record.proposed : null,
    covered,
    missingParams: covered ? missingParams(cases) : null,
    requirements: tasks.length,
  };
  writeFileSync('artifacts/lab/' + Date.now() + '.result.json', JSON.stringify(row, null, 2));
  console.log(
    record.model,
    record.version,
    result.baseline?.passed,
    '/',
    cases.length,
    covered,
    'Missing query parameters',
    row.missingParams,
  );
  if (!covered) {
    process.exitCode = 1;
    const failures = result.baseline?.failures.map((f) => ({
      title: cases[f.index]!.title,
      project: 'listings',
      errors: [f.error],
      status: 'failed',
    }));
    await afterRun({
      status: 'failed',
      date: new Date().toISOString(),
      tests: failures?.length
        ? failures
        : [
            {
              title: 'Listings baseline',
              project: 'listings',
              status: 'failed',
              errors: [result.error ?? JSON.stringify(result.baseline?.errors)],
            },
          ],
    });
  }
}
