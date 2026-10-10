import react from '@vitejs/plugin-react'
import { playwright } from '@vitest/browser-playwright'
import { defineConfig } from 'vitest/config'

import { artifactFixtureServer } from './test/artifact-fixture-server'

export default defineConfig({
  plugins: [react(), artifactFixtureServer()],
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
    include: ['src/artifact/*.browser.test.tsx'],
    testTimeout: 120000,
    hookTimeout: 60000,
  },
})
