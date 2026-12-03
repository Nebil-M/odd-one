import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './pwa-e2e',
  timeout: 60_000,
  reporter: 'list',
  workers: 1,
  use: {
    baseURL: 'http://127.0.0.1:5190/odd-one/',
    browserName: 'chromium',
    channel: process.env.CI ? undefined : 'chrome',
    headless: true,
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
    serviceWorkers: 'allow',
  },
  webServer: {
    command: 'node scripts/serve-pages.mjs',
    url: 'http://127.0.0.1:5190/odd-one/',
    reuseExistingServer: false,
    timeout: 30_000,
  },
});
