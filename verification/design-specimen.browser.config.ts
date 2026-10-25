import { defineConfig } from 'vitest/config'
import liveConfig from './live.browser.config.js'

export default defineConfig({
  ...liveConfig,
  optimizeDeps: { include: ['next/navigation'] },
  test: {
    ...liveConfig.test,
    include: ['verification/design-specimen.browser.test.tsx'],
    browser: {
      ...liveConfig.test!.browser!,
      instances: [{ browser: 'chromium' }],
    },
  },
})
