import { expect, test } from '@playwright/test';
import { fill, signIn, start, tap, trackErrors, visible } from './helpers';

test('profile shows opening hours and free times; barber edits from a menu', async ({ page }) => {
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

  // Barber: "Min profil" is a menu; each row opens its own page with its own save.
  await signIn(page, 'adam@example.com');
  await tap(page, 'Min profil', { wait: 1500 });
  await visible(page, 'Din profil');
  await visible(page, 'Ditt jobb');
  await visible(page, 'Logga ut');
  await expect(page.getByText('Spara', { exact: true }).filter({ visible: true })).toHaveCount(0);

  await tap(page, 'Om dig', { wait: 1200 });
  await fill(page, 'Visningsnamn', 'Adam L');
  await tap(page, 'Spara', { wait: 800 });
  await tap(page, 'OK', { wait: 800 });
  await visible(page, 'Ditt jobb');
  await visible(page, 'Adam L');

  await tap(page, 'Arbetstider', { wait: 1200 });
  await visible(page, 'Måndag');
  await tap(page, 'Tillbaka', { label: true, wait: 800 }).catch(() => page.goBack());
  await tap(page, 'Var och vem du klipper', { wait: 1200 });
  await visible(page, 'Var klipper du?');
  await visible(page, 'Gatuadress');
  t.expectNoErrors();
});
