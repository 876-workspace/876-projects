import { defineConfig } from 'vitest/config'

export default defineConfig({
  // Worktrees have no built SDK, so externalized imports must also use source.
  ssr: {
    resolve: {
      conditions: ['projects-source'],
      externalConditions: ['projects-source'],
    },
  },
  resolve: { conditions: ['projects-source'] },
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
  },
})
