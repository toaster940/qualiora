import AxeBuilder from '@axe-core/playwright';
import { test, expect } from '../fixtures.js';

test('WCAG 2.2 AA scan @a11y', async ({ workspace, page }, testInfo) => {
  await workspace.open();
  const result = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze();
  await testInfo.attach('accessibility-results', {
    body: JSON.stringify(result, null, 2),
    contentType: 'application/json',
  });
  expect(result.violations).toEqual([]);
});
test('ARIA snapshot checks semantic structure', async ({ workspace, page }) => {
  await workspace.open();
  await expect(page.getByRole('region', { name: 'Visual baseline' })).toMatchAriaSnapshot(`
    - region "Visual baseline":
      - heading "Quality gate" [level=2]
      - paragraph: UI + API + Accessibility
      - text: Ready to ship
  `);
});
test('AI accessibility snapshot and stable ref locators', async ({ workspace, page }) => {
  await workspace.open();
  const snapshot = await page.ariaSnapshot({ mode: 'ai' });
  expect(snapshot).toContain('Automation workspace');
  const ref = snapshot.match(/button "Open settings" \[ref=(e\d+)\]/)?.[1];
  expect(ref).toBeTruthy();
  await page.getByRef(ref!).click();
  await expect(page.getByRole('dialog')).toBeVisible();
});

test(
  'payment keyboard navigation, dialog focus and cancellation @a11y',
  {
    tag: '@critical',
    annotation: [
      { type: 'owner', description: 'Payments' },
      { type: 'requirement', description: 'PAY-02' },
    ],
  },
  async ({ page, browserName }, info) => {
    await page.goto('/payment.html');
    const scan = async (state: string) => {
      const report = await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
        .analyze();
      await info.attach(state, {
        body: JSON.stringify(report.violations),
        contentType: 'application/json',
      });
      expect(report.violations.map((v) => [v.id, v.nodes.map((n) => n.target)])).toEqual([]);
    };
    await scan('card');
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true,
    );
    const number = page.getByLabel('Card number');
    await number.focus();
    await number.fill('4242424242424242');
    await page.keyboard.press('Tab');
    await expect(page.getByLabel('Expiry date')).toBeFocused();
    await page.keyboard.type('12/30');
    await page.keyboard.press('Tab');
    await page.keyboard.type('123');
    await page.keyboard.press(
      browserName === 'webkit' && process.platform === 'darwin' ? 'Alt+Tab' : 'Tab',
    );
    const pay = page.getByRole('button', { name: 'Pay Now' });
    await expect(pay).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page.getByLabel('OTP', { exact: true })).toBeFocused();
    await scan('verification');
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toBeHidden();
    await expect(pay).toBeFocused();
  },
);
