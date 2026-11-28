import { resolve } from 'node:path'

import { defineConfig } from 'vitest/config'

export default defineConfig({
  // Worktrees have no built SDK, so externalized imports must also use source.
  ssr: {
    resolve: {
      conditions: ['projects-source'],
      externalConditions: ['projects-source'],
    },
  },
  resolve: {
    conditions: ['projects-source', 'react-server', 'node', 'import'],
    alias: {
      'server-only': resolve(
        import.meta.dirname,
        '../node_modules/next/dist/compiled/server-only/empty.js'
      ),
    },
  },
  test: {
    server: { deps: { inline: [/^@876\/projects(?:\/|$)/] } },
    setupFiles: ['./src/test-support/setup-env.ts'],
    clearMocks: true,
    environment: 'node',
    globals: true,
    include: ['src/**/*.{test,spec}.ts'],
    isolate: true,
  },
})
