import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  resolveEnabledTenant: vi.fn(),
  validateObserverCredential: vi.fn(),
  refreshObserverHealth: vi.fn(),
  resolveIngestBinding: vi.fn(),
  foldEventsIntoProjection: vi.fn(),
  findEventsBySourceIds: vi.fn(),
  createEvents: vi.fn(),
  findOpenTurn: vi.fn(),
  listOpenTurns: vi.fn(),
  createTurn: vi.fn(),
  closeTurn: vi.fn(),
  listOpenItems: vi.fn(),
  createItems: vi.fn(),
  closeItems: vi.fn(),
  createModelCalls: vi.fn(),
  updateObserver: vi.fn(),
  recordRecognizedEvents: vi.fn(),
  lockIngestAuthority: vi.fn(),
  touchExecutionActivityIfStale: vi.fn(),
}))

vi.mock('../../delivery/index.js', () => ({
  resolveEnabledTenant: mocks.resolveEnabledTenant,
}))
vi.mock('../runtime.observer.service.js', () => ({
  validateObserverCredential: mocks.validateObserverCredential,
  refreshObserverHealth: mocks.refreshObserverHealth,
}))
vi.mock('../runtime.binding.service.js', () => ({
  resolveIngestBinding: mocks.resolveIngestBinding,
}))
vi.mock('../runtime.projection.service.js', () => ({
  foldEventsIntoProjection: mocks.foldEventsIntoProjection,
}))
vi.mock('../runtime.repository.js', () => ({
  withRuntimeTransaction: async (work: () => Promise<unknown>) => work(),
  lockIngestAuthority: mocks.lockIngestAuthority,
  findEventsBySourceIds: mocks.findEventsBySourceIds,
  createEvents: mocks.createEvents,
  findOpenTurn: mocks.findOpenTurn,
  listOpenTurns: mocks.listOpenTurns,
  createTurn: mocks.createTurn,
  closeTurn: mocks.closeTurn,
  listOpenItems: mocks.listOpenItems,
  createItems: mocks.createItems,
  closeItems: mocks.closeItems,
  createModelCalls: mocks.createModelCalls,
  updateObserver: mocks.updateObserver,
  recordRecognizedEvents: mocks.recordRecognizedEvents,
  touchExecutionActivityIfStale: mocks.touchExecutionActivityIfStale,
}))

const service = await import('../runtime.ingest.service.js')

const tenantId = 'tenant_1'
const observer = {
  id: 'rtobs_1',
  tenantId,
  projectId: 'prj_1',
  externalSessionId: 'native_1',
  harnessKey: 'claude-code',
  health: 'healthy',
  stoppedAt: null,
  recognizedEventCount: 0,
  recognizedClassCounts: null,
}
const binding = {
  id: 'rtbind_2',
  tenantId,
  projectId: 'prj_1',
  externalSessionId: 'native_1',
  executionId: 'agex_1',
  bindingGeneration: 1,
}

function event(overrides = {}) {
  return {
    sourceEventId: 'src_1',
    credentialId: 'rtcred_1',
    occurredAt: 1000,
    organizationId: 'org_1',
    externalSessionId: 'native_1',
    harnessKey: 'claude-code',
    source: 'otlp',
    kind: 'tool.started',
    safeAttributes: { toolName: 'bash' },
    ...overrides,
  } as never
}

function storedEventRow(overrides = {}) {
  return {
    id: 'rtev_1',
    tenantId,
    projectId: 'prj_1',
    sourceEventId: 'src_1',
    executionId: 'agex_1',
    externalSessionId: 'native_1',
    bindingGeneration: 1,
    observerInstanceId: 'rtobs_1',
    kind: 'tool.started',
    occurredAt: 1000n,
    receivedAt: 1001n,
    source: 'otlp',
    sourceEventName: null,
    turnId: null,
    parentEventId: null,
    nativeItemId: null,
    safeAttributesJson: { toolName: 'bash' },
    omittedAttributes: [],
    credentialId: 'rtcred_1',
    sessionBindingId: 'rtbind_2',
    transportAuthVersion: 1,
    ...overrides,
  }
}

const totals = {
  recognizedEventCount: 1,
  recognizedClassCounts: { 'tool.started': 1 },
  lastRecognizedEventAt: 1000n,
}

function authenticateAs(overrides = {}) {
  mocks.validateObserverCredential.mockResolvedValue({
    data: {
      credentialId: 'rtcred_1',
      observerInstanceId: 'rtobs_1',
      tenantId,
      observer: { ...observer, ...overrides },
    },
    error: null,
  })
}

beforeEach(() => {
  vi.resetAllMocks()
  mocks.lockIngestAuthority.mockResolvedValue(true)
  mocks.resolveEnabledTenant.mockResolvedValue({
    data: { id: tenantId },
    error: null,
  })
  authenticateAs()
  mocks.recordRecognizedEvents.mockResolvedValue(totals)
  mocks.refreshObserverHealth.mockResolvedValue({ data: null, error: null })
  mocks.resolveIngestBinding.mockResolvedValue(binding)
  mocks.findEventsBySourceIds.mockResolvedValue([])
  mocks.createEvents.mockImplementation(async (rows: object[]) =>
    rows.map((data) => ({ ...storedEventRow(), ...data }))
  )
  mocks.findOpenTurn.mockResolvedValue(null)
  mocks.listOpenTurns.mockResolvedValue([])
  mocks.createTurn.mockImplementation(async (data: unknown) => ({
    ...(data as object),
    id: 'exturn_1',
  }))
  mocks.listOpenItems.mockResolvedValue([])
  mocks.touchExecutionActivityIfStale.mockResolvedValue(undefined)
})

describe('ingestRuntimeEvents', () => {
  it.each([
    { externalSessionId: 'native_other' },
    { harnessKey: 'codex' },
    { organizationId: 'org_other' },
    { projectId: 'prj_other' },
  ])('rejects events outside the credential session: %j', async (overrides) => {
    const result = await service.ingestRuntimeEvents('org_1', 'pjrt_x', {
      events: [event(overrides)],
    })
    expect(result.error?.code).toBe('projects/runtime-cross-session-denied')
    expect(mocks.resolveIngestBinding).not.toHaveBeenCalled()
    expect(mocks.createEvents).not.toHaveBeenCalled()
  })
  it('rejects authority retired between authentication and transaction entry', async () => {
    mocks.lockIngestAuthority.mockResolvedValue(false)
    const result = await service.ingestRuntimeEvents('org_1', 'token', {
      events: [event()],
    })
    expect(result.error?.code).toBe('projects/runtime-binding-invalid')
    expect(mocks.createEvents).not.toHaveBeenCalled()
    expect(mocks.recordRecognizedEvents).not.toHaveBeenCalled()
  })

  it('ingests a tool start with item maintenance and projection fold', async () => {
    const result = await service.ingestRuntimeEvents('org_1', 'pjrt_x', {
      events: [event({ nativeItemId: 'tool_1' })],
    })

    expect(result.error).toBeNull()
    expect(result.data?.[0]?.duplicate).toBe(false)
    expect(result.data?.[0]?.itemId).toBe(
      mocks.createItems.mock.calls[0]![0][0].id
    )
    expect(mocks.createItems).toHaveBeenCalledWith(
      expect.arrayContaining([
        expect.objectContaining({ kind: 'tool_call', status: 'in_progress' }),
      ])
    )
    expect(mocks.foldEventsIntoProjection).toHaveBeenCalledWith(
      tenantId,
      'agex_1',
      [expect.objectContaining({ kind: 'tool.started' })]
    )
    expect(mocks.recordRecognizedEvents).toHaveBeenCalledWith(
      tenantId,
      'rtobs_1',
      ['tool.started'],
      1000n,
      expect.any(BigInt)
    )
    expect(mocks.refreshObserverHealth).toHaveBeenCalledWith(
      { ...observer, ...totals },
      {},
      { hasMcpActivity: false, hasProcessActivity: true }
    )
  })

  it('returns duplicates without rewriting', async () => {
    mocks.findEventsBySourceIds.mockResolvedValue([storedEventRow()])

    const result = await service.ingestRuntimeEvents('org_1', 'pjrt_x', {
      events: [event()],
    })

    expect(result.data?.[0]?.duplicate).toBe(true)
    expect(mocks.createEvents).not.toHaveBeenCalled()
    expect(mocks.foldEventsIntoProjection).not.toHaveBeenCalled()
    expect(mocks.refreshObserverHealth).not.toHaveBeenCalled()
  })

  it('rejects cross-organization, cross-harness, and cross-project writes', async () => {
    const crossOrg = await service.ingestRuntimeEvents('org_1', 'pjrt_x', {
      events: [event({ organizationId: 'org_other' })],
    })
    expect(crossOrg.error?.code).toBe('projects/runtime-cross-session-denied')

    const crossHarness = await service.ingestRuntimeEvents('org_1', 'pjrt_x', {
      events: [event({ harnessKey: 'codex-cli' })],
    })
    expect(crossHarness.error?.code).toBe(
      'projects/runtime-cross-session-denied'
    )

    const crossProject = await service.ingestRuntimeEvents('org_1', 'pjrt_x', {
      events: [event({ projectId: 'prj_other' })],
    })
    expect(crossProject.error?.code).toBe(
      'projects/runtime-cross-session-denied'
    )
    expect(mocks.createEvents).not.toHaveBeenCalled()
  })

  it('rejects an invalid credential before touching the store', async () => {
    mocks.validateObserverCredential.mockResolvedValue({
      data: null,
      error: { code: 'projects/runtime-credential-invalid' },
    })

    const result = await service.ingestRuntimeEvents('org_1', 'pjrt_bad', {
      events: [event()],
    })

    expect(result.error?.code).toBe('projects/runtime-credential-invalid')
    expect(mocks.createEvents).not.toHaveBeenCalled()
  })

  it('scrubs forbidden content before persistence and records omissions', async () => {
    await service.ingestRuntimeEvents('org_1', 'pjrt_x', {
      events: [
        event({
          kind: 'model.completed',
          safeAttributes: {
            model: 'spark',
            prompt: 'secret instructions',
            tokensOut: 20,
          },
        }),
      ],
    })

    const stored = mocks.createEvents.mock.calls[0][0][0] as Record<
      string,
      unknown
    >
    expect(stored.safeAttributesJson).toEqual({ model: 'spark', tokensOut: 20 })
    expect(stored.omittedAttributes).toEqual(['prompt'])
  })

  it('opens and closes turns, clearing the open turn on completion', async () => {
    await service.ingestRuntimeEvents('org_1', 'pjrt_x', {
      events: [event({ kind: 'turn.started', turnId: 'turn_1' })],
    })
    expect(mocks.createTurn).toHaveBeenCalledWith(
      expect.objectContaining({ nativeTurnId: 'turn_1', provenance: 'otlp' })
    )
    expect(mocks.foldEventsIntoProjection).toHaveBeenCalledWith(
      tenantId,
      'agex_1',
      [expect.objectContaining({ openTurnId: 'exturn_1' })]
    )

    mocks.findOpenTurn.mockResolvedValue({
      id: 'exturn_1',
      startedAt: 1000n,
    })
    await service.ingestRuntimeEvents('org_1', 'pjrt_x', {
      events: [event({ kind: 'turn.completed', turnId: 'turn_1' })],
    })
    expect(mocks.closeTurn).toHaveBeenCalledWith(
      tenantId,
      'exturn_1',
      expect.any(BigInt),
      'completed'
    )
    const lastFold = mocks.foldEventsIntoProjection.mock.calls
      .at(-1)?.[2]
      .at(-1) as Record<string, unknown> | undefined
    expect(lastFold?.openTurnId).toBeNull()
  })

  it('records model calls with token and cost metadata', async () => {
    await service.ingestRuntimeEvents('org_1', 'pjrt_x', {
      events: [
        event({
          kind: 'model.completed',
          safeAttributes: {
            model: 'spark',
            tokensIn: 10,
            tokensOut: 20,
            latencyMs: 900,
            costUsd: 0.01,
          },
        }),
      ],
    })

    expect(mocks.createItems).toHaveBeenCalledWith(
      expect.arrayContaining([
        expect.objectContaining({ kind: 'model_call', status: 'completed' }),
      ])
    )
    expect(mocks.createModelCalls).toHaveBeenCalledWith([
      expect.objectContaining({
        itemId: mocks.createItems.mock.calls[0]![0][0].id,
        model: 'spark',
        tokensIn: 10,
        tokensOut: 20,
      }),
    ])
  })

  it('refines tool items into command, edit, and MCP call kinds', async () => {
    authenticateAs({ harnessKey: 'muse-code' })
    await service.ingestRuntimeEvents('org_1', 'pjrt_x', {
      events: [
        event({
          harnessKey: 'muse-code',
          safeAttributes: { toolName: 'bash' },
        }),
      ],
    })
    expect(mocks.createItems).toHaveBeenCalledWith(
      expect.arrayContaining([
        expect.objectContaining({ kind: 'command', title: 'bash' }),
      ])
    )

    vi.resetAllMocks()
    mocks.lockIngestAuthority.mockResolvedValue(true)
    mocks.resolveEnabledTenant.mockResolvedValue({
      data: { id: tenantId },
      error: null,
    })
    authenticateAs({ harnessKey: 'opencode' })
    mocks.refreshObserverHealth.mockResolvedValue({ data: null, error: null })
    mocks.resolveIngestBinding.mockResolvedValue(binding)
    mocks.findEventsBySourceIds.mockResolvedValue([])
    mocks.createEvents.mockImplementation(async (rows: object[]) =>
      rows.map((data) => ({ ...storedEventRow(), ...data }))
    )
    mocks.findOpenTurn.mockResolvedValue(null)
    mocks.listOpenTurns.mockResolvedValue([])
    mocks.createTurn.mockImplementation(async (data: unknown) => ({
      ...(data as object),
      id: 'exturn_1',
    }))
    mocks.listOpenItems.mockResolvedValue([])
    await service.ingestRuntimeEvents('org_1', 'pjrt_x', {
      events: [
        event({
          harnessKey: 'opencode',
          safeAttributes: { toolName: 'edit' },
        }),
      ],
    })
    expect(mocks.createItems).toHaveBeenCalledWith(
      expect.arrayContaining([
        expect.objectContaining({ kind: 'edit', title: 'edit' }),
      ])
    )
  })

  it('opens model items on start and closes them on completion', async () => {
    await service.ingestRuntimeEvents('org_1', 'pjrt_x', {
      events: [
        event({
          kind: 'model.started',
          nativeItemId: 'resp_1',
          safeAttributes: { model: 'spark' },
        }),
      ],
    })
    expect(mocks.createItems).toHaveBeenCalledWith(
      expect.arrayContaining([
        expect.objectContaining({
          kind: 'model_call',
          status: 'in_progress',
          nativeItemId: 'resp_1',
        }),
      ])
    )

    mocks.listOpenItems.mockResolvedValue([
      { id: 'exitem_open', nativeItemId: 'resp_1', startedAt: 1n },
    ])
    await service.ingestRuntimeEvents('org_1', 'pjrt_x', {
      events: [
        event({
          kind: 'model.completed',
          nativeItemId: 'resp_1',
          safeAttributes: { model: 'spark', inputTokens: 5 },
        }),
      ],
    })
    expect(mocks.closeItems).toHaveBeenCalledWith(tenantId, [
      { id: 'exitem_open', endedAt: 1000n, status: 'completed' },
    ])
    expect(mocks.createModelCalls).toHaveBeenCalledWith([
      expect.objectContaining({ itemId: 'exitem_open', tokensIn: 5 }),
    ])
  })

  it('writes the items of a batch once, closed where the batch closes them', async () => {
    const tool = (sourceEventId: string, overrides: object) =>
      event({ sourceEventId, nativeItemId: 'call_1', ...overrides })
    const result = await service.ingestRuntimeEvents('org_1', 'pjrt_x', {
      events: [
        tool('src_1', { kind: 'tool.started', occurredAt: 1000 }),
        tool('src_2', { kind: 'tool.failed', occurredAt: 1004 }),
        tool('src_3', { kind: 'tool.started', occurredAt: 1005 }),
        tool('src_4', { nativeItemId: 'call_2', occurredAt: 1006 }),
      ],
    })
    expect(mocks.createItems).toHaveBeenCalledOnce()
    const [items] = mocks.createItems.mock.calls[0]!
    expect(items).toMatchObject([
      {
        nativeItemId: 'call_1',
        status: 'failed',
        startedAt: 1000n,
        endedAt: 1004n,
      },
      { nativeItemId: 'call_1', status: 'in_progress', endedAt: null },
      { nativeItemId: 'call_2', status: 'in_progress', endedAt: null },
    ])
    expect(result.data?.map((entry) => entry.itemId)).toEqual([
      items[0].id,
      items[0].id,
      items[1].id,
      items[2].id,
    ])
    expect(mocks.closeItems).not.toHaveBeenCalled()
  })

  it('records lone terminal events as instant items', async () => {
    await service.ingestRuntimeEvents('org_1', 'pjrt_x', {
      events: [
        event({
          kind: 'tool.failed',
          nativeItemId: 'call_9',
          safeAttributes: { toolName: 'bash' },
        }),
      ],
    })
    expect(mocks.closeItems).not.toHaveBeenCalled()
    expect(mocks.createItems).toHaveBeenCalledWith(
      expect.arrayContaining([
        expect.objectContaining({ status: 'failed', nativeItemId: 'call_9' }),
      ])
    )
  })

  it('maintains approval, subagent, compaction, and quota items', async () => {
    await service.ingestRuntimeEvents('org_1', 'pjrt_x', {
      events: [
        event({
          sourceEventId: 'src_1',
          kind: 'approval.requested',
          nativeItemId: 'appr_1',
        }),
        event({
          sourceEventId: 'src_2',
          kind: 'subagent.started',
          nativeItemId: 'sub_1',
        }),
        event({
          sourceEventId: 'src_3',
          kind: 'compaction.started',
          nativeItemId: 'cmp_1',
        }),
      ],
    })
    expect(mocks.createItems).toHaveBeenCalledWith(
      expect.arrayContaining([
        expect.objectContaining({ kind: 'approval', status: 'in_progress' }),
      ])
    )
    expect(mocks.createItems).toHaveBeenCalledWith(
      expect.arrayContaining([
        expect.objectContaining({ kind: 'subagent', status: 'in_progress' }),
      ])
    )
    expect(mocks.createItems).toHaveBeenCalledWith(
      expect.arrayContaining([
        expect.objectContaining({ kind: 'compaction', status: 'in_progress' }),
      ])
    )

    await service.ingestRuntimeEvents('org_1', 'pjrt_x', {
      events: [event({ kind: 'quota.exhausted' })],
    })
    expect(mocks.createItems).toHaveBeenCalledWith(
      expect.arrayContaining([
        expect.objectContaining({
          kind: 'error',
          status: 'failed',
          title: 'Usage exhausted',
        }),
      ])
    )
  })

  it('skips the projection fold for unbound executions', async () => {
    mocks.resolveIngestBinding.mockResolvedValue({
      ...binding,
      executionId: null,
    })

    const result = await service.ingestRuntimeEvents('org_1', 'pjrt_x', {
      events: [event()],
    })

    expect(result.error).toBeNull()
    expect(mocks.createEvents).toHaveBeenCalledOnce()
    expect(mocks.foldEventsIntoProjection).not.toHaveBeenCalled()
    expect(mocks.touchExecutionActivityIfStale).not.toHaveBeenCalled()
  })

  it('updates execution server activity only for bound work-evidence events', async () => {
    await service.ingestRuntimeEvents('org_1', 'pjrt_x', {
      events: [event({ kind: 'tool.started', occurredAt: 1080 })],
    })

    expect(mocks.touchExecutionActivityIfStale).toHaveBeenCalledExactlyOnceWith(
      tenantId,
      'agex_1',
      1080n
    )

    mocks.touchExecutionActivityIfStale.mockClear()
    await service.ingestRuntimeEvents('org_1', 'pjrt_x', {
      events: [
        event({
          sourceEventId: 'src_idle',
          kind: 'session.idle',
          occurredAt: 1200,
          safeAttributes: {},
        }),
      ],
    })

    expect(mocks.touchExecutionActivityIfStale).not.toHaveBeenCalled()
  })

  it('writes what a batch only moves along once for all of its events', async () => {
    mocks.findEventsBySourceIds.mockResolvedValue([
      storedEventRow({ sourceEventId: 'src_old' }),
    ])

    const result = await service.ingestRuntimeEvents('org_1', 'pjrt_x', {
      events: [
        event({ sourceEventId: 'src_a', occurredAt: 1010 }),
        event({ sourceEventId: 'src_old' }),
        event({ sourceEventId: 'src_b', occurredAt: 1030 }),
        // Sent twice in one batch: the second is a duplicate of the first.
        event({ sourceEventId: 'src_a', occurredAt: 1010 }),
      ],
    })

    expect(result.data?.map((entry) => entry.duplicate)).toEqual([
      false,
      true,
      false,
      true,
    ])
    expect(mocks.findEventsBySourceIds).toHaveBeenCalledOnce()
    expect(mocks.createEvents).toHaveBeenCalledOnce()
    expect(mocks.createEvents.mock.calls[0][0]).toHaveLength(2)
    expect(mocks.recordRecognizedEvents).toHaveBeenCalledExactlyOnceWith(
      tenantId,
      'rtobs_1',
      ['tool.started', 'tool.started'],
      1030n,
      expect.any(BigInt)
    )
    expect(mocks.foldEventsIntoProjection).toHaveBeenCalledOnce()
    expect(mocks.touchExecutionActivityIfStale).toHaveBeenCalledExactlyOnceWith(
      tenantId,
      'agex_1',
      1030n
    )
  })
})
