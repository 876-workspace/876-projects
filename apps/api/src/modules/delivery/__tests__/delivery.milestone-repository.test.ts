import { expect, it, vi } from 'vitest'
import {
  listRunExecutionEvidence,
  listRunReportEvidence,
} from '../delivery.milestone-repository.js'

it('scopes Execution and Report evidence to the tenant and requested Runs', async () => {
  const execution = { findMany: vi.fn().mockResolvedValue([]) }
  const executionReport = { findMany: vi.fn().mockResolvedValue([]) }
  const db = { execution, executionReport } as unknown as NonNullable<
    Parameters<typeof listRunExecutionEvidence>[2]
  >
  await listRunExecutionEvidence('tenant', ['run'], db)
  await listRunReportEvidence('tenant', ['run'], db)
  expect(execution.findMany).toHaveBeenCalledWith(
    expect.objectContaining({
      where: { tenantId: 'tenant', runId: { in: ['run'] } },
    })
  )
  expect(executionReport.findMany).toHaveBeenCalledWith(
    expect.objectContaining({
      where: {
        tenantId: 'tenant',
        execution: { tenantId: 'tenant', runId: { in: ['run'] } },
      },
    })
  )
})
