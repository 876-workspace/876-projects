import { defineConfig } from 'vitest/config'
import base from './vitest.config.js'

const databaseUrl =
  process.env.PROJECTS_ISSUES_TEST_DATABASE_URL ??
  'postgresql://postgres@127.0.0.1:55438/issues_foundation_test'
const target = new URL(databaseUrl)
if (
  target.hostname !== '127.0.0.1' ||
  target.port !== '55438' ||
  target.pathname !== '/issues_foundation_test'
) {
  throw new Error(
    'Issue DB tests require the isolated loopback issues_foundation_test database on port 55438.'
  )
}
export default defineConfig({
  ...base,
  test: {
    ...base.test,
    include: [
      'src/modules/issues/__tests__/*.integration.test.ts',
      'src/modules/issues/__tests__/blocks-relations-migration.test.ts',
    ],
    maxWorkers: 1,
    testTimeout: 60_000,
    hookTimeout: 60_000,
    env: {
      ...base.test?.env,
      PROJECTS_DATABASE_URL: databaseUrl,
      PROJECTS_ISSUES_DB_TESTS: '1',
    },
  },
})
