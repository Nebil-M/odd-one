import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './pwa-e2e',
  timeout: 60000,
  reporter: 'list',
  workers: 1,
  use: {
    baseURL: 'http://127.0.0.1:5189',
    browserName: 'chromium',
    channel: process.env.CI ? undefined : 'chrome',
    headless: true,
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
    serviceWorkers: 'allow',
  },
  webServer: {
    command: 'npm run preview -- --host 127.0.0.1 --port 5189 --strictPort',
    url: 'http://127.0.0.1:5189',
    reuseExistingServer: false,
    timeout: 30000,
  },
});
