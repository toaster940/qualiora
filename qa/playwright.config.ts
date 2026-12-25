import { defineConfig } from '@playwright/test';
export default defineConfig({
  testMatch: 'booking.spec.ts',
  fullyParallel: true,
  workers: 2,
  reporter: [
    ...(process.env.QUALITY_EVENTS ? [['./live.ts'] as [string]] : []),
    ['list'],
    ['html', { open: 'never', outputFolder: '../artifacts/qa/report' }],
  ],
  outputDir: '../artifacts/qa/results',
  use: {
    baseURL: process.env.QA_BOOKING_URL ?? 'http://127.0.0.1:4319',
    trace: 'retain-on-failure',
  },
  webServer: process.env.QA_BOOKING_URL
    ? undefined
    : [
        ['lab/server.ts', '4317/v1/listings'],
        ['qa/gateway.ts', '4318/health'],
        ['qa/booking.ts', '4319/health'],
      ].map(([file, path]) => ({
        cwd: process.cwd(),
        command: 'node --import tsx ' + file,
        url: 'http://127.0.0.1:' + path,
        reuseExistingServer: false,
      })),
});
