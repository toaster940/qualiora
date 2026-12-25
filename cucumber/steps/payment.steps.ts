import { When, Then } from '@cucumber/cucumber';
import { expect } from '@playwright/test';
import type { QAWorld } from '../support/world.js';

When('I open the demo payment link', async function (this: QAWorld) {
  const page = this.page!;
  [this.paymentPage] = await Promise.all([
    page.waitForEvent('popup'),
    page.getByRole('link', { name: /Payment Link Button/ }).click(),
  ]);
});

Then('the demo payment page opens in a new tab', async function (this: QAWorld) {
  await expect(this.paymentPage!).toHaveURL(/\/payment\.html$/);
  await expect(this.paymentPage!.getByRole('heading', { name: 'Demo payment' })).toBeVisible();
  await expect(this.page!.getByRole('heading', { name: 'UI component lab' })).toBeVisible();
});

When('I pay with the demo card', async function (this: QAWorld) {
  const page = this.paymentPage!;
  await page.getByLabel('Card number').fill('4242424242424242');
  await page.getByLabel('Expiry date').fill('12/30');
  await page.getByLabel('CVV').fill('123');
  await page.getByRole('button', { name: 'Pay Now' }).click();
});

Then('the payment page prompts me to enter an OTP', async function (this: QAWorld) {
  await expect(this.paymentPage!.getByRole('dialog', { name: 'Enter OTP' })).toBeVisible();
});

When('I submit payment OTP {string}', async function (this: QAWorld, otp: string) {
  const page = this.paymentPage!;
  const start = new Date('2026-01-01T00:00:00Z');
  await page.clock.install({ time: start });
  await page.clock.pauseAt(new Date(start.getTime() + 60_000));
  await page.getByLabel('OTP', { exact: true }).fill(otp);
  await page.getByRole('button', { name: 'Submit OTP' }).click();
});

Then(
  'a separate payment status popup shows the spinner for three seconds before success',
  async function (this: QAWorld) {
    const page = this.paymentPage!;
    const result = page.getByRole('dialog', { name: 'Payment status' });
    const spinner = result.locator('#payment-spinner');
    const status = result.getByRole('status');
    await expect(page.getByRole('dialog', { name: 'Enter OTP' })).toBeHidden();
    await expect(result).toBeVisible();
    await expect(spinner).toBeVisible();
    await expect(status).toHaveText('Processing payment…');
    await page.clock.runFor(2999);
    await expect(spinner).toBeVisible();
    await expect(status).toHaveText('Processing payment…');
    await page.clock.runFor(1);
    await expect(spinner).toBeHidden();
    await expect(status).toHaveText('Payment successful');
    await result.getByRole('button', { name: 'Close' }).click();
    await expect(result).toBeHidden();
  },
);

Then('the payment OTP is rejected', async function (this: QAWorld) {
  const page = this.paymentPage!;
  const otp = page.getByLabel('OTP', { exact: true });
  await expect(otp.and(page.locator(':invalid'))).toBeVisible();
  await page.clock.runFor(3000);
  await expect(page.getByRole('dialog', { name: 'Payment status' })).toBeHidden();
});
