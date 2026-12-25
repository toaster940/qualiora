import { defineConfig, devices } from '@playwright/experimental-ct-react';
export default defineConfig({
  testDir: './tests',
  fullyParallel: true,
  reporter: [
    ...(process.env.QUALITY_EVENTS ? [['../qa/live.ts'] as [string]] : []),
    ['list'],
    ['html', { open: 'never', outputFolder: '../artifacts/component-report' }],
  ],
  use: { ctPort: 3100, trace: 'retain-on-failure' },
  projects: [{ name: 'component-chromium', use: { ...devices['Desktop Chrome'] } }],
});
