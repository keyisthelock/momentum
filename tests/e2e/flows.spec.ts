import { expect, type Page, test } from '@playwright/test';

const unique = () => `e2e${Date.now()}${Math.floor(Math.random() * 1000)}@example.com`;

function trackConsole(page: Page) {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  return errors;
}

async function register(page: Page, email: string) {
  await page.goto('/register');
  await page.getByLabel('Name').fill('Test Student');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill('a strong pass phrase');
  await page.getByRole('button', { name: 'Create account' }).click();
  await page.waitForURL((url) => url.pathname === '/habits');
}

test('landing page has the tagline and works signed out', async ({ page }) => {
  const errors = trackConsole(page);
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Become better, one day at a time.');
  await page.getByRole('button', { name: /Complete Read 20 pages/ }).click(); // interactive preview
  await expect(page.getByRole('img', { name: /1 of 4 habits done/ })).toBeVisible();
  expect(errors).toEqual([]);
});

test('full journey: register → habits → complete → journal → goals → settings → delete', async ({ page }) => {
  const errors = trackConsole(page);
  const email = unique();
  await register(page, email);

  // Create a measurable habit from the auto-opened dialog.
  const dialog = page.getByRole('dialog', { name: 'New habit' });
  await dialog.getByLabel('Name').fill('Drink water');
  await dialog.getByRole('button', { name: /Count/ }).click();
  await dialog.getByLabel('Daily target').fill('8');
  await dialog.getByLabel('Unit').fill('glasses');
  await dialog.getByRole('button', { name: 'Add reminder' }).click();
  await page.getByRole('button', { name: 'Create habit' }).click();
  await expect(page.getByRole('link', { name: 'Drink water' })).toBeVisible();

  // Validation
  await page.getByRole('button', { name: 'New habit' }).first().click();
  await page.getByRole('button', { name: 'Create habit' }).click();
  await expect(page.getByText('Give your habit a name')).toBeVisible();
  await page.keyboard.press('Escape');

  // Complete it on the dashboard.
  await page.goto('/dashboard');
  const add = page.getByRole('button', { name: 'Add one to Drink water' });
  for (let i = 0; i < 8; i++) await add.click();
  await expect(page.getByRole('img', { name: '1 of 1 habits done today' })).toBeVisible();
  await expect(page.getByText('First Step').first()).toBeVisible(); // achievement celebration

  // Mood + journal
  await page.getByRole('radio', { name: 'Good', exact: true }).click();
  await expect(page.getByRole('radio', { name: 'Good', exact: true })).toHaveAttribute('aria-checked', 'true');
  await page.goto('/journal');
  await page.locator('#reflection').fill('Water before coffee worked.');
  await page.getByRole('button', { name: 'Save reflection' }).click();
  await expect(page.getByText('Reflection saved')).toBeVisible();

  // Goals
  await page.goto('/goals');
  await page.getByRole('button', { name: 'Create a goal' }).click();
  await page.getByLabel('Goal', { exact: true }).fill('Stay hydrated for a month');
  await page.getByLabel('Milestone 1').fill('First week');
  await page.getByRole('button', { name: 'Create goal' }).click();
  await page.getByRole('checkbox', { name: 'First week' }).click();
  await expect(page.getByText('100%')).toBeVisible();

  // Charts update from real data.
  await page.goto('/analytics');
  await expect(page.getByText('1 all time')).toBeVisible();

  // Settings persist.
  await page.goto('/settings');
  await page.getByRole('switch', { name: 'Show streaks' }).click();
  await page.reload();
  await expect(page.getByRole('switch', { name: 'Show streaks' })).toHaveAttribute('aria-checked', 'false');

  // Delete the account.
  await page.getByRole('button', { name: 'Delete account' }).click();
  await page.getByLabel('Enter your password to confirm').fill('a strong pass phrase');
  await page.getByRole('button', { name: 'Delete everything' }).click();
  await page.waitForURL('/');
  await page.goto('/login');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill('a strong pass phrase');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByText('Incorrect email or password.')).toBeVisible();

  expect(errors.filter((e) => !/401/.test(e))).toEqual([]);
});

test('demo mode: every page renders without console errors', async ({ page }) => {
  const errors = trackConsole(page);
  await page.goto('/login?demo=1');
  await page.getByRole('button', { name: 'Open the demo' }).click();
  await page.waitForURL('**/dashboard');
  await expect(page.getByText(/exploring the demo account/)).toBeVisible();
  for (const p of ['/habits', '/calendar', '/analytics', '/insights', '/achievements', '/focus', '/journal', '/goals', '/notifications', '/profile', '/settings']) {
    await page.goto(p);
    await expect(page.locator('main h1')).toBeVisible();
  }
  await page.goto('/insights');
  await expect(page.getByText('Why:').first()).toBeVisible();
  expect(errors).toEqual([]);
});

test('users cannot see each other’s data', async ({ browser }) => {
  const a = await (await browser.newContext()).newPage();
  await register(a, unique());
  await a.keyboard.press('Escape');
  const created = await a.evaluate(async () => {
    const c = (await (await fetch('/api/auth/csrf')).json()).csrfToken;
    const r = await fetch('/api/habits', { method: 'POST', headers: { 'content-type': 'application/json', 'x-csrf-token': c }, body: JSON.stringify({ name: 'Secret habit', icon: 'lock', color: '#111111', type: 'boolean', schedule: { frequency: 'daily' } }) });
    return r.json();
  });
  const b = await (await browser.newContext()).newPage();
  await register(b, unique());
  await b.goto(`/habits/${created.id}`);
  await expect(b.getByText('This habit doesn’t exist or isn’t yours.')).toBeVisible();
  const status = await b.evaluate(async (id) => (await fetch(`/api/habits/${id}`)).status, created.id);
  expect(status).toBe(404);
});

test('keyboard: dialogs trap focus and close with Escape', async ({ page }) => {
  await register(page, unique());
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  for (let i = 0; i < 40; i++) await page.keyboard.press('Tab');
  expect(await page.evaluate(() => !!document.activeElement?.closest('[role=dialog]'))).toBe(true);
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
});
