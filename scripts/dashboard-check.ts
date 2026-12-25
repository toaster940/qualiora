import { chromium, expect } from '@playwright/test';
import assert from 'node:assert/strict';
const origin = 'http://127.0.0.1:' + (process.env.DASHBOARD_PORT || 4180);
const browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(origin);
  await expect(page.locator('#connection')).toHaveText('Local runner');
  await expect(page.locator('#launch')).toBeEnabled();
  assert.equal(
    (await page.request.post(origin + '/api/start', { data: { action: 'test' } })).status(),
    403,
  );
  async function start(id: string, agent = false) {
    await page.click(agent ? '#agent' : '#launch');
    await page.selectOption('#action', id);
    await page.click('#submit');
    await expect(page.locator('#badge')).toHaveText('Running');
  }
  async function finished(n: number) {
    await expect(page.locator('#badge')).toHaveText('Passed', { timeout: 90000 });
    await expect(page.locator('#rows tr')).toHaveCount(n);
    console.log(
      await page.locator('#suite').innerText(),
      await page.locator('#numbers').innerText(),
    );
  }
  await start('soak');
  await page.click('#stop');
  await expect(page.locator('#badge')).toHaveText('Cancelled', { timeout: 25000 });
  await start('stress');
  await finished(4);
  await start('eval:controls', true);
  await finished(8);
  await start('agent:demo', true);
  await finished(3);
  await start('payment');
  await expect(page.locator('#rows .running').first()).toBeVisible({ timeout: 15000 });
  await page.reload();
  await finished(2);
  await start('test:components');
  await finished(2);
  await start('qa:local');
  await finished(7);
  await start('test');
  await expect(page.locator('#rows .running').first()).toBeVisible({ timeout: 15000 });
  await expect(page.locator('#rows .passed').first()).toBeVisible();
  await page.screenshot({ path: 'artifacts/dashboard-active.png' });
  await finished(process.platform === 'darwin' ? 74 : 72);
  await page.click('#mode');
  await expect(page.locator('#output')).toContainText('npm run test');
  await page.click('#mode');
  await expect(page.locator('#output')).toContainText('PASS');
  await page.fill('#search', 'payment keyboard');
  await expect(page.locator('#rows tr')).toHaveCount(1);
  await page.click('#rows tr');
  await expect(page.locator('#dt')).toHaveText('Test details');
  await page.click('#close');
  await page.click('nav a[href="#reports"]');
  const report = page.locator('.report').filter({ hasText: 'Playwright' }).first();
  const popup = page.waitForEvent('popup');
  await report.click();
  await expect(await popup).toHaveTitle(/Playwright/);
  await page.click('nav a[href="#history"]');
  await page.locator('[data-history]').first().click();
  await expect(page.locator('#suite')).toHaveText('Default regression');
  await page.setViewportSize({ width: 390, height: 840 });
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  assert.deepEqual(errors, []);
  console.log('Dashboard checks passed');
} catch (error) {
  console.error(
    await browser
      .contexts()[0]
      ?.pages()[0]
      ?.locator('body')
      .innerText()
      .then((t) => t.slice(-1250)),
  );
  throw error;
} finally {
  await browser.close();
}
