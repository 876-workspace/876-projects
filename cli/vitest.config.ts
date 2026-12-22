import { defineConfig } from 'vitest/config'

// Tests must not see the agent session or the Rex server of the machine that
// runs them. The session's Projects credentials reach the live service, and
// live Rex workers fill a test daemon's worker limit.
for (const name of Object.keys(process.env))
  if (/^(PROJECTS_|CLAUDE|REX_)/.test(name)) delete process.env[name]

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
    env: {
      EIGHT76_SKIP_MCP_START_PROBE: '1',
      PROJECTS_DAEMON: 'off',
      // No server listens here, so a test daemon counts no host Rex workers.
      REX_HOME: '/nonexistent/876-test-rex',
      REX_RUNTIME_DIR: '/nonexistent/876-test-rex',
    },
    include: ['src/**/*.test.ts'],
  },
})
