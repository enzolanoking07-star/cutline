import { expect, test } from '@playwright/test';
import { fill, start, tap, trackErrors, visible } from './helpers';

test('a customer can switch to a barber account and back', async ({ page }) => {
  const t = trackErrors(page);
  await start(page);
  await tap(page, 'Bokningar');
  await tap(page, 'Logga in');
  await tap(page, 'Skapa ett konto', { wait: 900 });
  await fill(page, 'För- och efternamn', 'Sam Byter');
  await fill(page, 'E-post', 'sam.byter@example.com');
  await fill(page, 'Lösenord', 'demo12345');
  await page.locator('[role="button"]:visible', { hasText: 'Skapa konto' }).last().click();
  await page.waitForTimeout(1500);
  await fill(page, 'Sexsiffrig kod', '123456');
  await tap(page, 'Verifiera', { wait: 2000 });

  // Customer -> barber: lands on the onboarding form
  await tap(page, 'Profil', { wait: 1000 });
  await tap(page, 'Byt till frisörkonto');
  await page.locator('[role="alert"]').getByText('Bli frisör', { exact: true }).click();
  await page.waitForTimeout(2000);
  await visible(page, 'Skapa din frisörprofil');

  // Barber (no profile yet) -> customer again
  await tap(page, 'Jag vill hellre vara kund');
  await page.locator('[role="alert"]').getByText('Byt till kund', { exact: true }).click();
  await page.waitForTimeout(2000);
  await expect(page.getByText('Skapa din frisörprofil').filter({ visible: true })).toHaveCount(0);
  await tap(page, 'Profil', { wait: 1000 });
  await visible(page, 'Byt till frisörkonto');
  t.expectNoErrors();
});
