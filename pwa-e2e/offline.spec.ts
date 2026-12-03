import { expect, test } from '@playwright/test';

test('production app installs a complete offline game shell', async ({ page, context }) => {
  const failedRequests: string[] = [];
  const javascriptErrors: string[] = [];
  page.on('requestfailed', (request) => failedRequests.push(`${request.url()}: ${request.failure()?.errorText ?? 'unknown'}`));
  page.on('pageerror', (error) => javascriptErrors.push(error.message));
  await page.goto('./');
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Common answers');

  const manifest = await page.request.get('./manifest.webmanifest');
  expect(manifest.ok()).toBe(true);
  const definition = await manifest.json() as { display: string; icons: { src: string }[] };
  expect(definition.display).toBe('standalone');
  expect(definition.icons.some((icon) => icon.src.includes('192'))).toBe(true);

  await page.waitForFunction(async () => {
    const registration = await navigator.serviceWorker.ready;
    return Boolean(registration.active && navigator.serviceWorker.controller);
  }, { timeout: 20000 });

  const cached = await page.evaluate(async () => {
    const keys = await caches.keys();
    const cacheName = keys.find((key) => key.startsWith('odd-one-'));
    if (!cacheName) return { shell: false, scripts: false, styles: false };
    const cache = await caches.open(cacheName);
    const requests = (await cache.keys()).map((request) => new URL(request.url).pathname);
    const basePath = new URL((await navigator.serviceWorker.ready).scope).pathname;
    return {
      shell: requests.includes(basePath),
      scripts: requests.some((pathname) => pathname.startsWith(`${basePath}assets/`) && pathname.endsWith('.js')),
      styles: requests.some((pathname) => pathname.startsWith(`${basePath}assets/`) && pathname.endsWith('.css')),
    };
  });
  expect(cached).toEqual({ shell: true, scripts: true, styles: true });

  await context.setOffline(true);
  await page.reload();
  if (await page.locator('h1').count() === 0) {
    console.log('Offline reload diagnostics:', {
      url: page.url(),
      title: await page.title(),
      body: (await page.locator('body').textContent())?.slice(0, 250),
      failedRequests,
      javascriptErrors,
    });
  }
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Common answers');
  await page.getByRole('button', { name: /Play today’s seven/ }).click();
  await expect(page.locator('.question-card')).toBeVisible();
  await page.getByRole('button', { name: /Skip this one/ }).click();
  await expect(page.locator('.feedback-result')).toContainText('Skipped');
});
