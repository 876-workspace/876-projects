import { defineConfig, devices } from '@playwright/test'

const BASE_URL = 'http://localhost:3008'
const PHONE_VIEWPORT = { width: 390, height: 844 }

/**
 * Browser specs for 876 Projects. `public.spec.ts` covers the signed-out
 * boundary; `adaptive/` covers the adaptive layer through the development
 * gallery at /dev/adaptive, which needs no session (Console D14). The phone
 * projects run only the adaptive specs.
 */
export default defineConfig({
  testDir: './tests/ui/projects',
  fullyParallel: true,
  timeout: 60_000,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI
    ? [['github'], ['html', { open: 'never' }]]
    : [['list'], ['html', { open: 'never' }]],
  use: {
    baseURL: BASE_URL,
    colorScheme: 'light',
    locale: 'en-JM',
    reducedMotion: 'reduce',
    screenshot: 'only-on-failure',
    trace: 'on-first-retry',
  },
  projects: [
    {
      name: 'projects-desktop-chromium',
      use: {
        ...devices['Desktop Chrome'],
        viewport: { width: 1440, height: 900 },
      },
    },
    {
      name: 'projects-phone-android',
      testMatch: 'adaptive/**/*.spec.ts',
      use: { ...devices['Pixel 7'], viewport: PHONE_VIEWPORT },
    },
    {
      name: 'projects-phone-ios',
      testMatch: 'adaptive/**/*.spec.ts',
      use: { ...devices['iPhone 14'], viewport: PHONE_VIEWPORT },
    },
  ],
  webServer: {
    command: 'pnpm dev:web',
    url: `${BASE_URL}/no-access`,
    reuseExistingServer: !process.env.CI,
    timeout: 180_000,
  },
})
