import { test } from '@playwright/test';
import { fill, signIn, signOutFromProfile, start, tap, trackErrors, visible } from './helpers';

const shots = process.env.SHOTS_DIR;
const shot = async (page: import('@playwright/test').Page, name: string) => {
  if (shots) await page.screenshot({ path: `${shots}/${name}.png` });
};

test('customer posts a request, a barber answers, the customer picks it', async ({ page }) => {
  const t = trackErrors(page);
  await start(page);
  await signIn(page, 'oskar.holm@example.com');

  // Customer posts a request from the home screen.
  await tap(page, 'Hem', { wait: 1000 }).catch(() => {});
  await tap(page, 'Lägg en förfrågan', { label: true, wait: 1200 });
  await tap(page, 'Ny förfrågan', { wait: 1200 });
  await fill(page, 'Budget i kronor', '250');
  await fill(page, 'Område', 'Södermalm');
  await shot(page, 'cr-1-new');
  await tap(page, 'Skicka förfrågan', { wait: 1500 });
  await tap(page, 'OK', { wait: 800 });
  await visible(page, 'Inga svar än. Du får en notis när en frisör svarar.');
  await shot(page, 'cr-2-mine');
  await tap(page, /^Tillbaka/, { label: true, wait: 1000 }).catch(() => {});
  await signOutFromProfile(page, 'Profil');

  // Barber finds it under Jobb and answers.
  await tap(page, 'Hitta en frisör', { wait: 1500 });
  await signIn(page, 'adam@example.com');
  await tap(page, 'Jobb', { wait: 1500 });
  await visible(page, 'Budget 250 kr');
  await visible(page, 'Från Oskar H.');
  await shot(page, 'cr-3-barber-list');
  await tap(page, 'Svara', { wait: 1500 });
  await fill(page, 'Klockslag', '14:30');
  await fill(page, 'Pris i kronor', '230');
  await fill(page, 'Meddelande till kunden (valfritt)', 'Jag fixar det!');
  await shot(page, 'cr-4-answer');
  await tap(page, /^Skicka svar/, { wait: 1500 });
  await tap(page, 'OK', { wait: 1000 });
  await visible(page, /Du har svarat: 230 kr kl 14:30/);
  await signOutFromProfile(page, 'Min profil');

  // Customer sees the answer and picks Adam: it becomes a booking.
  await tap(page, 'Hitta en frisör', { wait: 1500 });
  await signIn(page, 'oskar.holm@example.com');
  await tap(page, 'Profil', { wait: 1000 });
  await tap(page, 'Mina förfrågningar', { wait: 1500 });
  await visible(page, '1 svar');
  await visible(page, '“Jag fixar det!”');
  await shot(page, 'cr-5-offers');
  await tap(page, 'Välj Adam', { wait: 1000 });
  await tap(page, 'Välj och boka', { wait: 1500 });
  await tap(page, 'OK', { wait: 1000 });
  await visible(page, 'Bokad');
  await shot(page, 'cr-6-booked');
  t.expectNoErrors();
});
