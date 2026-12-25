import { chromium, expect } from '@playwright/test';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { resolve } from 'node:path';
import assert from 'node:assert/strict';
import { setTimeout as delay } from 'node:timers/promises';
const port = process.env.ORBIT_CHECK_PORT || '4490';
const origin = 'http://127.0.0.1:' + port;
const browser = await chromium.launch();
const server = spawn(process.execPath, ['--import', 'tsx', 'src/console/server.ts'], {
  env: {
    ...process.env,
    DASHBOARD_PORT: port,
    OPENAI_API_KEY: '',
    ORBIT_AUTO_AI: '0',
    TEST_ENV: 'local',
  },
  stdio: ['ignore', 'pipe', 'inherit'],
});
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 960 } });
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.setDefaultTimeout(12000);
  let ready = false;
  server.stdout.on('data', (chunk) => {
    if (String(chunk).includes(origin)) ready = true;
  });
  for (let i = 0; i < 100 && !ready && server.exitCode === null; i++) await delay(100);
  assert.ok(ready, 'Could not start isolated Orbit server');
  await page.goto(origin + '/#agents');
  const skill = (id: string) => page.locator('[data-skill="' + id + '"]');
  await expect(skill('pipeline')).toBeEnabled();
  await expect(page.locator('[data-instructions]')).toHaveCount(8);
  async function run() {
    await page.click('#submit');
    await expect(page.locator('#dialog')).not.toBeVisible();
    await expect(page.locator('#badge')).toHaveText('Passed', { timeout: 90000 });
  }
  await skill('contract').click();
  await page.selectOption('#source', 'file');
  await page.setInputFiles('#spec', resolve('lab/openapi.json'));
  await run();
  await page.click('nav a[href="#agents"]');
  await skill('pipeline').click();
  await run();
  await expect(page.locator('#stages .stage.passed, #stages .stage.skipped')).toHaveCount(8);
  await expect(page.locator('#rows tr')).toHaveCount(12);
  await page.screenshot({ path: 'artifacts/orbit-pipeline.png', fullPage: true });
  await page.click('nav a[href="#agents"]');
  await page.screenshot({ path: 'artifacts/orbit-agents.png', fullPage: true });
  for (const id of [
    'contract',
    'coverage',
    'failures',
    'explore',
    'heal',
    'trace',
    'flakes',
    'pipeline',
  ]) {
    await page.click('[data-inspect="' + id + '"]');
    await expect(page.locator('#body')).toContainText('Full JSON');
    await page.click('#close');
  }
  await skill('explore').click();
  await page.selectOption('#reviewMode', 'execute');
  await expect(page.locator('#reviewChecks')).toContainText('toBeVisible');
  assert.equal(
    await page.locator('#form').evaluate((form) => (form as HTMLFormElement).checkValidity()),
    false,
  );
  await page.click('#cancel');
  await page.setViewportSize({ width: 390, height: 840 });
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  assert.deepEqual(errors, []);
  console.log(
    'Orbit upload, eight pipeline stages, twelve real API tests, result dialogs, approval gate and mobile layout passed',
  );
} finally {
  await browser.close();
  if (server.exitCode === null) {
    server.kill('SIGTERM');
    await once(server, 'exit');
  }
}
