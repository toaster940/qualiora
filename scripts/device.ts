import { _android as android, expect } from '@playwright/test';
import { env } from '../src/config/env.js';
if (env.TEST_ENV === 'local' || !process.env.ANDROID_SERIAL)
  throw Error('Configure a disposable HTTPS test target and ANDROID_SERIAL');
const devices = await android.devices();
try {
  const device = devices.find((d) => d.serial() === process.env.ANDROID_SERIAL);
  if (!device) throw Error('Selected ADB device unavailable');
  const context = await device.launchBrowser();
  try {
    const page = await context.newPage();
    await page.goto(env.BASE_URL + '/payment.html');
    await expect(page.getByRole('heading', { name: 'Demo payment' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Pay Now' })).toBeInViewport();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(
      true,
    );
  } finally {
    await context.close();
  }
} finally {
  await Promise.all(devices.map((d) => d.close()));
}
