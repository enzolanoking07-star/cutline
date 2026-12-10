import { expect, test } from '@playwright/test';

test('customer can search from any Swedish city', async ({ page }) => {
  await page.goto('/location');
  await expect(page.getByText('Eller välj en stad')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Göteborg' })).toBeVisible();
  await page.getByLabel('Sök stad').fill('lun');
  await page.getByRole('button', { name: 'Lund' }).click();
  await page.waitForURL(/\/home/);
  await expect(page.getByText('Nära Lund')).toBeVisible();
  await page.reload();
  await expect(page.getByText('Nära Lund')).toBeVisible();
  if (process.env.SHOTS_DIR) await page.screenshot({ path: `${process.env.SHOTS_DIR}/location.png` });
});
