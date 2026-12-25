// Run in a private artifact directory. The reviewer and broken locator are test fixtures.
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { api } from '../lab/api.js';

import { expect } from '@playwright/test';
const cwd = process.cwd(),
  temp = await mkdtemp(join(tmpdir(), 'orbit-fixture-'));
process.chdir(temp);
Object.assign(process.env, {
  ORBIT_AUTO_AI: '0',
  QUALITY_EVENTS: '',
  TEST_ENV: 'local',
  BASE_URL: 'http://127.0.0.1:4473',
  PORT: '4473',
  OPENAI_API_KEY: '',
});
try {
  const { fill } = await import('../src/agent/coverage.js');
  const server = api().listen(0, '127.0.0.1');
  await once(server, 'listening');
  try {
    const address = server.address();
    assert.ok(address && typeof address === 'object');
    const { cases } = await fill([]);
    for (const c of cases)
      for (const step of c.steps) {
        const r: Response = await fetch('http://127.0.0.1:' + address.port + step.path, {
          method: step.update ? 'PATCH' : 'GET',
          headers: { 'content-type': 'application/json', 'x-test-namespace': c.title },
          body: step.update ? JSON.stringify({ status: step.update }) : undefined,
        });
        assert.equal(r.status, step.code);
        if (step.body) expect(await r.json()).toMatchObject(step.body);
      }
    console.log(cases.length, 'local gap templates verified against the listings API');
  } finally {
    server.closeAllConnections();
    server.close();
  }

  const { uiDraft, explore, executeUI, reviewed } = await import('../src/agent/explore.js');
  const { save, latest, digest } = await import('../src/agent/store.js');
  const { repairs, applyRepairs } = await import('../src/agent/heal.js');
  const draft = await explore();
  const index = draft.tests.findIndex((c) => c.name === 'Open settings');
  assert.ok(index >= 0);
  draft.tests[index]!.name = 'Open settings menu';
  const broken = uiDraft(draft.tests);
  save('explore', broken);
  save('ui-results', {
    date: new Date().toISOString(),
    id: broken.id,
    tests: [{ id: digest(broken.tests[index]), status: 'failed' }],
  });
  const proposal = await repairs();
  save('heal', proposal);
  assert.equal(proposal.changes.length, 1);
  await assert.rejects(applyRepairs('stale', 'Fixture'));
  const fixed = await applyRepairs(proposal.id, 'Fixture');
  assert.throws(() => reviewed(broken.id, 'Fixture'));
  assert.equal(latest<{ approved: boolean }>('explore')?.approved, false);
  const report = await executeUI(fixed.appliedToDraft, 'Fixture');
  assert.equal(report.status, 'passed');
  console.log(
    'Verified stale review rejection, repair, second review and',
    report.tests.length,
    'UI checks',
  );
} finally {
  process.chdir(cwd);
  await rm(temp, { recursive: true, force: true });
}
