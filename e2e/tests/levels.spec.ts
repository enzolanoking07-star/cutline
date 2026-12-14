import { expect, test } from '@playwright/test';
import { signIn, start, tap, trackErrors, visible } from './helpers';

test('customers see levels; barbers see their progress and how to earn points', async ({ page }) => {
  const t = trackErrors(page);
  await start(page);

  // A long-standing, well-rated demo barber carries the top badge on the profile.
  await tap(page, 'Utforska');
  await tap(page, 'Adam Lindqvist', { wait: 1500 });
  await expect(page.locator('[aria-label="Nivå 5 av 5: Rekommenderad"]:visible').first()).toBeVisible();
  await tap(page, 'Tillbaka', { label: true, wait: 1000 }).catch(() => page.goBack());

  // The barber sees level, progress and the points table.
  await signIn(page, 'adam@example.com');
  await tap(page, 'Översikt', { wait: 1500 }).catch(() => {});
  await visible(page, 'Din nivå');
  await visible(page, 'Nivå 5');
  await tap(page, 'Så får du poäng', { label: true, wait: 600 });
  await visible(page, 'Genomförd bokning i appen');
  await visible(page, '+10');
  t.expectNoErrors();
});
