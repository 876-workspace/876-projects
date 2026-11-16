import { defineConfig, devices } from '@playwright/test'

/**
 * Docs acceptance specs (plan stripe-style-documentation §8). The app must
 * already run with fixture data; see fixtures.ts for the environment.
 */
export default defineConfig({
  testDir: '.',
  testMatch: 'stripe-docs.spec.ts',
  workers: 1,
  retries: 0,
  reporter: 'list',
  use: {
    ...devices['Desktop Chrome'],
    trace: 'off',
    deviceScaleFactor: 1,
  },
  projects: [{ name: 'chromium' }],
})
