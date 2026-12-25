import { spawnSync } from 'node:child_process';
import { writeFileSync, mkdirSync } from 'node:fs';
import { scenarios, type Scenario } from './schema.js';
import { controls } from './controls.js';
mkdirSync('artifacts/lab', { recursive: true });
export function generate(input: unknown) {
  const cases = scenarios.parse(input);
  writeFileSync(
    'lab/suite.spec.ts',
    "import {register} from './harness.js'\nregister(" + JSON.stringify(cases, null, 2) + ')\n',
  );
  return cases;
}
function child(args: string[], fault = '') {
  return spawnSync(process.execPath, args, {
    encoding: 'utf8',
    timeout: 60000,
    maxBuffer: 8000000,
    env: {
      QUALITY_EVENTS: fault ? undefined : process.env.QUALITY_EVENTS,
      LAB_FAULT: fault,
      PATH: process.env.PATH,
      LANG: 'en_US.UTF-8',
    },
  });
}
type Result = { status: string; error?: { message: string; stack: string } };
type Report = { errors: unknown[]; suites: { specs: { tests: { results: Result[] }[] }[] }[] };
function execute(cases: Scenario[], fault = '') {
  const proc = child(
    ['node_modules/@playwright/test/cli.js', 'test', '-c', 'lab/playwright.config.ts'],
    fault,
  );
  try {
    const data: Report = JSON.parse(proc.stdout);
    const results = data.suites.flatMap((suite) => suite.specs.map((s) => s.tests[0]!.results[0]!));
    const failed = results.filter((r) => r.status === 'failed');
    const valid =
      !data.errors.length &&
      results.length === cases.length &&
      proc.status === (failed.length ? 1 : 0) &&
      results.every(
        (r) =>
          r.status === 'passed' ||
          (r.status === 'failed' &&
            r.error &&
            /Error: (HTTP|BODY) step/.test(r.error.message) &&
            r.error.stack.includes('harness.ts')),
      );
    return {
      valid,
      passed: results.filter((r) => r.status === 'passed').length,
      failures: results.flatMap((r, i) => (r.error ? [{ index: i, error: r.error.message }] : [])),
      errors: data.errors,
    };
  } catch {
    return {
      valid: false,
      passed: 0,
      failures: [],
      errors: [String(proc.error ?? proc.stderr)],
    };
  }
}
export function evaluate(input: unknown) {
  const cases = generate(input);
  const compile = child(['node_modules/typescript/bin/tsc', '-p', 'lab']);
  if (compile.status !== 0) return { compiled: false, error: compile.stdout + compile.stderr };
  const baseline = execute(cases);
  const probes =
    process.env.LAB_PROBES === '1' && baseline.valid && baseline.passed === cases.length
      ? ['wrong-count', 'wrong-price', 'stale-status'].map((fault) => {
          const observed = execute(cases, fault);
          return {
            fault,
            detected: observed.valid ? observed.failures.length > 0 : null,
            tests: observed.failures.map((r) => r.index),
          };
        })
      : undefined;
  return { compiled: true, baseline, probes };
}
if (process.argv[2] === 'controls') {
  const result = evaluate(controls);
  writeFileSync('artifacts/lab/controls.json', JSON.stringify(result, null, 2));
  console.log(result);
  if (
    !result.baseline?.valid ||
    result.baseline.passed !== controls.length ||
    result.probes?.some((p) => !p.detected)
  )
    process.exitCode = 1;
}
