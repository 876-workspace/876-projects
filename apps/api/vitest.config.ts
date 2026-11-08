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
      '@server': resolve(import.meta.dirname, './src'),
      'server-only': resolve(import.meta.dirname, './src/test/server-only.ts'),
    },
  },
  test: {
    server: { deps: { inline: [/^@876\/projects(?:\/|$)/] } },
    clearMocks: true,
    environment: 'node',
    globals: true,
    include: ['src/**/*.{test,spec}.ts'],
    setupFiles: ['./src/test/setup.ts'],
    // Set here rather than in a setup file: repositories import the database
    // client at module load, which throws when the connection string is
    // missing. Tests mock every repository, so nothing is ever dialed — the
    // closed port below only satisfies import-time client construction.
    env: {
      // Base-URL resolvers treat an ambient production NODE_ENV as a hosted
      // deployment and swap in the production API; tests must stay local.
      NODE_ENV: 'test',
      // Community now resolves an unset selector to `local`. These suites
      // exercise the hosted service-auth, entitlement and flag paths through
      // fakes, so they pin the hosted selectors; local-provider tests pass their
      // own environment to the configuration parser.
      IDENTITY_PROVIDER: '876',
      ENTITLEMENTS_PROVIDER: '876',
      FLAGS_PROVIDER: '876',
      STORAGE_PROVIDER: '876',
      BILLING_PROVIDER: '876',
      WORK_PROVIDER: '876',
      TIME_PROVIDER: '876',
      PROJECTS_DATABASE_URL: 'postgresql://test:test@127.0.0.1:1/test',
    },
    isolate: true,
  },
})
