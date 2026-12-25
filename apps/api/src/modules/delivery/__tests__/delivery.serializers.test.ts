import { describe, expect, it } from 'vitest'
import {
  extractRuntimeConfiguration,
  normalizeExecutionStatus,
  serializeExecution,
  type ExecutionRow,
} from '../delivery.serializers.js'

function baseExecutionRow(overrides: Partial<ExecutionRow> = {}): ExecutionRow {
  return {
    id: 'agex_01a2328e0b097424bf461aa51a4c96a7',
    tenantId: 'ten_1',
    runId: 'imprun_1',
    assignedIssueId: 'iss_1',
    taskId: null,
    stepId: null,
    briefId: 'impbrf_1',
    briefRevisionId: null,
    briefRevision: null,
    parentExecutionId: null,
    delegationDepth: 0,
    harnessSessionId: null,
    nativeRef: null,
    continuationOfExecutionId: null,
    continuationNote: null,
    sourceRef: null,
    modelProviderKey: 'anthropic',
    gatewayProviderKey: null,
    role: 'implementer',
    harnessKey: 'claude-code',
    harnessVersion: '1.0.0',
    routeKey: 'anthropic-max',
    modelKey: 'claude-sonnet-4-6',
    rawModelIdentifier: 'claude-sonnet-4-6',
    reasoningEffort: 'medium',
    rawReasoningEffort: 'medium',
    reasoningCanonical: null,
    canonicalModelKey: null,
    modelFamily: null,
    modelDeveloperOrgKey: null,
    harnessOrgKey: null,
    controllerHarnessKey: null,
    runtimeConfiguration: null,
    status: 'completed',
    startedAt: 1_700_000_000n,
    finishedAt: 1_700_000_100n,
    exitCode: 0,
    terminationReason: null,
    sessionOutcome: 'completed',
    reportMarkdown: null,
    reportSummary: 'Finished',
    reportResult: 'completed',
    accepted: false,
    acceptedAt: null,
    acceptedByUserId: null,
    acceptedByExecutionId: null,
    createdAt: 1_700_000_000n,
    updatedAt: 1_700_000_100n,
    ...overrides,
  }
}

const VALID_RUNTIME_CONFIG = {
  model: {
    modelKey: 'claude-sonnet-4-6',
    rawIdentifier: 'claude-sonnet-4-6',
  },
  harness: {
    harnessKey: 'claude-code',
    version: '1.0.0',
  },
  route: {
    routeKey: 'anthropic-max',
  },
  options: [],
}

describe('delivery execution serializers (PROJ-258 and status mapping)', () => {
  it('strips session-end changedPaths and acknowledgements from runtimeConfiguration without failing validation', () => {
    const serialized = serializeExecution(
      baseExecutionRow({
        runtimeConfiguration: {
          ...VALID_RUNTIME_CONFIG,
          changedPaths: ['apps/api/src/index.ts', 'cli/src/cli.ts'],
          acknowledgements: [{ childId: 'agex_child', reason: 'handed off' }],
        },
      })
    )

    expect(serialized.runtimeConfiguration).toEqual(VALID_RUNTIME_CONFIG)
  })

  it('returns null runtimeConfiguration when stored JSON holds only changedPaths from session end', () => {
    const serialized = serializeExecution(
      baseExecutionRow({
        runtimeConfiguration: {
          changedPaths: [
            'apps/api/src/modules/delivery/delivery.serializers.ts',
          ],
        },
      })
    )

    expect(serialized.runtimeConfiguration).toBeNull()
  })

  it('ignores stored keys it does not know, at any depth, and still rejects bad values', () => {
    expect(
      extractRuntimeConfiguration({
        ...VALID_RUNTIME_CONFIG,
        unexpectedKey: 'kept by an older writer',
        model: { ...VALID_RUNTIME_CONFIG.model, retired: true },
      })
    ).toEqual(VALID_RUNTIME_CONFIG)
    expect(() =>
      extractRuntimeConfiguration({ ...VALID_RUNTIME_CONFIG, options: 'fast' })
    ).toThrow()
  })

  it('normalizes stored British-spelled cancelled execution status to canceled for GET delivery/executions/:id', () => {
    expect(normalizeExecutionStatus('cancelled')).toBe('canceled')
    expect(normalizeExecutionStatus('canceled')).toBe('canceled')
    expect(normalizeExecutionStatus('quota-exhausted')).toBe('quota-exhausted')

    const serialized = serializeExecution(
      baseExecutionRow({
        status: 'cancelled',
        sessionOutcome: 'cancelled',
      })
    )
    expect(serialized.status).toBe('canceled')
  })
})
