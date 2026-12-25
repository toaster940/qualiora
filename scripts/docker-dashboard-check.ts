import { chromium, expect } from '@playwright/test';
import assert from 'node:assert/strict';
const origin = 'http://127.0.0.1:' + (process.env.DASHBOARD_PORT || 4180);
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1360, height: 860 } });
const errors: string[] = [];
page.on('pageerror', (e) => errors.push(e.message));
try {
  await page.goto(origin);
  await expect(page).toHaveTitle('Orbit · Qualiora');
  await expect(page.locator('.brand')).toContainText('Qualiora');
  await page.click('#docker');
  await expect(page.locator('#engine.ready')).toBeVisible({ timeout: 12000 });
  await expect(page.locator('#action option')).toHaveCount(8);
  await expect(page.locator('#action')).toHaveValue('docker:api');
  await expect(page.locator('#extra')).toContainText('npx qualiora docker api');
  await page.screenshot({ path: 'artifacts/qualiora-docker.png' });
  await page.setViewportSize({ width: 375, height: 820 });
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await page.setViewportSize({ width: 1360, height: 860 });
  await page.click('#submit');
  await expect(page.locator('#badge')).toHaveText('Running');
  await expect(page.locator('#badge')).toHaveText(/Passed|Failed/, { timeout: 240000 });
  await expect(page.locator('#badge')).toHaveText('Passed');
  await expect(page.locator('#rows .status.passed')).toHaveCount(12);
  await expect(page.locator('.brand')).toBeInViewport();
  await page.screenshot({ path: 'artifacts/qualiora-orbit.png', fullPage: true });
  const popup = page.waitForEvent('popup');
  await page.locator('#controls a').click();
  await expect(await popup).toHaveTitle(/Playwright/);
  await page.click('#docker');
  await page.click('[data-quick="qa:docker"]');
  await expect(page.locator('#action')).toHaveValue('qa:docker');
  await expect(page.locator('#submit')).toBeEnabled();
  if (process.argv.includes('--full')) {
    for (const [id, count] of [
      ['qa:docker', 7],
      ['docker:bdd', 47],
    ] as const) {
      if (id !== 'qa:docker') {
        await page.click('#docker');
        await page.selectOption('#action', id);
      }
      await page.click('#submit');
      await expect(page.locator('#badge')).toHaveText('Running');
      await expect(page.locator('#badge')).toHaveText(/Passed|Failed/, { timeout: 360000 });
      await expect(page.locator('#badge')).toHaveText('Passed');
      await expect(page.locator('#rows .status.passed')).toHaveCount(count);
      console.log(id, count, 'passed');
    }
  } else await page.click('#cancel');
  assert.deepEqual(errors, []);
  console.log(
    'Orbit Docker controls, API events, report, mobile layout and booking selection passed',
  );
} catch (e) {
  console.error((await page.locator('body').innerText()).slice(-1350));
  throw e;
} finally {
  await browser.close();
}
