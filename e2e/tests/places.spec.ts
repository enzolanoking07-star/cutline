import { expect, test } from '@playwright/test';
import { fill, signIn, signOutFromProfile, start, tap, trackErrors, visible } from './helpers';

test('profile hides the street address and shows where the barber cuts', async ({ page }) => {
  const t = trackErrors(page);
  await start(page);
  await tap(page, 'Utforska');
  await tap(page, 'Adam Lindqvist', { wait: 1500 });
  await visible(page, 'Hemma hos dig');
  await visible(page, 'Exakt adress visas när bokningen är bekräftad.');
  expect(await page.getByText(/Götgatan/).filter({ visible: true }).count()).toBe(0);
  t.expectNoErrors();
});

test('customer books a home visit and the barber sees the address', async ({ page }) => {
  const t = trackErrors(page);
  await start(page);
  await signIn(page, 'oskar.holm@example.com');

  await tap(page, 'Utforska');
  await tap(page, 'Adam Lindqvist');
  await tap(page, 'Boka tid');
  await tap(page, 'Klippning');
  const dayLabels = await page.evaluate(() =>
    [...document.querySelectorAll('[aria-label]')]
      .map((e) => e.getAttribute('aria-label') ?? '')
      .filter((l) => /^(sön|mån|tis|ons|tor|fre|lör) \d{1,2} (jan|feb|mar|apr|maj|jun|jul|aug|sep|okt|nov|dec)$/.test(l)),
  );
  let picked = false;
  for (const day of [...new Set(dayLabels)].slice(0, 10)) {
    await tap(page, day, { label: true });
    try {
      await tap(page, / ledig$/, { label: true });
      picked = true;
      break;
    } catch {
      /* no free slot that day */
    }
  }
  expect(picked, 'a free slot in the next days').toBe(true);

  await tap(page, 'Hemma hos dig');
  await visible(page, 'Skriv din adress');
  await fill(page, 'Din adress', 'Ringvägen 1, lgh 1102');
  await tap(page, /^Skicka förfrågan /, { wait: 1200 });
  await visible(page, 'Förfrågan skickad');
  await visible(page, 'Hemma hos dig');
  await tap(page, 'Visa mina bokningar');
  await signOutFromProfile(page, 'Profil');

  await tap(page, 'Hitta en frisör', { wait: 1500 });
  await signIn(page, 'adam@example.com');
  await tap(page, 'Översikt', { wait: 1500 }).catch(() => {});
  await visible(page, 'Hemma hos kunden · Ringvägen 1, lgh 1102');
  t.expectNoErrors();
});
