import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  resolveEnabledTenant: vi.fn(),
  validateObserverCredential: vi.fn(),
  recordObserverHeartbeat: vi.fn(),
  resolveIngestBinding: vi.fn(),
  foldEventIntoProjection: vi.fn(),
  retrieveObserver: vi.fn(),
  findEventBySourceId: vi.fn(),
  createEvent: vi.fn(),
  findOpenTurn: vi.fn(),
  createTurn: vi.fn(),
  closeTurn: vi.fn(),
  findOpenItem: vi.fn(),
  createItem: vi.fn(),
  closeItem: vi.fn(),
  createModelCall: vi.fn(),
  updateObserver: vi.fn(),
  recordRecognizedEvent: vi.fn(),
  lockIngestAuthority: vi.fn(),
  touchExecutionActivityIfStale: vi.fn(),
}))

vi.mock('../../delivery/index.js', () => ({
  resolveEnabledTenant: mocks.resolveEnabledTenant,
}))
vi.mock('../runtime.observer.service.js', () => ({
  validateObserverCredential: mocks.validateObserverCredential,
  recordObserverHeartbeat: mocks.recordObserverHeartbeat,
}))
vi.mock('../runtime.binding.service.js', () => ({
  resolveIngestBinding: mocks.resolveIngestBinding,
}))
vi.mock('../runtime.projection.service.js', () => ({
  foldEventIntoProjection: mocks.foldEventIntoProjection,
}))
vi.mock('../runtime.repository.js', () => ({
  withRuntimeTransaction: async (work: () => Promise<unknown>) => work(),
  lockIngestAuthority: mocks.lockIngestAuthority,
  retrieveObserver: mocks.retrieveObserver,
  findEventBySourceId: mocks.findEventBySourceId,
  createEvent: mocks.createEvent,
  findOpenTurn: mocks.findOpenTurn,
  createTurn: mocks.createTurn,
  closeTurn: mocks.closeTurn,
  findOpenItem: mocks.findOpenItem,
  createItem: mocks.createItem,
  closeItem: mocks.closeItem,
  createModelCall: mocks.createModelCall,
  updateObserver: mocks.updateObserver,
  recordRecognizedEvent: mocks.recordRecognizedEvent,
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

beforeEach(() => {
  vi.resetAllMocks()
  mocks.lockIngestAuthority.mockResolvedValue(true)
  mocks.resolveEnabledTenant.mockResolvedValue({
    data: { id: tenantId },
    error: null,
  })
  mocks.validateObserverCredential.mockResolvedValue({
    data: {
      credentialId: 'rtcred_1',
      observerInstanceId: 'rtobs_1',
      tenantId,
    },
    error: null,
  })
  mocks.retrieveObserver.mockResolvedValue(observer)
  mocks.recordObserverHeartbeat.mockResolvedValue({ data: null, error: null })
  mocks.resolveIngestBinding.mockResolvedValue(binding)
  mocks.findEventBySourceId.mockResolvedValue(null)
  mocks.createEvent.mockImplementation(async (data: unknown) => ({
    ...storedEventRow(),
    ...(data as object),
  }))
  mocks.findOpenTurn.mockResolvedValue(null)
  mocks.createTurn.mockImplementation(async (data: unknown) => ({
    ...(data as object),
    id: 'exturn_1',
  }))
  mocks.findOpenItem.mockResolvedValue(null)
  mocks.createItem.mockImplementation(async (data: unknown) => ({
    ...(data as object),
    id: 'exitem_1',
  }))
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
    expect(mocks.createEvent).not.toHaveBeenCalled()
  })
  it('rejects authority retired between authentication and transaction entry', async () => {
    mocks.lockIngestAuthority.mockResolvedValue(false)
    const result = await service.ingestRuntimeEvents('org_1', 'token', {
      events: [event()],
    })
    expect(result.error?.code).toBe('projects/runtime-binding-invalid')
    expect(mocks.createEvent).not.toHaveBeenCalled()
    expect(mocks.recordRecognizedEvent).not.toHaveBeenCalled()
  })

  it('ingests a tool start with item maintenance and projection fold', async () => {
    const result = await service.ingestRuntimeEvents('org_1', 'pjrt_x', {
      events: [event({ nativeItemId: 'tool_1' })],
    })

    expect(result.error).toBeNull()
    expect(result.data?.[0]?.duplicate).toBe(false)
    expect(result.data?.[0]?.itemId).toBe('exitem_1')
    expect(mocks.createItem).toHaveBeenCalledWith(
      expect.objectContaining({ kind: 'tool_call', status: 'in_progress' })
    )
    expect(mocks.foldEventIntoProjection).toHaveBeenCalledWith(
      tenantId,
      'agex_1',
      expect.objectContaining({ kind: 'tool.started' })
    )
    expect(mocks.recordRecognizedEvent).toHaveBeenCalledWith(
      tenantId,
      'rtobs_1',
      'tool.started',
      1000n,
      expect.any(BigInt)
    )
    expect(mocks.recordObserverHeartbeat).toHaveBeenCalledWith(
      'org_1',
      'rtobs_1',
      {},
      { hasMcpActivity: false, hasProcessActivity: true }
    )
  })

  it('returns duplicates without rewriting', async () => {
    mocks.findEventBySourceId.mockResolvedValue(storedEventRow())

    const result = await service.ingestRuntimeEvents('org_1', 'pjrt_x', {
      events: [event()],
    })

    expect(result.data?.[0]?.duplicate).toBe(true)
    expect(mocks.createEvent).not.toHaveBeenCalled()
    expect(mocks.foldEventIntoProjection).not.toHaveBeenCalled()
    expect(mocks.recordObserverHeartbeat).not.toHaveBeenCalled()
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
    expect(mocks.createEvent).not.toHaveBeenCalled()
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
    expect(mocks.createEvent).not.toHaveBeenCalled()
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

    const stored = mocks.createEvent.mock.calls[0][0] as Record<string, unknown>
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
    expect(mocks.foldEventIntoProjection).toHaveBeenCalledWith(
      tenantId,
      'agex_1',
      expect.objectContaining({ openTurnId: 'exturn_1' })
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
    const lastFold = mocks.foldEventIntoProjection.mock.calls.at(-1)?.[2] as
      Record<string, unknown> | undefined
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

    expect(mocks.createItem).toHaveBeenCalledWith(
      expect.objectContaining({ kind: 'model_call', status: 'completed' })
    )
    expect(mocks.createModelCall).toHaveBeenCalledWith(
      expect.objectContaining({
        itemId: 'exitem_1',
        model: 'spark',
        tokensIn: 10,
        tokensOut: 20,
      })
    )
  })

  it('refines tool items into command, edit, and MCP call kinds', async () => {
    mocks.retrieveObserver.mockResolvedValue({
      ...observer,
      harnessKey: 'muse-code',
    })
    await service.ingestRuntimeEvents('org_1', 'pjrt_x', {
      events: [
        event({
          harnessKey: 'muse-code',
          safeAttributes: { toolName: 'bash' },
        }),
      ],
    })
    expect(mocks.createItem).toHaveBeenCalledWith(
      expect.objectContaining({ kind: 'command', title: 'bash' })
    )

    vi.resetAllMocks()
    mocks.lockIngestAuthority.mockResolvedValue(true)
    mocks.resolveEnabledTenant.mockResolvedValue({
      data: { id: tenantId },
      error: null,
    })
    mocks.validateObserverCredential.mockResolvedValue({
      data: {
        credentialId: 'rtcred_1',
        observerInstanceId: 'rtobs_1',
        tenantId,
      },
      error: null,
    })
    mocks.retrieveObserver.mockResolvedValue({
      ...observer,
      harnessKey: 'opencode',
    })
    mocks.recordObserverHeartbeat.mockResolvedValue({ data: null, error: null })
    mocks.resolveIngestBinding.mockResolvedValue(binding)
    mocks.findEventBySourceId.mockResolvedValue(null)
    mocks.createEvent.mockImplementation(async (data: unknown) => ({
      ...storedEventRow(),
      ...(data as object),
    }))
    mocks.findOpenTurn.mockResolvedValue(null)
    mocks.createTurn.mockImplementation(async (data: unknown) => ({
      ...(data as object),
      id: 'exturn_1',
    }))
    mocks.findOpenItem.mockResolvedValue(null)
    mocks.createItem.mockImplementation(async (data: unknown) => ({
      ...(data as object),
      id: 'exitem_1',
    }))
    await service.ingestRuntimeEvents('org_1', 'pjrt_x', {
      events: [
        event({
          harnessKey: 'opencode',
          safeAttributes: { toolName: 'edit' },
        }),
      ],
    })
    expect(mocks.createItem).toHaveBeenCalledWith(
      expect.objectContaining({ kind: 'edit', title: 'edit' })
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
    expect(mocks.createItem).toHaveBeenCalledWith(
      expect.objectContaining({
        kind: 'model_call',
        status: 'in_progress',
        nativeItemId: 'resp_1',
      })
    )

    mocks.findOpenItem.mockResolvedValue({ id: 'exitem_open' })
    await service.ingestRuntimeEvents('org_1', 'pjrt_x', {
      events: [
        event({
          kind: 'model.completed',
          nativeItemId: 'resp_1',
          safeAttributes: { model: 'spark', inputTokens: 5 },
        }),
      ],
    })
    expect(mocks.closeItem).toHaveBeenCalledWith(
      tenantId,
      'exitem_open',
      expect.any(BigInt),
      'completed'
    )
    expect(mocks.createModelCall).toHaveBeenCalledWith(
      expect.objectContaining({ itemId: 'exitem_open', tokensIn: 5 })
    )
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
    expect(mocks.closeItem).not.toHaveBeenCalled()
    expect(mocks.createItem).toHaveBeenCalledWith(
      expect.objectContaining({ status: 'failed', nativeItemId: 'call_9' })
    )
  })

  it('maintains approval, subagent, compaction, and quota items', async () => {
    await service.ingestRuntimeEvents('org_1', 'pjrt_x', {
      events: [
        event({ kind: 'approval.requested', nativeItemId: 'appr_1' }),
        event({ kind: 'subagent.started', nativeItemId: 'sub_1' }),
        event({ kind: 'compaction.started', nativeItemId: 'cmp_1' }),
      ],
    })
    expect(mocks.createItem).toHaveBeenCalledWith(
      expect.objectContaining({ kind: 'approval', status: 'in_progress' })
    )
    expect(mocks.createItem).toHaveBeenCalledWith(
      expect.objectContaining({ kind: 'subagent', status: 'in_progress' })
    )
    expect(mocks.createItem).toHaveBeenCalledWith(
      expect.objectContaining({ kind: 'compaction', status: 'in_progress' })
    )

    await service.ingestRuntimeEvents('org_1', 'pjrt_x', {
      events: [event({ kind: 'quota.exhausted' })],
    })
    expect(mocks.createItem).toHaveBeenCalledWith(
      expect.objectContaining({
        kind: 'error',
        status: 'failed',
        title: 'Usage exhausted',
      })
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
    expect(mocks.createEvent).toHaveBeenCalledOnce()
    expect(mocks.foldEventIntoProjection).not.toHaveBeenCalled()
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
})
