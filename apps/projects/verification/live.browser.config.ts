import { fileURLToPath } from 'node:url'
import react from '@vitejs/plugin-react'
import { playwright } from '@vitest/browser-playwright'
import { defineConfig } from 'vitest/config'
import { liveBrowserCommands } from './live.browser.commands'

export default defineConfig({
  root: fileURLToPath(new URL('..', import.meta.url)),
  plugins: [react()],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('../src', import.meta.url)),
      'next/image': fileURLToPath(new URL('./next-image.tsx', import.meta.url)),
      'next/link': fileURLToPath(new URL('./next-link.tsx', import.meta.url)),
    },
  },
  test: {
    include: [
      'verification/live.browser.test.tsx',
      'verification/live-recovery.browser.test.tsx',
    ],
    browser: {
      enabled: true,
      headless: true,
      instances: [{ browser: 'chromium' }, { browser: 'webkit' }],
      commands: liveBrowserCommands,
      provider: playwright(),
    },
    testTimeout: 60000,
  },
})
