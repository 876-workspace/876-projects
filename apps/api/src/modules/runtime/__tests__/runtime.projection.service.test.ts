import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  resolveEnabledTenant: vi.fn(),
  retrieveProjection: vi.fn(),
  upsertProjection: vi.fn(),
  listProjectionsByExecutionIds: vi.fn(),
}))

vi.mock('../../delivery/index.js', () => ({
  resolveEnabledTenant: mocks.resolveEnabledTenant,
}))
vi.mock('../runtime.repository.js', () => ({
  retrieveProjection: mocks.retrieveProjection,
  upsertProjection: mocks.upsertProjection,
  listProjectionsByExecutionIds: mocks.listProjectionsByExecutionIds,
}))

const service = await import('../runtime.projection.service.js')

const tenantId = 'tenant_1'

function projectionRow(overrides = {}) {
  return {
    executionId: 'agex_1',
    tenantId,
    observerHealth: 'healthy',
    nativeSessionState: null,
    runtimeActivity: 'unknown',
    currentActivity: null,
    currentActivityAt: null,
    coverageJson: null,
    lastRuntimeEventAt: null,
    lastMcpActivityAt: null,
    quotaStateJson: null,
    openTurnId: null,
    openTurnStartedAt: null,
    approvalRequestedAt: null,
    approvalDecidedAt: null,
    quotaExhaustedAt: null,
    updatedAt: 1000n,
    ...overrides,
  }
}

beforeEach(() => {
  vi.resetAllMocks()
  mocks.resolveEnabledTenant.mockResolvedValue({
    data: { id: tenantId },
    error: null,
  })
  mocks.upsertProjection.mockImplementation(async (data: unknown) => data)
})

describe('foldEventIntoProjection', () => {
  it.each([
    ['tool.completed', 2100, 2000n],
    ['model.completed', 1900, 2000n],
    ['model.completed', 2100, null],
    ['quota.exhausted', 2200, 2200n],
  ] as const)(
    'resolves quota only after a later successful model call: %s at %s',
    async (kind, occurredAt, expected) => {
      mocks.retrieveProjection.mockResolvedValue(
        projectionRow({ quotaExhaustedAt: 2000n })
      )
      const result = await service.foldEventIntoProjection(tenantId, 'agex_1', {
        kind,
        occurredAt,
        safeAttributes: {},
        openTurnId: null,
        openTurnStartedAt: null,
        observerHealth: 'healthy',
      })
      expect(result.quotaExhaustedAt).toBe(expected)
    }
  )
  it('folds tool activity with a current-activity line', async () => {
    mocks.retrieveProjection.mockResolvedValue(projectionRow())

    const row = await service.foldEventIntoProjection(tenantId, 'agex_1', {
      kind: 'tool.completed',
      occurredAt: Math.floor(Date.now() / 1000),
      safeAttributes: { toolName: 'vitest' },
      openTurnId: null,
      openTurnStartedAt: null,
      observerHealth: 'healthy',
    })

    expect(row.runtimeActivity).toBe('tool')
    expect(row.currentActivity).toBe('Running vitest')
  })

  it('tracks approval and quota requests until decided', async () => {
    mocks.retrieveProjection.mockResolvedValue(projectionRow())

    const requested = await service.foldEventIntoProjection(
      tenantId,
      'agex_1',
      {
        kind: 'approval.requested',
        occurredAt: 2000,
        safeAttributes: {},
        openTurnId: null,
        openTurnStartedAt: null,
        observerHealth: 'healthy',
      }
    )
    expect(requested.runtimeActivity).toBe('awaiting-approval')
    expect(requested.approvalRequestedAt).toBe(2000n)

    mocks.retrieveProjection.mockResolvedValue({
      ...projectionRow(),
      approvalRequestedAt: 2000n,
    })
    const quota = await service.foldEventIntoProjection(tenantId, 'agex_1', {
      kind: 'quota.exhausted',
      occurredAt: Math.floor(Date.now() / 1000),
      safeAttributes: {},
      openTurnId: null,
      openTurnStartedAt: null,
      observerHealth: 'healthy',
    })
    expect(quota.runtimeActivity).toBe('quota-exhausted')
  })

  it('maps session boundaries to native session state', async () => {
    mocks.retrieveProjection.mockResolvedValue(projectionRow())

    const row = await service.foldEventIntoProjection(tenantId, 'agex_1', {
      kind: 'session.idle',
      occurredAt: 2000,
      safeAttributes: {},
      openTurnId: null,
      openTurnStartedAt: null,
      observerHealth: 'healthy',
    })

    expect(row.nativeSessionState).toBe('idle')
    expect(row.runtimeActivity).toBe('quiet')
  })
})

describe('retrieveProjection and listProjections', () => {
  it('returns null without a row and serializes with one', async () => {
    mocks.retrieveProjection.mockResolvedValue(null)
    const missing = await service.retrieveProjection('org_1', 'agex_1')
    expect(missing).toEqual({ data: null, error: null })

    mocks.retrieveProjection.mockResolvedValue(projectionRow())
    const found = await service.retrieveProjection('org_1', 'agex_1')
    expect(found.data?.object).toBe('projects.runtime-projection')
  })

  it('lists projections for one batch read', async () => {
    mocks.listProjectionsByExecutionIds.mockResolvedValue([projectionRow()])
    const result = await service.listProjections('org_1', ['agex_1'])
    expect(result.data).toHaveLength(1)
    expect(mocks.listProjectionsByExecutionIds).toHaveBeenCalledWith(tenantId, [
      'agex_1',
    ])
  })
})

describe('observerCoverageInputs and seedClaimCoverage', () => {
  it('derives expected and observed classes from the observer row', () => {
    expect(
      service.observerCoverageInputs({
        capabilitiesJson: [
          { kind: 'tool.*', expected: true },
          { kind: 'model.*', expected: false },
        ],
        recognizedClassCounts: { 'codex.tool.call': 3 },
      })
    ).toEqual({
      expectedClasses: ['tool.*'],
      observedClasses: ['codex.tool.call'],
    })
  })

  it('seeds coverage on a fresh projection row', async () => {
    mocks.retrieveProjection.mockResolvedValue(null)
    await service.seedClaimCoverage(
      tenantId,
      'agex_1',
      ['codex.tool.call', 'codex.api_request'],
      ['codex.tool.call']
    )
    expect(mocks.upsertProjection).toHaveBeenCalledWith(
      expect.objectContaining({
        executionId: 'agex_1',
        runtimeActivity: 'unknown',
        coverageJson: expect.objectContaining({
          missingClasses: ['codex.api_request'],
          ratio: 0.5,
        }),
      })
    )
  })
})

describe('recordMcpActivity', () => {
  it('touches corroborating activity without creating rows', async () => {
    mocks.retrieveProjection.mockResolvedValue(null)
    await service.recordMcpActivity(tenantId, 'agex_1', 2000)
    expect(mocks.upsertProjection).not.toHaveBeenCalled()

    mocks.retrieveProjection.mockResolvedValue(projectionRow())
    await service.recordMcpActivity(tenantId, 'agex_1', 2000)
    expect(mocks.upsertProjection).toHaveBeenCalledWith(
      expect.objectContaining({ lastMcpActivityAt: 2000n })
    )
  })
})
