import { expect, test } from '@playwright/test';
import { fill, signIn, signOutFromProfile, start, tap, trackErrors, visible } from './helpers';

test('customer reviews a visit, reports a review, barber replies', async ({ page }) => {
  const t = trackErrors(page);
  await start(page);
  await signIn(page, 'oskar.holm@example.com');

  // Review a completed visit; the form validates the star rating first.
  await tap(page, 'History');
  await tap(page, 'Leave review', { wait: 1200 });
  await tap(page, 'Publish review', { wait: 600 });
  await tap(page, '4 stars', { label: true });
  await fill(page, 'Your review (optional)', 'Clean skin fade, relaxed vibe. Will come back.');
  await tap(page, 'Publish review', { wait: 1500 });
  await tap(page, 'Done', { wait: 1200 });
  await visible(page, /Reviewed/);

  // Report someone else's review on a barber profile.
  await tap(page, 'Explore');
  await tap(page, 'Adam Lindqvist', { wait: 1500 });
  await tap(page, /^Report review by /, { label: true, wait: 1200 });
  await tap(page, 'Fake or misleading');
  await fill(page, 'Details (optional)', 'Same text posted on several profiles.');
  await tap(page, 'Send report', { wait: 1200 });
  await visible(page, /report/i);
  await tap(page, 'Done', { wait: 1000 });
  await tap(page, 'Back', { label: true, wait: 1000 }).catch(() => {});
  await signOutFromProfile(page, 'Profile');

  // The barber replies publicly.
  await tap(page, 'Find a barber', { wait: 1500 });
  await signIn(page, 'adam@example.com');
  await tap(page, 'Dashboard', { wait: 1200 }).catch(() => {});
  await tap(page, 'Reviews and replies', { label: true, wait: 1500 });
  await tap(page, 'Reply', { wait: 800 });
  const label = await page.locator('textarea[aria-label^="Reply to "]:visible').first().getAttribute('aria-label');
  await fill(page, label!, 'Thanks a lot, see you next time!');
  await tap(page, 'Publish reply', { wait: 1500 });
  await expect(page.getByText('Thanks a lot, see you next time!').filter({ visible: true }).first()).toBeVisible();
  t.expectNoErrors();
});
