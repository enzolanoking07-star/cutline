import { test } from '@playwright/test';
import { start, tap, trackErrors, visible } from './helpers';

test('customers can filter on women and see who a barber cuts', async ({ page }) => {
  const t = trackErrors(page);
  await start(page);
  await tap(page, 'Utforska', { wait: 1500 });
  await tap(page, 'Dam', { wait: 1500 });
  await visible(page, '1 frisör');
  await visible(page, 'Elin Berg');
  await tap(page, 'Elin Berg', { wait: 2500 });
  await visible(page, 'Klipper herr och dam');
  t.expectNoErrors();
});
