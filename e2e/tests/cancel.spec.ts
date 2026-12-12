import { expect, test } from '@playwright/test';
import { signIn, start, tap, trackErrors, visible } from './helpers';

// Browsers (iOS Safari in particular) can block window.confirm silently, so the app must use its own dialog.
test('barber cancels an upcoming booking through the in-app dialog', async ({ page }) => {
  const t = trackErrors(page);
  let browserDialogs = 0;
  page.on('dialog', () => browserDialogs++);
  await start(page);
  await signIn(page, 'adam@example.com');
  await tap(page, 'Bokningar', { wait: 1200 });
  await tap(page, /^Kommande/, { wait: 1000 });
  const before = await page.getByText('Avboka tiden', { exact: true }).filter({ visible: true }).count();
  expect(before, 'an upcoming confirmed booking in the demo data').toBeGreaterThan(0);

  await tap(page, 'Avboka tiden');
  await visible(page, 'Avboka tiden?');
  // Keep it first: the dialog closes and nothing changes.
  await tap(page, 'Behåll');
  await expect(page.getByText('Avboka tiden?')).toHaveCount(0);

  await tap(page, 'Avboka tiden');
  await page.locator('[role="alert"]').getByText('Avboka tiden', { exact: true }).click();
  await page.waitForTimeout(1500);
  await expect(page.getByText('Avboka tiden', { exact: true }).filter({ visible: true })).toHaveCount(before - 1);
  expect(browserDialogs).toBe(0);
  t.expectNoErrors();
});
