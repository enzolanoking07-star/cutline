import { expect, test } from '@playwright/test';
import { signIn, signOutFromProfile, start, tap, trackErrors, visible } from './helpers';

const bell = (page: import('@playwright/test').Page) =>
  page.locator('[aria-label^="Notiser"]:visible').first().getAttribute('aria-label');

test('guest can browse barbers without an account', async ({ page }) => {
  const t = trackErrors(page);
  await start(page);
  await tap(page, 'Utforska');
  await visible(page, 'Adam Lindqvist');
  await tap(page, 'Adam Lindqvist', { wait: 1200 });
  await visible(page, 'Boka tid');
  t.expectNoErrors();
});

test('request → barber accepts → customer is notified', async ({ page }) => {
  const t = trackErrors(page);
  await start(page);
  await signIn(page, 'oskar.holm@example.com');

  // Customer requests a haircut at the first available slot.
  await tap(page, 'Utforska');
  await tap(page, 'Adam Lindqvist');
  await tap(page, 'Boka tid');
  await tap(page, 'Klippning');
  // Walk the date strip until a day has a free slot (closed days and full days are skipped).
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
  await tap(page, 'Hos frisören');
  await tap(page, /^Skicka förfrågan /, { wait: 1200 });
  await tap(page, 'Visa mina bokningar');
  await signOutFromProfile(page, 'Profil');

  // Barber sees the request in notifications and accepts it.
  await tap(page, 'Hitta en frisör', { wait: 1500 });
  await signIn(page, 'adam@example.com');
  await tap(page, 'Översikt', { wait: 1500 }).catch(() => {});
  expect(await bell(page)).toMatch(/olästa/);
  await page.locator('[aria-label^="Notiser"]:visible').first().click();
  await page.locator('[aria-label^="Oläst: Ny bokningsförfrågan"]:visible').first().click();
  await page.waitForTimeout(1500);
  // Several demo requests may be pending; accept the one from Oskar (whichever sorts first depends on the time of day).
  const accept = await page.evaluate(() => {
    for (const el of document.querySelectorAll<HTMLElement>('[aria-label="Acceptera"]')) {
      const r = el.getBoundingClientRect();
      if (!r.width) continue;
      // The card is the largest ancestor that still holds only this one Acceptera button.
      let card: HTMLElement = el;
      while (card.parentElement && card.parentElement.querySelectorAll('[aria-label="Acceptera"]').length === 1) card = card.parentElement;
      if (card.textContent?.includes('Oskar')) {
        el.scrollIntoView({ block: 'center' });
        const b = el.getBoundingClientRect();
        return { x: b.left + b.width / 2, y: b.top + b.height / 2 };
      }
    }
    return null;
  });
  expect(accept, "Oskar's request with an Acceptera button").not.toBeNull();
  await page.mouse.click(accept!.x, accept!.y);
  await page.waitForTimeout(1500);
  await signOutFromProfile(page, 'Min profil');

  // Customer gets the confirmation and can mark everything read.
  await tap(page, 'Hitta en frisör', { wait: 1500 });
  await signIn(page, 'oskar.holm@example.com');
  await tap(page, 'Hem', { wait: 1500 });
  await page.locator('[aria-label^="Notiser"]:visible').first().click();
  await page.waitForTimeout(1200);
  await visible(page, /bekräftad/i);
  await tap(page, 'Markera alla som lästa', { label: true, wait: 1200 });
  await expect(page.locator('[aria-label^="Oläst: "]:visible')).toHaveCount(0);
  t.expectNoErrors();
});
