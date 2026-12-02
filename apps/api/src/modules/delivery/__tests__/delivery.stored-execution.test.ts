import { describe, expect, it } from 'vitest'
import { executionConfigurationSchema } from '@876/projects/ai-runtime'
import { EXECUTION_STATUSES } from '@876/projects/contracts'
import { ZodError } from 'zod'

import { serializeExecution, type ExecutionRow } from '../delivery.serializers.js'

const CREATED_AT = 1787767200n

function executionRow(overrides: Record<string, unknown> = {}): ExecutionRow {
  return {
    id: 'agex_1',
    tenantId: 'ten_1',
    runId: 'imprun_1',
    stepId: null,
    briefId: null,
    parentExecutionId: null,
    sourceRef: null,
    harnessSessionId: null,
    modelProviderKey: null,
    gatewayProviderKey: null,
    role: 'implementer',
    harnessKey: 'codex-cli',
    harnessVersion: null,
    routeKey: null,
    rawProfile: null,
    modelKey: null,
    rawModelIdentifier: null,
    reasoningEffort: null,
    rawReasoningEffort: null,
    status: 'running',
    startedAt: CREATED_AT,
    finishedAt: null,
    exitCode: null,
    terminationReason: null,
    reportMarkdown: null,
    reportSummary: null,
    reportResult: null,
    accepted: false,
    acceptedAt: null,
    acceptedByUserId: null,
    acceptedByExecutionId: null,
    createdAt: CREATED_AT,
    updatedAt: CREATED_AT,
    ...overrides,
  } as ExecutionRow
}

const configuration = executionConfigurationSchema.parse({
  model: { modelKey: 'model-a', rawIdentifier: 'Model A' },
  harness: { harnessKey: 'codex-cli', version: null },
  route: { routeKey: null, rawProfile: null },
  options: [],
})

describe('stored execution serialization', () => {
  it.each([
    { changedPaths: ['src/a.ts'] },
    { acknowledgements: [] },
    { changedPaths: [], acknowledgements: [] },
  ])('reads session end data without a configuration: %j', (stored) => {
    const execution = serializeExecution(
      executionRow({ runtimeConfiguration: stored })
    )

    expect(execution.runtimeConfiguration).toBeNull()
  })

  it('keeps the configuration stored beside session end data', () => {
    const execution = serializeExecution(
      executionRow({
        runtimeConfiguration: {
          ...configuration,
          changedPaths: ['src/a.ts'],
          acknowledgements: [],
        },
      })
    )

    expect(execution.runtimeConfiguration).toEqual(configuration)
  })

  it.each([...EXECUTION_STATUSES, 'cancelled'])(
    'reads the stored status %s',
    (status) => {
      const execution = serializeExecution(executionRow({ status }))

      expect(execution.status).toBe(
        status === 'cancelled' ? 'canceled' : status
      )
    }
  )

  it.each([
    { status: 'not-a-status' },
    { runtimeConfiguration: { ...configuration, unexpected: true } },
  ])('reports an unreadable stored row as a server fault: %j', (overrides) => {
    let thrown: unknown
    try {
      serializeExecution(executionRow(overrides))
    } catch (error) {
      thrown = error
    }

    expect(thrown).toBeInstanceOf(Error)
    expect(thrown).not.toBeInstanceOf(ZodError)
  })
})
