import { defineConfig } from '@playwright/test';

// Checks the deployed HTTPS website using a fresh Chrome browser profile.
// This deliberately has no local webServer: failures must reflect real hosting.
export default defineConfig({
  testDir: './pwa-e2e',
  timeout: 60_000,
  reporter: 'list',
  workers: 1,
  use: {
    baseURL: 'https://nebil-m.github.io/odd-one/',
    browserName: 'chromium',
    channel: process.env.CI ? undefined : 'chrome',
    headless: true,
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
    serviceWorkers: 'allow',
  },
});
