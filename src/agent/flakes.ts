import { existsSync, readdirSync } from 'node:fs';
import { knowledge } from './skills.js';
import { readJson } from './store.js';
type Entry = { id: string; title: string; owner: string; project: string; outcome: string };
type Run = {
  date: string;
  environment?: string;
  observations?: Entry[];
  issues?: Omit<Entry, 'project'>[];
};
export function trends(runs: Run[]) {
  const series = new Map<
    string,
    { entry: Entry; environment: string; history: string[]; lastSeen: string }
  >();
  const legacy = new Map<string, { title: string; count: number }>();
  for (const run of runs) {
    const environment = run.environment ?? 'local';
    if (!run.observations)
      for (const issue of run.issues ?? []) {
        const key = JSON.stringify([environment, issue.id]);
        const row = legacy.get(key) ?? { title: issue.title, count: 0 };
        row.count++;
        legacy.set(key, row);
      }
    for (const entry of run.observations ?? []) {
      if (!['unexpected', 'expected', 'flaky'].includes(entry.outcome)) continue;
      const key = JSON.stringify([environment, entry.project, entry.id]);
      const history = series.get(key)?.history ?? [];
      history.push(entry.outcome);
      series.set(key, { entry, environment, history, lastSeen: run.date });
    }
  }
  const findings = [...series.values()]
    .flatMap(({ entry, environment, history, lastSeen }) => {
      const failures = history.filter((o) => o === 'unexpected').length;
      const recoveries = history.filter((o) => o === 'flaky').length;
      if (!failures && !recoveries) return [];
      const transitions = history.filter((o, i) => i > 0 && o !== history[i - 1]).length;
      const signal = recoveries
        ? 'retry recovery'
        : transitions >= 2
          ? 'intermittent'
          : failures === history.length && failures > 1
            ? 'persistent failure'
            : transitions
              ? 'outcome changed'
              : 'single failure';
      return [
        {
          ...entry,
          environment,
          lastSeen,
          executions: history.length,
          failures,
          recoveries,
          transitions,
          signal,
          firstAttemptIssuePercent: Math.round((100 * (failures + recoveries)) / history.length),
        },
      ];
    })
    .sort(
      (a, b) =>
        b.recoveries - a.recoveries || b.transitions - a.transitions || b.failures - a.failures,
    );
  return { runs: runs.length, tracked: series.size, findings, legacyIssues: [...legacy.values()] };
}
export function flakes() {
  const dir = knowledge.history;
  const runs: Run[] = [];
  let unreadable = 0;
  for (const name of (existsSync(dir) ? readdirSync(dir) : [])
    .filter((f) => f.endsWith('.json'))
    .sort()
    .slice(-100)) {
    try {
      runs.push(readJson<Run>(dir + '/' + name));
    } catch {
      unreadable++;
    }
  }
  const result = trends(runs);
  console.log(
    result.tracked,
    'tests across',
    result.runs,
    'runs.',
    result.findings.length,
    'findings',
  );
  for (const f of result.findings.slice(0, 10))
    console.log(f.signal, f.title, f.failures, 'failures', f.recoveries, 'recovered');
  return { ...result, unreadable };
}
