import { defineConfig } from 'vitest/config'
import base from './vitest.config.js'

const databaseUrl =
  process.env.PROJECTS_PLANS_TEST_DATABASE_URL ??
  'postgresql://postgres@127.0.0.1:55438/plans_test'
const target = new URL(databaseUrl)
if (
  target.hostname !== '127.0.0.1' ||
  target.port !== '55438' ||
  target.pathname !== '/plans_test'
)
  throw new Error(
    'Plans persistence tests require the isolated loopback plans_test database on port 55438.'
  )

export default defineConfig({
  ...base,
  test: {
    ...base.test,
    include: [
      'src/server/modules/plans/__tests__/plans.integration.test.ts',
      'src/server/modules/plan-artifacts/__tests__/plan-artifacts.integration.test.ts',
      'src/server/modules/comments/__tests__/comments.integration.test.ts',
    ],
    maxWorkers: 1,
    env: {
      ...base.test?.env,
      PROJECTS_DATABASE_URL: databaseUrl,
      PROJECTS_PLANS_DB_TESTS: '1',
    },
  },
})
