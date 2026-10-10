import react from '@vitejs/plugin-react'
import { playwright } from '@vitest/browser-playwright'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  plugins: [react()],
  test: {
    globals: true,
    browser: {
      enabled: true,
      headless: true,
      instances: [{ browser: 'chromium' }],
      provider: playwright({
        launch: {
          args: ['--no-sandbox', '--disable-dev-shm-usage'],
        },
      } as never),
      screenshotFailures: false,
    },
    include: ['src/richdoc/*.browser.test.tsx'],
    testTimeout: 120000,
    hookTimeout: 60000,
  },
})
