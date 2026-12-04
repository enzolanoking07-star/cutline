import { expect, test } from '@playwright/test';
import { fill, signIn, signOutFromProfile, start, tap, trackErrors, visible } from './helpers';

test('customer reviews a visit, reports a review, barber replies', async ({ page }) => {
  const t = trackErrors(page);
  await start(page);
  await signIn(page, 'oskar.holm@example.com');

  // Review a completed visit; the form validates the star rating first.
  await tap(page, 'Historik');
  await tap(page, 'Lämna recension', { wait: 1200 });
  await tap(page, 'Publicera recension', { wait: 600 });
  await tap(page, '4 stjärnor', { label: true });
  await fill(page, 'Din recension (valfritt)', 'Clean skin fade, relaxed vibe. Will come back.');
  await tap(page, 'Publicera recension', { wait: 1500 });
  await tap(page, 'Klart', { wait: 1200 });
  await visible(page, /Recenserad/);

  // Report someone else's review on a barber profile.
  await tap(page, 'Utforska');
  await tap(page, 'Adam Lindqvist', { wait: 1500 });
  await tap(page, /^Anmäl recension av /, { label: true, wait: 1200 });
  await tap(page, 'Falskt eller vilseledande');
  await fill(page, 'Detaljer (valfritt)', 'Same text posted on several profiles.');
  await tap(page, 'Skicka anmälan', { wait: 1200 });
  await visible(page, /anmälan/i);
  await tap(page, 'Klart', { wait: 1000 });
  await tap(page, 'Tillbaka', { label: true, wait: 1000 }).catch(() => {});
  await signOutFromProfile(page, 'Profil');

  // The barber replies publicly.
  await tap(page, 'Hitta en frisör', { wait: 1500 });
  await signIn(page, 'adam@example.com');
  await tap(page, 'Översikt', { wait: 1200 }).catch(() => {});
  await tap(page, 'Recensioner och svar', { label: true, wait: 1500 });
  await tap(page, 'Svara', { wait: 800 });
  const label = await page.locator('textarea[aria-label^="Svar till "]:visible').first().getAttribute('aria-label');
  await fill(page, label!, 'Thanks a lot, see you next time!');
  await tap(page, 'Publicera svar', { wait: 1500 });
  await expect(page.getByText('Thanks a lot, see you next time!').filter({ visible: true }).first()).toBeVisible();
  t.expectNoErrors();
});
