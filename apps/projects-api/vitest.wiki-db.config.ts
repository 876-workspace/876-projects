import { defineConfig } from 'vitest/config'
import base from './vitest.config'

const databaseUrl =
  process.env.PROJECTS_WIKI_TEST_DATABASE_URL ??
  'postgresql://postgres@127.0.0.1:55438/wiki_test'
const target = new URL(databaseUrl)
if (
  target.hostname !== '127.0.0.1' ||
  target.port !== '55438' ||
  target.pathname !== '/wiki_test'
)
  throw new Error(
    'Wiki persistence tests require the isolated loopback wiki_test database on port 55438.'
  )

export default defineConfig({
  ...base,
  test: {
    ...base.test,
    include: [
      'src/modules/wiki/__tests__/wiki.rich-content.integration.test.ts',
      'src/modules/wiki/__tests__/wiki.lineage.integration.test.ts',
      'src/modules/plan-artifacts/__tests__/plan-artifacts.integration.test.ts',
      'src/modules/comments/__tests__/comments.integration.test.ts',
    ],
    maxWorkers: 1,
    env: {
      ...base.test?.env,
      PROJECTS_DATABASE_URL: databaseUrl,
      PROJECTS_WIKI_DB_TESTS: '1',
    },
  },
})
