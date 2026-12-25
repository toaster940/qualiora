import { redact } from '../reporters/quality.js';
import OpenAI from 'openai';
import { apiErrorMessage } from './api-error.js';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { publish } from '../../qa/live.js';
import { save, latest } from './store.js';
import { skill, type Skill } from './skills.js';
import { importContract } from './contracts.js';
import { plan } from './coverage.js';
import { explore } from './explore.js';
import { repairs } from './heal.js';
import { investigate, summary, type Summary } from './failures.js';
import { flakes } from './flakes.js';
import { traceReport } from './trace.js';
import { env } from '../config/env.js';
export type Stage = {
  id: string;
  title: string;
  status: 'running' | 'passed' | 'failed' | 'skipped';
  detail?: string;
};
type Outcome = string | { skipped: string };
type Task = { id: Skill | 'execution'; run: () => Promise<Outcome> | Outcome };
export async function coordinate(tasks: Task[], emit: (stage: Stage) => void) {
  const stages: Stage[] = [];
  for (const task of tasks) {
    const stage: Stage = {
      id: task.id,
      title: task.id === 'execution' ? 'Test evidence' : skill(task.id).title,
      status: 'running',
    };
    emit({ ...stage });
    try {
      const outcome = await task.run();
      stage.detail = typeof outcome === 'string' ? outcome : outcome.skipped;
      stage.status = typeof outcome === 'string' ? 'passed' : 'skipped';
    } catch (e) {
      stage.status = 'failed';
      stage.detail =
        e instanceof OpenAI.APIError
          ? apiErrorMessage(e)
          : e instanceof Error
            ? redact(e.message).slice(0, 180)
            : 'Stage failed';
    }
    stages.push(stage);
    emit({ ...stage });
  }
  return stages;
}
export async function pipeline(input: {
  suite?: 'api' | 'smoke' | 'latest';
  draft?: string;
  live?: boolean;
  ai?: boolean;
}) {
  if (env.TEST_ENV !== 'local') throw Error('Use the local test environment for the pipeline');
  const suite = input.suite ?? 'api';
  let data: Summary | undefined;
  let exit: number | null = 0;
  const evidence = () => {
    if (!data) throw Error('Missing test evidence');
    return data;
  };
  const stages = await coordinate(
    [
      {
        id: 'contract',
        run: async () => {
          const report = await importContract({});
          save('contract', report);
          return report.operations.length + ' operations';
        },
      },
      {
        id: 'coverage',
        run: async () => {
          const report = await plan({ draft: input.draft, live: input.live });
          save('coverage', report);
          return (
            report.after.matched.length +
            ' covered · ' +
            report.after.missing.length +
            ' gaps · review pending'
          );
        },
      },
      {
        id: 'heal',
        run: async () => {
          const report = await repairs();
          save('heal', report);
          return report.message
            ? { skipped: report.message }
            : report.changes.length + ' proposals';
        },
      },
      {
        id: 'explore',
        run: async () => {
          const draft = await explore();
          const existing = latest<typeof draft>('explore');
          if (existing && existing.id !== draft.id) {
            save('discovery', draft);
            return draft.tests.length + ' checks · current draft preserved';
          }
          save('explore', draft);
          return draft.tests.length + ' checks · review pending';
        },
      },
      {
        id: 'execution',
        run: async () => {
          if (suite !== 'latest') {
            const started = Date.now();
            const child = spawn(
              process.execPath,
              [
                'node_modules/@playwright/test/cli.js',
                'test',
                ...(suite === 'api' ? ['--project=api'] : ['--grep', '@smoke']),
              ],
              { stdio: 'inherit', env: { ...process.env, ORBIT_AUTO_AI: '0', OPENAI_API_KEY: '' } },
            );
            [exit] = (await once(child, 'exit')) as [number | null];
            const fresh = summary();
            if (!fresh.date || !(Date.parse(fresh.date) >= started))
              throw Error('No new test summary produced');
            data = fresh;
          } else data = summary();
          if (exit !== 0 || data.status !== 'passed')
            throw Error('Suite ' + data.status + ' · ' + data.tests.length + ' tests');
          return data.tests.length + ' tests · ' + suite;
        },
      },
      {
        id: 'failures',
        run: async () => {
          const report = await investigate(evidence(), input.ai);
          save('failures', report);
          return report.failures.length + ' unexpected failures';
        },
      },
      {
        id: 'flakes',
        run: () => {
          const report = flakes();
          save('flakes', report);
          return report.findings.length + (report.findings.length === 1 ? ' finding' : ' findings');
        },
      },
      {
        id: 'trace',
        run: () => {
          const report = traceReport(undefined, evidence());
          save('trace', report);
          return report.defects.length + ' defects to review';
        },
      },
    ],
    (stage) => {
      publish({ stage });
      console.log(stage.title, stage.status, stage.detail ?? '');
    },
  );
  const failed = stages.some((s) => s.status === 'failed');
  if (failed) process.exitCode = 1;
  return { date: new Date().toISOString(), suite, status: failed ? 'failed' : 'passed', stages };
}
