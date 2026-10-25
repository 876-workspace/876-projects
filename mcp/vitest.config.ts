import { resolve } from 'node:path'

import { defineConfig } from 'vitest/config'

export default defineConfig({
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
    clearMocks: true,
    environment: 'node',
    globals: true,
    include: ['src/**/*.{test,spec}.ts'],
    isolate: true,
  },
})
