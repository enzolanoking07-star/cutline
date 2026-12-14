import { expect, type Page } from '@playwright/test';

/** Collects uncaught page errors; assert with expectNoErrors at the end of a test. */
export function trackErrors(page: Page) {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('dialog', (d) => d.accept());
  // Demo photos come from external hosts; don't depend on the network.
  page.route(/^https:\/\/(images\.unsplash\.com|randomuser\.me)\//, (r) => r.abort());
  return { expectNoErrors: () => expect(errors, errors.join('\n')).toEqual([]) };
}

/**
 * Clicks the visible, topmost element whose text (or aria-label) matches. React Native
 * Web keeps hidden tab screens mounted, so plain text locators can hit invisible copies.
 */
export async function tap(page: Page, text: string | RegExp, opts: { label?: boolean; wait?: number } = {}) {
  const pt = await page.evaluate(
    ({ src, isRe, label }) => {
      const re = isRe ? new RegExp(src) : null;
      const match = (s: string | null) => (s === null ? false : re ? re.test(s) : s === src);
      const els = [...document.querySelectorAll<HTMLElement>(label ? '[aria-label]' : 'div,span,button,a')].filter((e) =>
        label ? match(e.getAttribute('aria-label')) : match(e.textContent?.trim() ?? null) && ![...e.children].some((c) => match(c.textContent?.trim() ?? null)),
      );
      for (const el of els) {
        el.scrollIntoView({ block: 'center' });
        const r = el.getBoundingClientRect();
        if (!r.width) continue;
        const x = r.left + r.width / 2;
        const y = r.top + r.height / 2;
        const top = document.elementFromPoint(x, y);
        if (top && (el.contains(top) || top.contains(el))) return { x, y };
      }
      return null;
    },
    { src: text instanceof RegExp ? text.source : text, isRe: text instanceof RegExp, label: !!opts.label },
  );
  if (!pt) throw new Error(`Nothing clickable matches ${String(text)}`);
  await page.mouse.click(pt.x, pt.y);
  await page.waitForTimeout(opts.wait ?? 700);
}

export async function fill(page: Page, label: string, value: string) {
  await page.locator(`input[aria-label="${label}"]:visible, textarea[aria-label="${label}"]:visible`).last().fill(value);
}

export async function visible(page: Page, text: string | RegExp) {
  await expect(page.getByText(text).filter({ visible: true }).first()).toBeVisible();
}

export const PASSWORD = 'demo1234';

/** Signs in through the guest flow (demo data lives in memory, so never reload mid-test). */
export async function signIn(page: Page, email: string) {
  await tap(page, 'Bokningar');
  await tap(page, 'Logga in');
  await fill(page, 'E-post', email);
  await fill(page, 'Lösenord', PASSWORD);
  await tap(page, 'Logga in', { wait: 1800 });
}

export async function signOutFromProfile(page: Page, tab: 'Profil' | 'Min profil') {
  await tap(page, tab, { wait: 1000 });
  // Barbers: sign-out lives on the Konto tab of "Min profil".
  if (tab === 'Min profil') await tap(page, 'Konto', { wait: 600 });
  await tap(page, 'Logga ut', { wait: 1500 });
}

export async function start(page: Page) {
  await page.goto('/');
  await visible(page, 'Hitta en frisör');
  await tap(page, 'Hitta en frisör', { wait: 1500 });
}
