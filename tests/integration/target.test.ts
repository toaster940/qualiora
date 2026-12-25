import { test } from 'node:test';
import assert from 'node:assert/strict';
import { target } from '../../src/config/target.js';
test('remote test targets require explicit disposable origin and never accept production mode', () => {
  assert.equal(target(), 'http://127.0.0.1:4173');
  assert.throws(() => target('production', 'https://example.org'));
  assert.throws(() => target('local', 'https://example.org'));
  assert.throws(() => target('qa', 'http://example.org'));
  process.env.QA_WRITE_ORIGIN = 'https://qa.example.org';
  assert.equal(target('qa', process.env.QA_WRITE_ORIGIN), process.env.QA_WRITE_ORIGIN);
  process.env.DEPLOYMENT_URL = process.env.QA_WRITE_ORIGIN;
  assert.throws(() => target('qa', process.env.QA_WRITE_ORIGIN));
  assert.throws(() => target('preview', 'https://another.example.org'));
});
