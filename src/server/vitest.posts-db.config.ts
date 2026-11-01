import { defineConfig } from 'vitest/config'
import base from './vitest.config.js'
const databaseUrl =
  process.env.PROJECTS_POSTS_TEST_DATABASE_URL ??
  'postgresql://postgres:posts-test@127.0.0.1:55467/posts_test'
const target = new URL(databaseUrl)
if (
  process.env.PROJECTS_POSTS_TEST_DATABASE_URL &&
  (target.hostname !== '127.0.0.1' || target.pathname !== '/posts_test')
) {
  throw new Error(
    'Posts DB override requires an isolated loopback posts_test database.'
  )
}
export default defineConfig({
  ...base,
  test: {
    ...base.test,
    include: [
      'src/server/modules/discussions/__tests__/posts.persistence.integration.test.ts',
    ],
    maxWorkers: 1,
    env: {
      ...base.test?.env,
      PROJECTS_DATABASE_URL: databaseUrl,
      PROJECTS_POSTS_DB_TESTS: '1',
    },
  },
})
