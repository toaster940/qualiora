import { appendFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import type { FullConfig, Suite, TestCase, TestResult } from '@playwright/test/reporter';

export function publish(event: object) {
  const path = process.env.QUALITY_EVENTS;
  if (!path) return;
  const line = JSON.stringify({ ...event, at: Date.now() });
  if (path === 'docker') console.log('::quality::' + line);
  else appendFileSync(path, line + '\n');
}
export default class LiveReporter {
  private batch = randomUUID();
  onBegin(_: FullConfig, suite: Suite) {
    publish({ total: suite.allTests().length });
  }
  onTestBegin(test: TestCase) {
    this.send(test);
  }
  onTestEnd(test: TestCase, result: TestResult) {
    this.send(test, result);
  }
  private send(test: TestCase, result?: TestResult) {
    const status = !result
      ? 'running'
      : result.status === 'skipped'
        ? 'skipped'
        : result.status === test.expectedStatus
          ? 'passed'
          : 'failed';
    publish({
      id: this.batch + test.id,
      name: test.title,
      project: test.parent.project()?.name || 'Playwright',
      status,
      duration: result?.duration,
      error: result?.error?.message?.slice(0, 1800),
      retry: result?.retry,
    });
  }
}
