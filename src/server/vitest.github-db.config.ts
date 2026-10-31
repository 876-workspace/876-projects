import { defineConfig } from 'vitest/config'
import base from './vitest.config.js'
const databaseUrl =
  process.env.PROJECTS_GITHUB_TEST_DATABASE_URL ??
  'postgresql://postgres@127.0.0.1:55438/github_integration_test_20261003'
const target = new URL(databaseUrl)
if (
  target.hostname !== '127.0.0.1' ||
  target.port !== '55438' ||
  target.pathname !== '/github_integration_test_20261003'
)
  throw new Error(
    'GitHub persistence tests require the isolated loopback github_integration_test_20261003 database on port 55438.'
  )
export default defineConfig({
  ...base,
  test: {
    ...base.test,
    include: [
      'src/server/modules/external-work-items/__tests__/external-work-items.integration.test.ts',
      'src/server/modules/code/__tests__/code.integration.test.ts',
    ],
    maxWorkers: 1,
    env: {
      ...base.test?.env,
      PROJECTS_DATABASE_URL: databaseUrl,
      PROJECTS_GITHUB_DB_TESTS: '1',
    },
  },
})
