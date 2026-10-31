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
    conditions: ['projects-source'],
    alias: {
      '@server': resolve(import.meta.dirname),
      'server-only': resolve(import.meta.dirname, './test/server-only.ts'),
    },
  },
  test: {
    server: { deps: { inline: [/^@876\/projects(?:\/|$)/] } },
    clearMocks: true,
    environment: 'node',
    globals: true,
    include: ['src/server/**/*.{test,spec}.ts'],
    setupFiles: ['./src/server/test/setup.ts'],
    // Set here rather than in a setup file: repositories import the database
    // client at module load, which throws when the connection string is
    // missing. Tests mock every repository, so nothing is ever dialed — the
    // closed port below only satisfies import-time client construction.
    env: {
      PROJECTS_DATABASE_URL: 'postgresql://test:test@127.0.0.1:1/test',
    },
    isolate: true,
  },
})
