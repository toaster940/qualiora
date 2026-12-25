import { test, expect } from '../fixtures.js';
test('workspace navigation stays within the local budget @performance', async ({
  workspace,
  page,
}, info) => {
  await workspace.open();
  const timing = await page.evaluate(() => {
    const entry = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming;
    return {
      ttfb: entry.responseStart,
      domReady: entry.domContentLoadedEventEnd,
      transferBytes: entry.transferSize,
    };
  });
  await info.attach('navigation.json', {
    body: JSON.stringify(timing),
    contentType: 'application/json',
  });
  expect(timing.domReady).toBeGreaterThan(0);
  expect(timing.domReady).toBeLessThan(Number(process.env.DOM_READY_MS ?? 3000));
});
