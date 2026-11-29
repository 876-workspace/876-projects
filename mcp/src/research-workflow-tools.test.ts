import { afterEach, describe, expect, it, vi } from 'vitest'
import { buildProjectsMcpServerWithRegistry } from './server.js'
import { createClient, config } from './handlers.test-fixtures.js'
import type { Config } from './config.js'
import { callOperation } from './test-support/operations.js'

afterEach(() => vi.restoreAllMocks())

function connect(overrides: Partial<Config> = {}) {
  const { client: operator } = createClient()
  const { registry } = buildProjectsMcpServerWithRegistry(
    { ...config, ...overrides },
    operator
  )
  return { operator, registry }
}

describe('research workflow MCP adapters', () => {
  it('forwards template application to the owning Run service', async () => {
    const { operator, registry } = connect()
    const apply = vi
      .spyOn(operator.delivery.runs, 'applyWorkflow')
      .mockResolvedValue({ data: [], error: null })
    const result = await callOperation(registry, 'run.workflow_apply', {
      run: 'run',
      template: 'research-only',
    })
    expect(apply).toHaveBeenCalledWith(
      config.organizationId,
      'run',
      'research-only'
    )
    expect(result.structuredContent).toEqual({ briefs: [] })
  })
  it('forwards promotion errors without inventing a draft', async () => {
    const { operator, registry } = connect()
    const promote = vi
      .spyOn(operator.delivery.reports, 'promote')
      .mockResolvedValue({
        data: null,
        error: {
          code: 'projects/invalid-request',
          message: 'Only final research or design reports can be promoted.',
        },
      })
    const result = await callOperation(registry, 'execution.report_promote', {
      report: 'report',
    })
    expect(promote).toHaveBeenCalledWith(config.organizationId, 'report')
    expect(result.isError).toBe(true)
    expect(result.structuredContent).not.toHaveProperty('draft')
  })
  it('denies workflow and promotion operations to a delegated worker', async () => {
    const { operator, registry } = connect({
      principal: {
        role: 'worker',
        grant: { executionId: 'exec_own', runId: 'run_own' },
        capabilities: null,
        expiresAt: 9999999999,
      },
    })
    vi.spyOn(operator.delivery.executions, 'retrieve').mockResolvedValue({
      data: { status: 'running' },
      error: null,
    } as never)
    const apply = vi.spyOn(operator.delivery.runs, 'applyWorkflow')
    const promote = vi.spyOn(operator.delivery.reports, 'promote')
    const applied = await callOperation(registry, 'run.workflow_apply', {
      run: 'run',
      template: 'research-only',
    })
    const promoted = await callOperation(registry, 'execution.report_promote', {
      report: 'report',
    })
    expect(applied.isError).toBe(true)
    expect(promoted.isError).toBe(true)
    expect(apply).not.toHaveBeenCalled()
    expect(promote).not.toHaveBeenCalled()
  })
})
