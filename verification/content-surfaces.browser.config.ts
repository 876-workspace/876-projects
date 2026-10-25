import { defineConfig } from 'vitest/config'
import liveConfig from './live.browser.config.js'

export default defineConfig({
  ...liveConfig,
  optimizeDeps: { include: ['next/navigation'] },
  test: {
    ...liveConfig.test,
    include: ['verification/content-surfaces.browser.test.tsx'],
  },
})
