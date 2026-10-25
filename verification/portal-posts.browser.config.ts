import { defineConfig } from 'vitest/config'
import base from './live.browser.config.js'
export default defineConfig({
  ...base,
  test: {
    ...base.test,
    include: ['verification/portal-posts.browser.test.tsx'],
  },
})
