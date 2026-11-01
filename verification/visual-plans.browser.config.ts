import { defineConfig } from 'vitest/config'
import liveConfig from './live.browser.config.js'
import { visualPlansBrowserCommands } from './visual-plans.browser.commands.js'

export default defineConfig({
  ...liveConfig,
  optimizeDeps: { include: ['next/navigation'] },
  test: {
    ...liveConfig.test,
    include: ['verification/visual-plans.browser.test.tsx'],
    browser: {
      ...liveConfig.test!.browser!,
      ui: false,
      commands: visualPlansBrowserCommands,
      instances: [{ browser: 'chromium' }],
    },
  },
})
