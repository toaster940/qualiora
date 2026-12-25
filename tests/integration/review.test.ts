import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { chromium } from '@playwright/test';
import { controls } from '../../lab/controls.js';
import { promote, reviewPage } from '../../lab/review.js';
import { executeTool } from '../../src/tools/registry.js';

test('drafts are constrained to local listings and require a reviewed, current contract', async () => {
  assert.match(JSON.stringify(await executeTool('listings_context', {})), /bedrooms/);
  assert.ok(Array.isArray(await executeTool('quality_history', {})));
  await assert.rejects(executeTool('propose_scenarios', { casesJson: '[]', approved: true }));
  await assert.rejects(
    executeTool('propose_scenarios', {
      casesJson: JSON.stringify([
        { ...controls[0], steps: [{ path: 'https://invalid.example', code: 200 }] },
      ]),
    }),
  );
  const result = (await executeTool('propose_scenarios', {
    casesJson: JSON.stringify(controls),
  })) as { file: string };
  const draft = JSON.parse(await readFile(result.file, 'utf8'));
  assert.equal(draft.approved, false);
  assert.throws(() => promote(draft));
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    await page.setContent(reviewPage(draft));
    await page.getByRole('button').click();
    assert.match(await page.getByRole('status').innerText(), /reviewer/);
    await page.getByLabel('Reviewer').fill('Automated test fixture');
    const pending = page.waitForEvent('download');
    await page.getByRole('button').click();
    const file = await (await pending).path();
    const reviewed = promote(JSON.parse(await readFile(file, 'utf8')));
    assert.deepEqual(reviewed.cases, controls);
    assert.throws(() => promote({ ...reviewed, contractId: 'stale' }));
    assert.throws(() => promote({ ...reviewed, cases: reviewed.cases.slice(0, -1) }));
    delete reviewed.cases[0]!.steps[0]!.body;
    assert.throws(() => promote(reviewed), /body assertion/);
  } finally {
    await browser.close();
  }
});
