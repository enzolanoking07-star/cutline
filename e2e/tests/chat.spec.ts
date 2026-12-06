import { expect, test } from '@playwright/test';
import { fill, signIn, signOutFromProfile, start, tap, trackErrors, visible } from './helpers';

const shots = process.env.SHOTS_DIR;
const shot = async (page: import('@playwright/test').Page, name: string) => {
  if (shots) await page.screenshot({ path: `${shots}/${name}.png` });
};

test('customer asks to chat, barber accepts, they write to each other', async ({ page }) => {
  const t = trackErrors(page);
  await start(page);
  await signIn(page, 'oskar.holm@example.com');

  // Ask Adam to chat from his profile.
  await tap(page, 'Utforska');
  await tap(page, 'Adam Lindqvist', { wait: 1500 });
  await tap(page, 'Chatta med frisören', { label: true, wait: 1200 });
  await shot(page, '1-request');
  await tap(page, 'Skicka förfrågan', { wait: 600 });
  await visible(page, 'Skriv ett meddelande.');
  await fill(page, 'Ditt meddelande', 'Hej! Klipper du lockigt hår?');
  await tap(page, 'Skicka förfrågan', { wait: 1500 });
  await visible(page, /Din förfrågan är skickad/);
  await shot(page, '2-pending');
  await tap(page, /^Tillbaka/, { label: true, wait: 1000 }).catch(() => {});
  await tap(page, /^Tillbaka/, { label: true, wait: 1000 }).catch(() => {});
  await signOutFromProfile(page, 'Profil');

  // Adam sees the request under Meddelanden and accepts it.
  await tap(page, 'Hitta en frisör', { wait: 1500 });
  await signIn(page, 'adam@example.com');
  await tap(page, 'Meddelanden', { wait: 1500 });
  await visible(page, /Förfrågningar \(1\)/);
  await shot(page, '3-barber-inbox');
  await tap(page, /^Oläst: Oskar H\./, { label: true, wait: 1500 });
  await visible(page, /vill chatta med dig/);
  await shot(page, '4-barber-decide');
  await tap(page, 'Godkänn', { wait: 1200 });
  await fill(page, 'Meddelande', 'Ja, absolut! Välkommen in.');
  await tap(page, 'Skicka', { label: true, wait: 1200 });
  await expect(page.getByText('Ja, absolut! Välkommen in.').filter({ visible: true }).first()).toBeVisible();
  await shot(page, '5-chat');
  await tap(page, /^Tillbaka/, { label: true, wait: 1000 }).catch(() => {});
  await signOutFromProfile(page, 'Min profil');

  // Oskar gets the answer and replies.
  await tap(page, 'Hitta en frisör', { wait: 1500 });
  await signIn(page, 'oskar.holm@example.com');
  await tap(page, 'Meddelanden', { wait: 1500 });
  await visible(page, 'Ja, absolut! Välkommen in.');
  await tap(page, /^Oläst: Adam Lindqvist/, { label: true, wait: 1500 });
  await fill(page, 'Meddelande', 'Toppen, tack!');
  await tap(page, 'Skicka', { label: true, wait: 1200 });
  await expect(page.getByText('Toppen, tack!').filter({ visible: true }).first()).toBeVisible();
  await shot(page, '6-customer-chat');
  t.expectNoErrors();
});
