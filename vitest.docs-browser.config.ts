import { resolve } from 'node:path'
import react from '@vitejs/plugin-react'
import { playwright } from '@vitest/browser-playwright'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  plugins: [react()],
  define: { 'process.env': '{}' },
  resolve: {
    conditions: ['projects-source'],
    tsconfigPaths: true,
    alias: {
      '@': resolve('./src'),
      'server-only': resolve(
        './node_modules/next/dist/compiled/server-only/empty.js'
      ),
      'next/navigation': resolve('./node_modules/next/navigation.js'),
    },
  },
  test: {
    include: [
      'src/features/docs/components/docs-hub.browser.test.tsx',
      'src/features/docs/components/docs-publications.browser.test.tsx',
    ],
    browser: {
      enabled: true,
      headless: true,
      instances: [{ browser: 'chromium', name: 'docs-hub-browser' }],
      provider: playwright({
        launchOptions: { args: ['--no-sandbox', '--disable-dev-shm-usage'] },
      }),
      screenshotFailures: false,
    },
    testTimeout: 60_000,
    hookTimeout: 60_000,
  },
})
