import { defineConfig, devices } from '@playwright/test';

/**
 * End-to-end tests run against the production build: the backend serves frontend/dist,
 * using a throwaway SQLite database seeded with the demo account.
 *   npm run build && npm run test:e2e
 */
export default defineConfig({
  testDir: '.',
  outputDir: './.results',
  timeout: 45_000,
  fullyParallel: false,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['github'], ['html', { outputFolder: './.report', open: 'never' }]] : 'list',
  use: {
    baseURL: 'http://localhost:4100',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'] }, testIgnore: /(responsive|screenshots)\.spec\.ts/ },
    { name: 'mobile', use: { ...devices['Pixel 7'] }, testMatch: /responsive\.spec\.ts/ },
    { name: 'screenshots', use: { ...devices['Desktop Chrome'] }, testMatch: /screenshots\.spec\.ts/ },
  ],
  webServer: {
    command: 'node --import tsx tests/e2e/server.ts',
    cwd: '../..',
    url: 'http://localhost:4100/api/health',
    reuseExistingServer: !process.env.CI,
    timeout: 60_000,
    env: { NODE_ENV: 'development', PORT: '4100', SQLITE_PATH: './data/e2e.db', LOCAL_UPLOAD_DIR: './data/e2e-uploads', DEMO_MODE: 'true', IN_PROCESS_SCHEDULER: 'false', PUBLIC_APP_URL: 'http://localhost:4100' },
  },
});
