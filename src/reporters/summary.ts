import { afterRun } from '../agent/failures.js';
import { relative } from 'node:path';
import type { Reporter, FullResult, Suite, FullConfig } from '@playwright/test/reporter';
import { mkdir, writeFile, readFile } from 'node:fs/promises';
import { stripVTControlCharacters } from 'node:util';
import { randomUUID } from 'node:crypto';
import { metrics, quarantine, redact } from './quality.js';
export default class SummaryReporter implements Reporter {
  private config!: FullConfig;
  private suite!: Suite;
  onBegin(config: FullConfig, suite: Suite) {
    this.config = config;
    this.suite = suite;
  }
  async onEnd(result: FullResult) {
    try {
      const exceptions = quarantine.parse(
        JSON.parse(await readFile('config/quarantine.json', 'utf8')),
      );
      const tests = this.suite.allTests().map((test) => {
        const attempts = test.results.map((r) => ({
          status: r.status,
          durationMs: r.duration,
          errors: r.errors.map((e) =>
            redact(stripVTControlCharacters(e.message ?? '')).slice(0, 3000),
          ),
        }));
        const last = attempts.at(-1);
        const ticket = exceptions.find((e) => e.id === test.id);
        const errors = attempts.flatMap((a) => a.errors);
        const critical = test.tags.some((tag) => ['@critical', '@smoke'].includes(tag));
        return {
          id: test.id,
          file: relative(process.cwd(), test.location.file),
          attachments: test.results.flatMap((r) =>
            r.attachments.flatMap((a) => (a.path ? [relative(process.cwd(), a.path)] : [])),
          ),
          title: redact(test.titlePath().join(' > ')),
          requirement: test.annotations.find((a) => a.type === 'requirement')?.description,
          project: test.parent.project()?.name ?? '',
          owner:
            ticket?.owner ?? test.annotations.find((a) => a.type === 'owner')?.description ?? 'QA',
          critical,
          quarantined: !!ticket,
          issue: ticket?.issue,
          status: last?.status ?? 'skipped',
          expectedStatus: test.expectedStatus,
          outcome: test.outcome(),
          durationMs: attempts.reduce((n, a) => n + a.durationMs, 0),
          category: !errors.length
            ? null
            : /timeout/i.test(errors.join())
              ? 'timeout'
              : /ECONN|net::|browserType.launch/.test(errors.join())
                ? 'infrastructure'
                : 'assertion or runtime',
          errors,
          attempts,
        };
      });
      const stats = metrics(tests);
      const status = stats.blocked && process.env.CI ? 'failed' : result.status;
      const date = new Date().toISOString();
      const run = {
        date,
        status,
        durationMs: result.duration,
        stats,
        revision: process.env.GITHUB_SHA,
        projects: [...new Set(tests.map((t) => t.project))].join(', '),
        environment: process.env.TEST_ENV ?? 'local',
        shard: this.config.shard?.current,
      };
      await mkdir('artifacts/history', { recursive: true });
      await writeFile('artifacts/summary.json', JSON.stringify({ ...run, tests }, null, 2));
      await writeFile(
        'artifacts/history/' + Date.now() + '-' + randomUUID() + '.json',
        JSON.stringify({
          ...run,
          observations: tests.map(({ id, title, project, owner, outcome }) => ({
            id,
            title,
            project,
            owner,
            outcome,
          })),
          issues: tests
            .filter((t) => ['unexpected', 'flaky'].includes(t.outcome))
            .map(({ id, title, owner, outcome, category }) => ({
              id,
              title,
              owner,
              outcome,
              category,
            })),
        }),
      );
      await afterRun({ ...run, tests });
      if (status === 'failed') return { status: 'failed' as const };
    } catch (error) {
      console.error(error);
      return { status: 'failed' as const };
    }
  }
}
