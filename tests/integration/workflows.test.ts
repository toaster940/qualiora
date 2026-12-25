import { test } from 'node:test';
import assert from 'node:assert/strict';
import { skill, skillIds, listingsContext } from '../../src/agent/skills.js';
import { analyse } from '../../src/agent/contracts.js';
import { fill } from '../../src/agent/coverage.js';
import { diagnose } from '../../src/agent/failures.js';
import { discover, uiDraft, reviewed } from '../../src/agent/explore.js';
import { propose } from '../../src/agent/heal.js';
import { digest } from '../../src/agent/store.js';
import { trends } from '../../src/agent/flakes.js';
import { trace, defectCsv } from '../../src/agent/trace.js';
import { coordinate } from '../../src/agent/pipeline.js';
import { investigate } from '../../src/agent/failures.js';
import { supplement } from '../../lab/provider.js';

test('the skill catalog and versioned contract context are complete', () => {
  assert.equal(new Set(skillIds).size, 9);
  for (const id of skillIds) assert.ok(skill(id).instructions.length > 50);
  assert.equal(listingsContext(1).length, 2);
  assert.equal(listingsContext().length, 4);
  assert.throws(() => listingsContext(0));
  assert.ok(JSON.parse(listingsContext().at(-1)!).paths['/v1/listings']);
});

test('OpenAPI import compares changed, added and removed operations and rejects empty contracts', () => {
  const base = analyse(listingsContext().at(-1)!);
  assert.equal(base.operations.length, 3);
  const next = analyse(
    'swagger: "2.0"\ninfo: {title: demo, version: "2"}\npaths:\n  /v1/listings:\n    get:\n      responses: {"201": {description: created}}',
    base.operations,
  );
  assert.equal(next.plan[0]?.change, 'changed');
  assert.equal(next.removed.length, 2);
  assert.throws(() => analyse('paths: {}'));
});

test('coverage feedback is bounded, deduplicated and preserves original steps', async () => {
  const result = await fill([]);
  assert.equal(result.after.matched.length, 8);
  assert.deepEqual(result.after.unused, []);
  const seed = result.cases.slice(0, 1);
  const stalled = await fill(seed, async (context) => {
    assert.match(context, /Missing listing/);
    return seed;
  });
  assert.deepEqual(stalled.cases, seed);
  assert.equal(stalled.rounds, 1);
  const complete = await fill(seed, async () => result.cases);
  assert.deepEqual(complete.cases, result.cases);
});

test('failure evidence preserves expected and received values and excludes secrets and expected failures', () => {
  const sample = {
    title: 'Delete',
    project: 'chromium',
    status: 'failed',
    errors: ['Expected: 7\nReceived: 0\nTimeout: 5000ms\ntoken=supersecret'],
  };
  const result = diagnose({
    status: 'failed',
    tests: [sample, { ...sample, outcome: 'expected' }],
  });
  assert.equal(result.length, 1);
  assert.equal(result[0]?.expected, '7');
  assert.equal(result[0]?.received, '0');
  assert.doesNotMatch(JSON.stringify(result), /supersecret/);
});

test('UI draft ignores duplicate names, validates local routes and requires bound approval', () => {
  const cases = discover('/', '- button "Start"\n- button "Start"\n- link "Open"');
  assert.equal(cases.length, 1);
  assert.match(uiDraft(cases).code, /toBeVisible/);
  assert.throws(() => reviewed('stale', 'reviewer'));
  assert.throws(() => uiDraft([]));
});

test('repairs require a failure and refuse ambiguous targets, changed roles and existing controls', () => {
  const original = { route: '/', role: 'button', name: 'Save card details' } as const;
  const change = { ...original, name: 'Save payment details' };
  const suggest = (visible: (typeof change)[]) => propose([original], [digest(original)], visible);
  assert.equal(suggest([change]).length, 1);
  assert.equal(suggest([change, { ...change, name: 'Save address details' }]).length, 0);
  assert.equal(suggest([original, change]).length, 0);
  assert.equal(propose([original], [], [change]).length, 0);
  assert.equal(propose([original], [digest(original)], [{ ...change, role: 'link' }]).length, 0);
});

test('flake history isolates environments and distinguishes retries, transitions and incomplete history', () => {
  const row = { id: 'id', title: 'task', owner: 'QA', project: 'api', outcome: 'unexpected' };
  const runs = ['expected', 'unexpected', 'skipped', 'expected'].map((outcome) => ({
    date: 'now',
    observations: [{ ...row, outcome }],
  }));
  const r = trends([
    ...runs,
    { date: 'now', environment: 'qa', observations: [{ ...row, outcome: 'flaky' }] },
    { date: 'old', issues: [row] },
  ]);
  assert.equal(r.tracked, 2);
  assert.equal(r.legacyIssues[0]?.count, 1);
  assert.equal(r.findings[0]?.signal, 'retry recovery');
  assert.equal(r.findings[1]?.signal, 'intermittent');
  assert.equal(r.findings[1]?.executions, 3);
});

test('traceability exposes unmapped evidence and prepares one safe import per unlinked failure', () => {
  const test = {
    title: 'broken',
    project: 'api',
    status: 'failed',
    requirement: '=danger',
    errors: ['token=private'],
  };
  const report = trace(
    {
      status: 'failed',
      tests: [test, test, { ...test, title: 'existing', requirement: undefined, issue: 'QA-123' }],
    },
    [
      { id: '=danger', owner: 'QA', title: 'Sample' },
      { id: 'unknown', owner: 'QA', title: 'No evidence' },
    ],
    'org/project',
  );
  assert.equal(report.matrix[0]?.status, 'failed');
  assert.equal(report.matrix[1]?.status, 'unverified');
  assert.equal(report.unmapped, 1);
  assert.equal(report.defects.length, 2);
  assert.match(report.defects[0]?.github ?? '', /^https:\/\/github.com\/org\/project\/issues\/new/);
  assert.doesNotMatch(defectCsv(report), /existing|private/);
  assert.match(defectCsv(report), /'=danger/);
});

test('orchestration streams lifecycle events and continues evidence processing after a failed stage', async () => {
  const events: string[] = [];
  const stages = await coordinate(
    [
      {
        id: 'execution',
        run: () => {
          throw Error('failed suite');
        },
      },
      { id: 'trace', run: () => 'defect' },
    ],
    (s) => events.push(s.status),
  );
  assert.deepEqual(events, ['running', 'failed', 'running', 'passed']);
  assert.equal(stages[0]?.status, 'failed');
  assert.equal(stages[1]?.detail, 'defect');
});

test('live analysis and scenario feedback send bounded evidence to a simulated provider', async (t) => {
  const prior = { ...process.env };
  Object.assign(process.env, {
    OPENAI_API_KEY: 'fake-local',
    SCENARIO_PROVIDER: 'openai',
    OPENAI_BASE_URL: 'http://127.0.0.1:1/v1',
  });
  try {
    const requests: { input: string; store: boolean }[] = [];
    const cases = (await fill([])).cases;
    t.mock.method(globalThis, 'fetch', async (_url: unknown, opts: RequestInit) => {
      requests.push(JSON.parse(String(opts.body)));
      const text = requests.length === 1 ? 'Check the preconditions.' : JSON.stringify({ cases });
      return Response.json({
        id: 'resp_fixture',
        object: 'response',
        status: 'completed',
        output: [{ type: 'message', role: 'assistant', content: [{ type: 'output_text', text }] }],
      });
    });
    const analysis = await investigate(
      {
        status: 'failed',
        tests: Array.from({ length: 6 }, (_, i) => ({
          title: 'test' + i,
          status: 'failed',
          project: 'api',
          errors: ['password=private'],
        })),
      },
      true,
    );
    assert.equal(analysis.analysis, 'Check the preconditions.');
    assert.equal(JSON.parse(requests[0]!.input).length, 5);
    assert.doesNotMatch(requests[0]!.input, /private/);
    const result = await fill(cases.slice(0, 1), supplement);
    assert.equal(result.after.matched.length, 8);
    assert.match(requests[1]!.input, /Missing listing/);
    assert.equal(requests.length, 2);
    assert.ok(requests.every((r) => !r.store));
  } finally {
    for (const key of ['OPENAI_API_KEY', 'SCENARIO_PROVIDER', 'OPENAI_BASE_URL']) {
      if (prior[key] === undefined) delete process.env[key];
      else process.env[key] = prior[key];
    }
  }
});
