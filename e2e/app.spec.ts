import { expect, test } from '@playwright/test';
import { prompts } from '../src/lib/game';

test('home works responsively and focus selection persists', async ({ page }, testInfo) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Common answers');
  await expect(page.locator('.category-card')).toHaveCount(6);
  const tooWide = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 2);
  expect(tooWide, 'home should not overflow viewport horizontally').toBe(false);

  const science = page.locator('.category-card').filter({ hasText: 'Science' });
  await expect(science).toHaveAttribute('aria-pressed', 'true');
  await science.click();
  await expect(science).toHaveAttribute('aria-pressed', 'false');

  await page.reload();
  await expect(page.locator('.category-card').filter({ hasText: 'Science' })).toHaveAttribute('aria-pressed', 'false');
  await page.screenshot({ path: testInfo.outputPath('home.png'), fullPage: true });
});

test('focused seven-question game accepts real answers and persists results', async ({ page }, testInfo) => {
  await page.goto('/');
  await page.locator('.category-card').filter({ hasText: 'Science' }).click(); // Keep Geography only
  await page.getByRole('button', { name: /Start 7-question focus/ }).click();

  for (let round = 0; round < 7; round++) {
    await expect(page.locator('.question-category')).toContainText('Geography');
    if (round === 0) await page.screenshot({ path: testInfo.outputPath('game.png'), fullPage: true });
    const question = await page.locator('.question-copy h1').innerText();
    const prompt = prompts.find((entry) => entry.question === question);
    expect(prompt, `round ${round + 1} must exist in the game bank`).toBeDefined();
    await page.locator('#odd-answer').fill(prompt!.answers[0].text);
    await page.locator('#odd-answer').press('Enter');
    await expect(page.locator('.feedback-result')).toContainText('That counts');
    if (round === 0) await page.screenshot({ path: testInfo.outputPath('feedback.png'), fullPage: true });
    await page.getByRole('button', { name: round === 6 ? /See results/ : /Next question/ }).click();
  }

  await expect(page.locator('.results-heading h1')).toBeVisible();
  await expect(page.locator('.recap-row')).toHaveCount(7);
  await page.screenshot({ path: testInfo.outputPath('results.png'), fullPage: true });
  await page.getByRole('button', { name: /Back home/ }).click();
  await expect(page.locator('.history-row')).toHaveCount(1);
  await page.reload();
  await expect(page.locator('.history-row')).toHaveCount(1);
  const history = await page.evaluate(() => JSON.parse(localStorage.getItem('odd-one-history-v1') || '[]'));
  expect(history).toHaveLength(1);
  expect(history[0].correct).toBe(7);
  expect(history[0].mode).toBe('focus');
});

test('daily challenge locks after completion, even after reload', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: /Play today’s seven/ }).click();
  for (let round = 0; round < 7; round++) {
    await page.getByRole('button', { name: /Skip this one/ }).click();
    await expect(page.locator('.feedback-result')).toContainText('Skipped');
    await page.getByRole('button', { name: round === 6 ? /See results/ : /Next question/ }).click();
  }
  await expect(page.locator('.score-copy')).toContainText('0 of 7');
  await page.getByRole('button', { name: /Back home/ }).click();
  await expect(page.getByRole('button', { name: /Daily complete/ })).toBeDisabled();
  await page.reload();
  await expect(page.getByRole('button', { name: /Daily complete/ })).toBeDisabled();
});

test('completed round does not offer a broken Resume and distinguishes unshot arrows', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Freeplay' }).first().click();
  // Make one actual miss, then skip the remaining six questions.
  await page.locator('#odd-answer').fill('not-an-accepted-answer-ever-12345');
  await page.getByRole('button', { name: /Lock in/ }).click();
  await expect(page.locator('.feedback-result')).toContainText('Not in this set');
  await page.getByRole('button', { name: /Next question/ }).click();
  for (let round = 1; round < 7; round++) {
    await page.getByRole('button', { name: /Skip this one/ }).click();
    await expect(page.locator('.feedback-result')).toContainText('Skipped');
    await page.getByRole('button', { name: round === 6 ? /See results/ : /Next question/ }).click();
  }
  await expect(page.getByRole('img', { name: 'Your round: 0 arrows on target, 1 missed, 6 not shot.' })).toBeVisible();
  await page.getByRole('button', { name: /Back home/ }).click();
  await expect(page.getByRole('button', { name: 'Resume' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Freeplay' }).first().click();
  await expect(page.locator('.question-card')).toBeVisible();
});

test('unlisted answer yields clear feedback and examples', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Freeplay' }).first().click();
  await page.locator('#odd-answer').fill('not-a-valid-answer-123456');
  await page.getByRole('button', { name: /Lock in/ }).click();
  await expect(page.locator('.feedback-result')).toContainText('Not in this set');
  await expect(page.locator('.example-answer')).toHaveCount(4);
  await expect(page.locator('.feedback-score')).toContainText('+0');
});

test('settings are keyboard-accessible and can be dismissed', async ({ page }) => {
  await page.goto('/');
  const open = page.getByRole('button', { name: 'Open settings' });
  await open.click();
  await expect(open).toHaveAttribute('aria-expanded', 'true');
  const sound = page.getByRole('button', { name: 'Sound cues' });
  await expect(sound).toHaveAttribute('aria-pressed', 'true');
  await sound.click();
  await expect(sound).toHaveAttribute('aria-pressed', 'false');
  await page.keyboard.press('Escape');
  await expect(open).toHaveAttribute('aria-expanded', 'false');
  await expect(open).toBeFocused();
  await page.reload();
  await open.click();
  await expect(page.getByRole('button', { name: 'Sound cues' })).toHaveAttribute('aria-pressed', 'false');
});

test('home resume remains usable on a narrow phone', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 660 });
  await page.goto('/');
  await page.getByRole('button', { name: 'Freeplay' }).first().click();
  await page.locator('.play-meta').getByRole('button', { name: 'Home' }).click();
  const resume = page.getByRole('button', { name: 'Resume' });
  await expect(resume).toBeVisible();
  await resume.click();
  await expect(page.locator('.question-card')).toBeVisible();
  const dimensions = await page.evaluate(() => ({viewport: window.innerWidth,scrollWidth:document.documentElement.scrollWidth}));
  expect(dimensions.scrollWidth).toBeLessThanOrEqual(dimensions.viewport + 2);
});

test('named focus mixes persist, can start a round, and can be removed', async ({ page }) => {
  await page.goto('/');
  await page.getByText('Save this mix as a preset').click();
  await page.locator('#focus-preset-name').fill('Earth and labs');
  await page.getByRole('button', { name: 'Save focus' }).click();
  const saved = page.locator('.saved-focus-item').filter({ hasText: 'Earth and labs' });
  await expect(saved).toContainText('Geography + Science');
  await page.reload();
  await expect(saved).toBeVisible();
  await saved.locator('.saved-focus-play').click();
  await expect(page.locator('.question-category')).toContainText(/Geography|Science/);
  await page.locator('.play-meta').getByRole('button', { name: 'Home' }).click();
  await saved.getByRole('button', { name: 'Remove Earth and labs' }).click();
  await expect(saved).toHaveCount(0);
  await page.reload();
  await expect(page.locator('.saved-focus-item')).toHaveCount(0);
});

test('long saved-focus names wrap inside the mobile notification', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 660 });
  await page.goto('/');
  const name = 'A'.repeat(40);
  await page.getByText('Save this mix as a preset').click();
  await page.locator('#focus-preset-name').fill(name);
  await page.getByRole('button', { name: 'Save focus' }).click();
  await expect(page.locator('.toast')).toContainText(name);
  const dimensions = await page.locator('.toast span').evaluate((element) => ({
    textFits: element.scrollWidth <= element.clientWidth + 1,
    documentFits: document.documentElement.scrollWidth <= window.innerWidth + 2,
  }));
  expect(dimensions).toEqual({ textFits: true, documentFits: true });
});

test('daily challenge resets across Eastern midnight without a reload', async ({ page }) => {
  await page.clock.install({ time: new Date('2026-12-03T04:59:50.000Z') });
  await page.goto('/');
  await page.evaluate(() => localStorage.setItem('odd-one-daily-v1', JSON.stringify({ '2026-12-02': true })));
  await page.reload();
  await expect(page.getByRole('button', { name: 'Daily complete' })).toBeDisabled();
  await expect(page.locator('.daily-card-top strong')).toHaveText('2026-12-02');

  await page.clock.fastForward(20_000);
  await expect(page.locator('.daily-card-top strong')).toHaveText('2026-12-03');
  await expect(page.getByRole('button', { name: 'Play today’s seven' })).toBeEnabled();
});
