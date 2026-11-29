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
  server: {
    proxy: {
      '/api/issues': {
        target: 'http://127.0.0.1:45589',
        rewrite: (path) =>
          path.replace(
            '/api/issues',
            '/v1/organizations/org_issue_browser_test/issues'
          ),
      },
    },
  },
  test: {
    include: [
      'src/features/projects/components/issue-foundation.browser.test.tsx',
    ],
    globalSetup: [
      './apps/api/src/modules/issues/__tests__/issue-browser.setup.js',
    ],
    browser: {
      enabled: true,
      headless: true,
      instances: [{ browser: 'chromium', name: 'issues-browser' }],
      provider: playwright({
        launchOptions: { args: ['--no-sandbox', '--disable-dev-shm-usage'] },
      }),
      screenshotFailures: false,
    },
    testTimeout: 60_000,
    hookTimeout: 60_000,
  },
})
