import { expect, test } from '@playwright/test';
import { signIn, signOutFromProfile, start, tap, trackErrors, visible } from './helpers';

const bell = (page: import('@playwright/test').Page) =>
  page.locator('[aria-label^="Notifications"]:visible').first().getAttribute('aria-label');

test('guest can browse barbers without an account', async ({ page }) => {
  const t = trackErrors(page);
  await start(page);
  await tap(page, 'Explore');
  await visible(page, 'Adam Lindqvist');
  await tap(page, 'Adam Lindqvist', { wait: 1200 });
  await visible(page, 'Book appointment');
  t.expectNoErrors();
});

test('request → barber accepts → customer is notified', async ({ page }) => {
  const t = trackErrors(page);
  await start(page);
  await signIn(page, 'oskar.holm@example.com');

  // Customer requests a haircut at the first available slot.
  await tap(page, 'Explore');
  await tap(page, 'Adam Lindqvist');
  await tap(page, 'Book appointment');
  await tap(page, 'Haircut');
  // Walk the date strip until a day has a free slot (closed days and full days are skipped).
  const dayLabels = await page.evaluate(() =>
    [...document.querySelectorAll('[aria-label]')]
      .map((e) => e.getAttribute('aria-label') ?? '')
      .filter((l) => /^(Mon|Tue|Wed|Thu|Fri|Sat|Sun) \w{3} \d{2} \d{4}$/.test(l)),
  );
  let picked = false;
  for (const day of [...new Set(dayLabels)].slice(0, 10)) {
    await tap(page, day, { label: true });
    try {
      await tap(page, / available$/, { label: true });
      picked = true;
      break;
    } catch {
      /* no free slot that day */
    }
  }
  expect(picked, 'a free slot in the next days').toBe(true);
  await tap(page, /^Request /, { wait: 1200 });
  await tap(page, 'View my bookings');
  await signOutFromProfile(page, 'Profile');

  // Barber sees the request in notifications and accepts it.
  await tap(page, 'Find a barber', { wait: 1500 });
  await signIn(page, 'adam@example.com');
  await tap(page, 'Dashboard', { wait: 1500 }).catch(() => {});
  expect(await bell(page)).toMatch(/unread/);
  await page.locator('[aria-label^="Notifications"]:visible').first().click();
  await page.locator('[aria-label^="Unread: New booking request"]:visible').first().click();
  await page.waitForTimeout(1500);
  await tap(page, 'Accept', { wait: 1500 });
  await signOutFromProfile(page, 'My profile');

  // Customer gets the confirmation and can mark everything read.
  await tap(page, 'Find a barber', { wait: 1500 });
  await signIn(page, 'oskar.holm@example.com');
  await tap(page, 'Home', { wait: 1500 });
  await page.locator('[aria-label^="Notifications"]:visible').first().click();
  await page.waitForTimeout(1200);
  await visible(page, /confirmed/i);
  await tap(page, 'Mark all as read', { label: true, wait: 1200 });
  await expect(page.locator('[aria-label^="Unread: "]:visible')).toHaveCount(0);
  t.expectNoErrors();
});
