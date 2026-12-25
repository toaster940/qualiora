import { test } from 'node:test';
import assert from 'node:assert/strict';
import { metrics, quarantine, redact } from '../../src/reporters/quality.js';
test('retry policy counts tests once, ignores skips and never exempts critical flakes or failures', () => {
  const t = { outcome: 'flaky', critical: false, quarantined: true };
  assert.equal(metrics([t, { ...t, outcome: 'skipped' }]).flakeRate, 100);
  assert.equal(metrics([t]).blocked, false);
  assert.equal(metrics([{ ...t, critical: true, outcome: 'skipped' }]).blocked, true);
  assert.equal(metrics([{ ...t, critical: true }]).blocked, true);
  assert.equal(metrics([{ ...t, outcome: 'unexpected' }]).blocked, true);
  assert.equal(metrics([{ ...t, quarantined: false }]).blocked, true);
  assert.throws(() =>
    quarantine.parse([{ id: 'a', owner: 'b', issue: '1', expires: '2020-01-01' }]),
  );
  assert.doesNotMatch(redact('Bearer secret session=secret "password":"secret"'), /secret/);
});
