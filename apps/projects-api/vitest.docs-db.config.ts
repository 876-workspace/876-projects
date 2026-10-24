import { defineConfig } from 'vitest/config'
import base from './vitest.config'

const databaseUrl =
  process.env.PROJECTS_DOCS_TEST_DATABASE_URL ??
  'postgresql://postgres@127.0.0.1:55438/docs_test'
const target = new URL(databaseUrl)
if (
  target.hostname !== '127.0.0.1' ||
  target.port !== '55438' ||
  target.pathname !== '/docs_test'
)
  throw new Error(
    'Docs persistence tests require the isolated loopback docs_test database on port 55438.'
  )

export default defineConfig({
  ...base,
  test: {
    ...base.test,
    include: [
      'src/modules/docs/__tests__/docs.migration.integration.test.ts',
      'src/modules/docs/__tests__/docs.units.integration.test.ts',
      'src/modules/docs/__tests__/docs.truth.integration.test.ts',
      'src/modules/docs/__tests__/progressive-docs.integration.test.ts',
      'src/modules/docs/__tests__/docs.persistence.integration.test.ts',
      'src/modules/docs/__tests__/docs.reader-policy.integration.test.ts',
      'src/modules/software/software-binding-moves.integration.test.ts',
    ],
    maxWorkers: 1,
    env: {
      ...base.test?.env,
      PROJECTS_DATABASE_URL: databaseUrl,
      PROJECTS_DOCS_DB_TESTS: '1',
    },
  },
})
