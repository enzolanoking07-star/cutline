import { expect, test } from '@playwright/test';
import { signIn, start, tap, trackErrors, visible } from './helpers';

test('profile shows opening hours and free times; barber edits in tabs', async ({ page }) => {
  const t = trackErrors(page);
  await start(page);

  // Public profile: opening hours and a real next free time for a guest.
  await tap(page, 'Utforska');
  await tap(page, 'Adam Lindqvist', { wait: 1800 });
  await visible(page, 'Öppettider');
  await visible(page, /Öppet nu|Stängt/);
  await visible(page, 'Bilder på mitt arbete');
  await expect(page.getByText('Inga lediga tider de närmaste två veckorna.').filter({ visible: true })).toHaveCount(0);
  await visible(page, /Ledig idag|Nästa lediga tid/);
  await tap(page, 'Tillbaka', { label: true, wait: 1000 }).catch(() => page.goBack());

  // Barber: tabs split the long form.
  await signIn(page, 'adam@example.com');
  await tap(page, 'Min profil', { wait: 1500 });
  await visible(page, 'Om dig');
  await tap(page, 'Tjänster och tider', { wait: 600 });
  await visible(page, 'Arbetstider');
  await expect(page.getByText('Om dig', { exact: true }).filter({ visible: true })).toHaveCount(0);
  await tap(page, 'Konto', { wait: 600 });
  await visible(page, 'Logga ut');
  await expect(page.getByText('Spara ändringar').filter({ visible: true })).toHaveCount(0);
  t.expectNoErrors();
});
