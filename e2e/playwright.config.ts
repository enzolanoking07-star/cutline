import { defineConfig, devices } from '@playwright/test';

/**
 * Runs against the demo-mode web build (in-memory data, no backend), so every
 * test starts from the same seed. Build first: `npm run build:app` (or `npm run e2e`).
 */
export default defineConfig({
  testDir: './tests',
  timeout: 90_000,
  expect: { timeout: 10_000 },
  fullyParallel: true,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: 'http://127.0.0.1:4173',
    ...devices['iPhone 13'],
    browserName: 'chromium',
  },
  webServer: {
    command: 'node serve.mjs ../mobile/dist 4173',
    url: 'http://127.0.0.1:4173',
    reuseExistingServer: !process.env.CI,
  },
});
