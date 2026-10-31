import { defineConfig } from 'vitest/config'
import base from './vitest.config.js'
// Point COORDINATION_TEST_DATABASE_URL at an isolated, migrated database.
const databaseUrl =
  process.env.COORDINATION_TEST_DATABASE_URL ??
  'postgresql://postgres:coordination-test@127.0.0.1:55468/coordination_test'
export default defineConfig({
  ...base,
  test: {
    ...base.test,
    include: [
      'src/server/modules/coordination/__tests__/coordination.persistence.integration.test.ts',
    ],
    maxWorkers: 1,
    env: {
      ...base.test?.env,
      PROJECTS_DATABASE_URL: databaseUrl,
      PROJECTS_COORDINATION_DB_TESTS: '1',
    },
  },
})
