import {
  readFileSync,
  existsSync,
  readdirSync,
  mkdirSync,
  writeFileSync,
  statSync,
  realpathSync,
} from 'node:fs';
import { resolve, sep } from 'node:path';
import { stripVTControlCharacters } from 'node:util';
import { skillIds, skill } from '../agent/skills.js';
import { redact } from '../reporters/quality.js';
export const dir = resolve('artifacts/dashboard');
mkdirSync(dir, { recursive: true });
export type Item = {
  id: string;
  name: string;
  project: string;
  status: string;
  at: number;
  duration?: number;
  error?: string;
  retry?: number;
};
import type { Stage } from '../agent/pipeline.js';
export type Run = {
  stages?: Stage[];
  id: string;
  action: string;
  title: string;
  started: number;
  ended?: number;
  status: string;
  total: number;
  tests: Item[];
  lines: string[];
  reports: string[];
  exit?: number | null;
};
export function clean(text: string) {
  return redact(stripVTControlCharacters(text)).slice(0, 2400);
}
export function add(run: Run, item: Item) {
  const index = run.tests.findIndex((t) => t.id === item.id);
  const previous = run.tests[index];
  if (item.error) item.error = clean(item.error);
  item.name = clean(item.name);
  if (previous && item.duration === undefined) item.duration = item.at - previous.at;
  if (index < 0) run.tests.push(item);
  else run.tests[index] = item;
}
type PW = {
  suites?: PW[];
  specs?: {
    title: string;
    tests: {
      projectName: string;
      status: string;
      results: { startTime: string; duration: number; error?: { message?: string } }[];
    }[];
  }[];
};
function imported() {
  if (!existsSync('artifacts/results.json')) return;
  const data = JSON.parse(readFileSync('artifacts/results.json', 'utf8'));
  const started = Date.parse(data.stats.startTime);
  const tests: Item[] = [];
  function visit(s: PW) {
    for (const spec of s.specs ?? [])
      for (const t of spec.tests) {
        const last = t.results.at(-1);
        if (!last) continue;
        tests.push({
          id: String(tests.length),
          name: clean(spec.title),
          project: t.projectName,
          status:
            t.status === 'unexpected' ? 'failed' : t.status === 'skipped' ? 'skipped' : 'passed',
          at: Date.parse(last.startTime) + last.duration,
          duration: last.duration,
          error: clean(last.error?.message ?? ''),
          retry: t.results.length - 1,
        });
      }
    s.suites?.forEach(visit);
  }
  visit(data);
  if (!tests.length) return;
  tests.sort((a, b) => a.at - b.at);
  const multi = new Set(tests.map((t) => t.project)).size > 3;
  const run: Run = {
    id: 'import-' + started,
    title: multi ? 'Cross-browser regression' : 'Playwright results',
    action: multi ? 'matrix' : 'test',
    started,
    ended: started + data.stats.duration,
    status: data.stats.unexpected || data.errors?.length ? 'failed' : 'passed',
    tests,
    total: tests.length,
    lines: [],
    reports: [],
  };
  return run;
}
export function save(run: Run) {
  writeFileSync(resolve(dir, run.id + '.json'), JSON.stringify(run));
}
export function recent() {
  const runs: Run[] = [];
  for (const file of readdirSync(dir)
    .filter((n) => /^(import-)?\d+\.json$/.test(n))
    .sort((a, b) => parseInt(b.replace('import-', '')) - parseInt(a.replace('import-', '')))
    .slice(0, 30)) {
    try {
      runs.push(JSON.parse(readFileSync(resolve(dir, file), 'utf8')));
    } catch {
      console.warn('Unreadable run', file);
    }
  }
  if (!runs.length) {
    try {
      const first = imported();
      if (first) {
        runs.push(first);
        save(first);
      }
    } catch {
      console.warn('No completed Playwright JSON to import');
    }
  }
  return runs;
}
export function reportPaths() {
  const files: Record<string, string> = {
    'Last unexpected failures': 'artifacts/agents/last-failure.json',
    'Jira defect import': 'artifacts/agents/defects.csv',
    'New UI discovery': 'artifacts/agents/discovery.json',
    'Reviewed UI results': 'artifacts/agents/ui-results.json',
    Playwright: 'playwright-report/index.html',
    Cucumber: 'artifacts/cucumber/report.html',
    'Quality history': 'artifacts/quality.html',
    'React components': 'artifacts/component-report/index.html',
    Booking: 'artifacts/qa/report/index.html',
    'Scenario review': 'artifacts/lab/review.html',
    'Agent events': 'artifacts/agent-run.json',
    'Evaluation controls': 'artifacts/lab/controls.json',
    JUnit: 'artifacts/junit.xml',
    'Results JSON': 'artifacts/results.json',
    'Dependency inventory': 'artifacts/sbom.json',
  };
  for (const id of skillIds) files[skill(id).title] = 'artifacts/agents/' + id + '.json';
  for (const key of ['load', 'stress', 'spike', 'soak'])
    files['Performance · ' + key] = 'artifacts/performance/' + key + '.json';
  const containers = readdirSync('artifacts')
    .filter((n) => /^qualiora-(api|smoke|ui|regression|bdd)-\d+-[a-f0-9]{8}$/.test(n))
    .sort((a, b) => Number(b.split('-')[2]) - Number(a.split('-')[2]))
    .slice(0, 20);
  for (const folder of containers) {
    const [, suite, stamp] = folder.split('-');
    const root = 'artifacts/' + folder + '/';
    const label = 'Docker · ' + suite + ' · ' + stamp;
    files[label] = root + (suite === 'bdd' ? 'cucumber/report.html' : 'report/index.html');
    files[label + ' · Summary'] = root + 'summary.json';
    files[label + ' · Failures'] = root + 'agents/failures.json';
  }
  const docker = readdirSync('artifacts')
    .filter((n) => /^qa-\d+-\d+$/.test(n) && existsSync('artifacts/' + n + '/report/index.html'))
    .sort()
    .at(-1);
  if (docker) files['PostgreSQL'] = 'artifacts/' + docker + '/report/index.html';
  for (const file of labFiles('result').slice(0, 20))
    files['Evaluation · ' + file.split('.')[0]] = 'artifacts/lab/' + file;
  return Object.entries(files).flatMap(([name, path]) => {
    if (!existsSync(path) || realpathSync(path) !== resolve(path)) return [];
    const stat = statSync(path);
    return [{ name, path, updated: stat.mtimeMs, size: stat.size }];
  });
}
export function labFiles(kind: string) {
  if (!existsSync('artifacts/lab')) return [];
  return readdirSync('artifacts/lab')
    .filter(
      (n) =>
        /^[\w-]+\.(draft|result)\.json$/.test(n) &&
        n.endsWith('.' + kind + '.json') &&
        realpathSync('artifacts/lab/' + n) === resolve('artifacts/lab') + sep + n,
    )
    .sort(
      (a, b) => statSync('artifacts/lab/' + b).mtimeMs - statSync('artifacts/lab/' + a).mtimeMs,
    );
}
