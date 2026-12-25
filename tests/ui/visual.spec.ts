import { test, expect } from '../fixtures.js';

test('visual comparison @visual', async ({ workspace, page, browserName }, testInfo) => {
  test.skip(
    testInfo.project.name !== 'chromium',
    'One canonical visual project; extend baselines for other engines',
  );
  expect(browserName).toBe('chromium');
  await workspace.open();
  await expect(page.locator('#visual-card')).toHaveScreenshot('quality-card.png', {
    animations: 'disabled',
  });
});

if (process.platform === 'darwin') {
  for (const [name, width, colorScheme] of [
    ['phone', 375, 'light'],
    ['desktop', 1280, 'dark'],
  ] as const) {
    test('payment ' + name + ' @visual', async ({ page }, info) => {
      test.skip(info.project.name !== 'chromium', 'Canonical macOS Chromium baseline');
      await page.setViewportSize({ width, height: 800 });
      await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
      await page.goto('/payment.html');
      await expect(page).toHaveScreenshot('payment-' + name + '.png', {
        fullPage: true,
        animations: 'disabled',
        maxDiffPixelRatio: 0.001,
      });
    });
  }
}
