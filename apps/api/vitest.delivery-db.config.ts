import { defineConfig } from 'vitest/config'
import base from './vitest.config.js'

const databaseUrl =
  process.env.PROJECTS_TEST_DATABASE_URL ??
  'postgresql://postgres@127.0.0.1:55438/delivery_test'
const target = new URL(databaseUrl)
if (
  target.hostname !== '127.0.0.1' ||
  target.port !== '55438' ||
  target.pathname !== '/delivery_test'
) {
  throw new Error(
    'Delivery DB tests require the isolated loopback delivery_test database on port 55438.'
  )
}

export default defineConfig({
  ...base,
  test: {
    ...base.test,
    include: [
      'src/modules/delivery/__tests__/delivery.orchestrator.integration.test.ts',
      'src/modules/delivery/__tests__/delivery.finalization.integration.test.ts',
      'src/modules/module-state/module-state.migration.integration.test.ts',
      'src/modules/delivery/__tests__/delivery.historical.integration.test.ts',
      'src/modules/software/software.obligation.integration.test.ts',
      'src/modules/delivery/__tests__/delivery.worker-auth.integration.test.ts',
      'src/modules/guidance/guidance.integration.test.ts',
      'src/modules/ai-catalog/__tests__/ai-catalog.integrity.integration.test.ts',
      'src/modules/delivery/__tests__/delivery.foundation.integration.test.ts',
      'src/modules/delivery/__tests__/delivery.policy-migration.integration.test.ts',
      'src/modules/reports/__tests__/reports-ai.integration.test.ts',
      'src/modules/delivery/__tests__/delivery.reports.integration.test.ts',
      'src/modules/delivery/__tests__/delivery.agent-delegation-lifecycle.integration.test.ts',
      'src/modules/delivery/__tests__/delivery.managed-delegations.integration.test.ts',
      'src/modules/delivery/__tests__/delivery.notices.integration.test.ts',
      'src/modules/delivery/__tests__/delivery.decision-migration.integration.test.ts',
      'src/modules/delivery/delivery.attribution-migration.integration.test.ts',
      'src/modules/delivery/delivery.usage-migration.integration.test.ts',
      'src/modules/delivery/delivery.usage-records.integration.test.ts',
      'src/modules/delivery/delivery.usage-money.integration.test.ts',
      'src/modules/delivery/delivery.usage-daily.integration.test.ts',
      'src/modules/delivery/delivery.usage-groupings.integration.test.ts',
      'src/modules/runtime/runtime.usage-telemetry.integration.test.ts',
      'src/modules/delivery/delivery.fleet-ownership.integration.test.ts',
      'src/modules/execution-requests/execution-request.integration.test.ts',
      'src/modules/delivery/__tests__/delivery.model-guidance.integration.test.ts',
      'src/modules/delivery/__tests__/delivery.publication-refresh.integration.test.ts',
      'src/modules/delivery/__tests__/delivery.one-brief.integration.test.ts',
      'src/modules/work-handoffs/__tests__/*.integration.test.ts',
      'src/modules/agent-sessions/__tests__/*.integration.test.ts',
      'src/modules/delivery/__tests__/delivery.fleet-read.integration.test.ts',
      'src/modules/delivery/__tests__/delivery.run-auto-close.integration.test.ts',
      'src/modules/delivery/__tests__/delivery.run-list.integration.test.ts',
      'src/modules/delivery/__tests__/delivery.phase-issues.integration.test.ts',
      'src/modules/delivery/__tests__/delivery.plan-approval.integration.test.ts',
      'src/modules/delivery/__tests__/delivery.decision-phases.integration.test.ts',
      'src/modules/issue-claims/issue-claim.race.integration.test.ts',
    ],
    maxWorkers: 1,
    env: {
      ...base.test?.env,
      PROJECTS_DATABASE_URL: databaseUrl,
      PROJECTS_DELIVERY_DB_TESTS: '1',
    },
  },
})
