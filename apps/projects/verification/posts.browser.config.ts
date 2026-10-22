import { postsBrowserCommands } from './posts.browser.commands'
import { defineConfig } from 'vitest/config'
import base from './live.browser.config'
export default defineConfig({
  ...base,
  optimizeDeps: { include: ['next/navigation'] },
  test: {
    ...base.test,
    browser: { ...base.test?.browser, commands: postsBrowserCommands },
    include: ['verification/posts.browser.test.tsx'],
  },
})
