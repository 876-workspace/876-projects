import { defineConfig } from 'vitest/config'
import base from './vitest.config.js'

const databaseUrl =
  process.env.PROJECTS_PROJECTS_TEST_DATABASE_URL ??
  'postgresql://postgres@127.0.0.1:55438/projects_foundation_test'
const target = new URL(databaseUrl)
if (target.hostname !== '127.0.0.1' || target.port !== '55438') {
  throw new Error(
    'Project DB tests require an isolated database on loopback port 55438.'
  )
}
export default defineConfig({
  ...base,
  test: {
    ...base.test,
    include: [
      'src/modules/projects/__tests__/*.integration.test.ts',
      'src/modules/imports/__tests__/*.integration.test.ts',
      'src/modules/list-views/__tests__/*.integration.test.ts',
      'src/modules/coordination/__tests__/draft-context.integration.test.ts',
      'src/db/__tests__/*.integration.test.ts',
    ],
    maxWorkers: 1,
    testTimeout: 60_000,
    hookTimeout: 60_000,
    env: {
      ...base.test?.env,
      PROJECTS_DATABASE_URL: databaseUrl,
      PROJECTS_PROJECT_DB_TESTS: '1',
    },
  },
})
