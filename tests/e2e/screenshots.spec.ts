/**
 * Generates the README product screenshots from the demo account:
 *   npm run build && npm run screenshots
 * Output: docs/screenshots/*.png
 */
import { test } from '@playwright/test';

const PAGES = ['dashboard', 'habits', 'analytics', 'insights', 'achievements', 'journal', 'focus'];

for (const theme of ['dark', 'light'] as const) {
  test(`screenshots (${theme})`, async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 960 });
    await page.goto('/');
    await page.screenshot({ path: `docs/screenshots/landing-${theme}.png` });
    await page.goto('/login?demo=1');
    await page.getByRole('button', { name: 'Open the demo' }).click();
    await page.waitForURL('**/dashboard');
    await page.evaluate(async (t) => {
      const c = (await (await fetch('/api/auth/csrf')).json()).csrfToken;
      await fetch('/api/users/me/preferences', { method: 'PATCH', headers: { 'content-type': 'application/json', 'x-csrf-token': c }, body: JSON.stringify({ theme: t }) });
    }, theme);
    for (const p of PAGES) {
      await page.goto(`/${p}`);
      await page.waitForLoadState('networkidle');
      await page.waitForTimeout(600);
      await page.screenshot({ path: `docs/screenshots/${p}-${theme}.png` });
    }
  });
}
