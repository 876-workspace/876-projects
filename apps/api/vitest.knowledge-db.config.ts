import { defineConfig } from 'vitest/config'
import base from './vitest.config.js'

const databaseUrl = process.env.PROJECTS_TEST_DATABASE_URL
if (!databaseUrl || new URL(databaseUrl).hostname !== '127.0.0.1')
  throw new Error(
    'Knowledge DB tests need PROJECTS_TEST_DATABASE_URL on a loopback test database.'
  )

export default defineConfig({
  ...base,
  test: {
    ...base.test,
    include: [
      'src/modules/software/knowledge.integration.test.ts',
      'src/modules/delivery/__tests__/delivery.one-brief.integration.test.ts',
      'src/modules/delivery/__tests__/delivery.decision-migration.integration.test.ts',
      'src/http/__tests__/project-access-matrix.integration.test.ts',
      'src/scripts/__tests__/merge-comm-cloud-into-proj.integration.test.ts',
    ],
    maxWorkers: 1,
    env: {
      ...base.test?.env,
      PROJECTS_DATABASE_URL: databaseUrl,
      PROJECTS_KNOWLEDGE_DB_TESTS: '1',
      PROJECTS_DELIVERY_DB_TESTS: '1',
    },
  },
})
