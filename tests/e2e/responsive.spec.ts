import { expect, test } from '@playwright/test';

test('mobile: no horizontal overflow and bottom navigation works', async ({ page }) => {
  await page.goto('/login?demo=1');
  await page.getByRole('button', { name: 'Open the demo' }).click();
  await page.waitForURL('**/dashboard');
  for (const p of ['/dashboard', '/habits', '/analytics', '/journal', '/settings']) {
    await page.goto(p);
    await expect(page.locator('main h1')).toBeVisible();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow, `${p} overflows horizontally`).toBeLessThanOrEqual(1);
  }
  await page.getByRole('navigation', { name: 'Quick' }).getByRole('link', { name: 'Habits' }).click();
  await expect(page).toHaveURL(/\/habits$/);
  await page.getByRole('button', { name: 'Open menu' }).click();
  await expect(page.getByRole('complementary', { name: 'Menu' }).getByRole('link', { name: 'Goals' })).toBeVisible();
});
