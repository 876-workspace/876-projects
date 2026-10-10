// Cross-browser acceptance: the richdoc and artifact suites on WebKit and
// Firefox. Requires the browsers plus system libraries:
//   npx playwright install firefox
//   npx playwright install-deps webkit firefox
// Kept separate from the default Chromium configs so `test:browser` stays
// green on machines without those browsers installed.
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
      instances: [{ browser: 'webkit' }, { browser: 'firefox' }],
      provider: playwright(),
      screenshotFailures: false,
    },
    include: [
      'src/richdoc/*.browser.test.tsx',
      'src/artifact/*.browser.test.tsx',
    ],
    testTimeout: 120000,
    hookTimeout: 60000,
  },
})
