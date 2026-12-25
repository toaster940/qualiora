import { defineConfig } from '@playwright/test';
export default defineConfig({
  testMatch: 'suite.spec.ts',
  workers: 1,
  retries: 0,
  timeout: 5000,
  reporter: [...(process.env.QUALITY_EVENTS ? [['../qa/live.ts'] as [string]] : []), ['json']],
  outputDir: '../artifacts/listing-tests',
});
