import { defineConfig, devices } from '@playwright/test';

/**
 * E2E config — points at the already-running dev server on :3000.
 * Start the app first: `npm run dev` (frontend) + backend on :3001.
 * `E2E_CHANNEL=chrome` uses the installed Chrome instead of Playwright's own.
 */
export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: 0,
  reporter: [['list']],
  use: {
    baseURL: process.env.E2E_BASE_URL || 'http://localhost:3000',
    trace: 'on-first-retry',
    screenshot: 'only-on-failure',
  },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'], channel: process.env.E2E_CHANNEL } },
  ],
});
