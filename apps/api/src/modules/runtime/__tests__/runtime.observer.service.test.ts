import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  resolveEnabledTenant: vi.fn(),
  retrieveExecution: vi.fn(),
  retrieveRun: vi.fn(),
  retrieveSession: vi.fn(),
  currentAuthorization: vi.fn(),
  recordAuthorization: vi.fn(),
  findObserverBySession: vi.fn(),
  retrieveObserver: vi.fn(),
  createObserver: vi.fn(),
  updateObserver: vi.fn(),
  resumeObserver: vi.fn(),
  createObserverCredential: vi.fn(),
  findCredentialByHash: vi.fn(),
  revokeObserverCredential: vi.fn(),
  findLatestBinding: vi.fn(),
  findBindingByExecution: vi.fn(),
  createBinding: vi.fn(),
  endBinding: vi.fn(),
  updateBindingIdentity: vi.fn(),
  listUnboundEvents: vi.fn(),
  attachEventsToExecution: vi.fn(),
  attachTurnsToExecution: vi.fn(),
  attachItemsToExecution: vi.fn(),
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
  recordRecognizedEvents: vi.fn(),
  lockIngestAuthority: vi.fn(),
  touchExecutionActivityIfStale: vi.fn(),
  retrieveProjection: vi.fn(),
  upsertProjection: vi.fn(),
}))

vi.mock('../../delivery/index.js', () => ({
  resolveEnabledTenant: mocks.resolveEnabledTenant,
  retrieveExecution: mocks.retrieveExecution,
  retrieveRun: mocks.retrieveRun,
}))
vi.mock('../../harness-sessions/index.js', () => ({
  retrieveSession: mocks.retrieveSession,
  currentAuthorization: mocks.currentAuthorization,
  recordAuthorization: mocks.recordAuthorization,
}))
vi.mock('../runtime.repository.js', () => ({
  withRuntimeTransaction: async (work: () => Promise<unknown>) => work(),
  findObserverBySession: mocks.findObserverBySession,
  retrieveObserver: mocks.retrieveObserver,
  createObserver: mocks.createObserver,
  updateObserver: mocks.updateObserver,
  resumeObserver: mocks.resumeObserver,
  createObserverCredential: mocks.createObserverCredential,
  findCredentialByHash: mocks.findCredentialByHash,
  revokeObserverCredential: mocks.revokeObserverCredential,
  findLatestBinding: mocks.findLatestBinding,
  findBindingByExecution: mocks.findBindingByExecution,
  createBinding: mocks.createBinding,
  endBinding: mocks.endBinding,
  updateBindingIdentity: mocks.updateBindingIdentity,
  listUnboundEvents: mocks.listUnboundEvents,
  attachEventsToExecution: mocks.attachEventsToExecution,
  attachTurnsToExecution: mocks.attachTurnsToExecution,
  attachItemsToExecution: mocks.attachItemsToExecution,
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
  recordRecognizedEvents: mocks.recordRecognizedEvents,
  lockIngestAuthority: mocks.lockIngestAuthority,
  touchExecutionActivityIfStale: mocks.touchExecutionActivityIfStale,
  retrieveProjection: mocks.retrieveProjection,
  upsertProjection: mocks.upsertProjection,
}))

const service = await import('../runtime.observer.service.js')
const ingestService = await import('../runtime.ingest.service.js')

const tenantId = 'tenant_1'

function observerRow(overrides = {}) {
  return {
    id: 'rtobs_1',
    tenantId,
    projectId: 'prj_1',
    externalSessionId: 'native_1',
    harnessKey: 'claude-code',
    harnessVersion: null,
    adapterInstanceId: 'adapter_1',
    capabilitiesJson: [{ kind: 'tool.*', expected: true, source: 'otlp' }],
    health: 'starting',
    lastHeartbeatAt: null,
    lastRecognizedEventAt: null,
    recognizedEventCount: 0,
    recognizedClassCounts: null,
    malformedEventCount: 0,
    startedAt: 1000n,
    stoppedAt: null,
    createdAt: 1000n,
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
})

describe('registerObserver', () => {
  it('starts a distinct observer incarnation for a replacement runtime', async () => {
    mocks.findObserverBySession.mockResolvedValue(observerRow())
    mocks.createObserver.mockImplementation(async (data) => data)
    const result = await service.registerObserver('org_1', {
      projectId: 'prj_1',
      externalSessionId: 'native_1',
      harnessKey: 'claude-code',
      adapterInstanceId: 'adapter_2',
    })
    expect(result.error).toBeNull()
    expect(mocks.createObserver).toHaveBeenCalledWith(
      expect.objectContaining({ adapterInstanceId: 'adapter_2' })
    )
    expect(mocks.updateObserver).not.toHaveBeenCalled()
  })

  it('resumes the same observer and refreshes resumable fields', async () => {
    const existing = observerRow()
    mocks.findObserverBySession.mockResolvedValue(existing)
    mocks.updateObserver.mockImplementation(
      async (_tenant: string, _id: string, data: unknown) => ({
        ...existing,
        ...(data as object),
      })
    )

    const result = await service.registerObserver('org_1', {
      projectId: 'prj_1',
      externalSessionId: 'native_1',
      harnessKey: 'claude-code',
      harnessVersion: '2.0',
      adapterInstanceId: 'adapter_1',
    })

    expect(result.error).toBeNull()
    expect(mocks.createObserver).not.toHaveBeenCalled()
    expect(mocks.updateObserver).toHaveBeenCalledWith(
      tenantId,
      'rtobs_1',
      expect.objectContaining({ harnessVersion: '2.0' })
    )
  })

  it('rejects a competing observer with different identity', async () => {
    mocks.findObserverBySession.mockResolvedValue(observerRow())

    const result = await service.registerObserver('org_1', {
      projectId: 'prj_1',
      externalSessionId: 'native_1',
      harnessKey: 'codex-cli',
      adapterInstanceId: 'adapter_1',
    })

    expect(result.data).toBeNull()
    expect(result.error?.code).toBe('projects/runtime-observer-conflict')
    expect(result.error?.param).toBe('harnessKey')
    expect(result.error?.message).toContain('harnessKey')
  })

  it('resumes for a daemon that does not name the project', async () => {
    const existing = observerRow()
    mocks.findObserverBySession.mockResolvedValue(existing)
    mocks.updateObserver.mockImplementation(
      async (_tenant: string, _id: string, data: unknown) => ({
        ...existing,
        ...(data as object),
      })
    )

    const result = await service.registerObserver('org_1', {
      externalSessionId: 'native_1',
      harnessKey: 'claude-code',
      adapterInstanceId: 'adapter_1',
    })

    expect(result.error).toBeNull()
    expect(result.data).toMatchObject({ id: 'rtobs_1', projectId: 'prj_1' })
  })

  it('attributes projectId conflicts when registering an observer', async () => {
    mocks.findObserverBySession.mockResolvedValue(observerRow())

    const result = await service.registerObserver('org_1', {
      projectId: 'prj_other',
      externalSessionId: 'native_1',
      harnessKey: 'claude-code',
      adapterInstanceId: 'adapter_1',
    })

    expect(result.data).toBeNull()
    expect(result.error?.code).toBe('projects/runtime-observer-conflict')
    expect(result.error?.param).toBe('projectId')
    expect(result.error?.message).toContain('projectId')
  })

  it('resumes a stopped observer for the same session and project', async () => {
    mocks.findObserverBySession.mockResolvedValue(
      observerRow({ stoppedAt: 2000n, health: 'stopped' })
    )
    mocks.resumeObserver.mockImplementation(
      async (existing: object, data: object) => ({
        ...existing,
        ...data,
        stoppedAt: null,
      })
    )

    const result = await service.registerObserver('org_1', {
      projectId: 'prj_1',
      externalSessionId: 'native_1',
      harnessKey: 'claude-code',
      adapterInstanceId: 'adapter_1',
    })

    expect(result.error).toBeNull()
    expect(result.data).toMatchObject({ id: 'rtobs_1', stoppedAt: null })
    expect(result.data?.health).not.toBe('stopped')
    expect(mocks.createObserver).not.toHaveBeenCalled()
  })

  it('keeps a stopped observer refused when it names another project', async () => {
    mocks.findObserverBySession.mockResolvedValue(
      observerRow({ stoppedAt: 2000n })
    )

    const result = await service.registerObserver('org_1', {
      projectId: 'prj_other',
      externalSessionId: 'native_1',
      harnessKey: 'claude-code',
      adapterInstanceId: 'adapter_1',
    })

    expect(result.error?.code).toBe('projects/runtime-observer-conflict')
    expect(result.error?.param).toBe('projectId')
    expect(mocks.resumeObserver).not.toHaveBeenCalled()
  })

  it('attributes observerId on missing observer heartbeat and credential mint', async () => {
    mocks.retrieveObserver.mockResolvedValue(null)

    const heartbeat = await service.recordObserverHeartbeat(
      'org_1',
      'obs_missing',
      {},
      { hasMcpActivity: false, hasProcessActivity: false }
    )
    expect(heartbeat.data).toBeNull()
    expect(heartbeat.error?.code).toBe('projects/runtime-observer-not-found')
    expect(heartbeat.error?.param).toBe('observerId')

    const mint = await service.mintObserverCredential(
      'org_1',
      'obs_missing',
      {}
    )
    expect(mint.data).toBeNull()
    expect(mint.error?.code).toBe('projects/runtime-observer-not-found')
    expect(mint.error?.param).toBe('observerId')
  })

  it('attributes organizationId when registerObserver tenant resolution fails', async () => {
    mocks.resolveEnabledTenant.mockResolvedValueOnce({
      data: null,
      error: {
        code: 'projects/unauthorized',
        message: 'Unauthorized',
        httpStatus: 401,
      },
    })

    const result = await service.registerObserver('  ', {
      projectId: 'prj_1',
      externalSessionId: 'native_1',
      harnessKey: 'claude-code',
    })

    expect(result.data).toBeNull()
    expect(result.error?.code).toBe('projects/unauthorized')
    expect(result.error?.param).toBe('organizationId')
    expect(result.error?.message).toContain('organizationId')
  })
})

describe('recordObserverHeartbeat', () => {
  it('does not classify blind before a threshold is configured', async () => {
    const existing = observerRow({ startedAt: 1000n })
    mocks.retrieveObserver.mockResolvedValue(existing)
    mocks.updateObserver.mockImplementation(
      async (_tenant: string, _id: string, data: unknown) => ({
        ...existing,
        ...(data as object),
      })
    )

    const result = await service.recordObserverHeartbeat(
      'org_1',
      'rtobs_1',
      { recognizedEventsTotal: 0, malformedEventsTotal: 0 },
      { hasMcpActivity: true, hasProcessActivity: false }
    )

    expect(result.error).toBeNull()
    expect(result.data?.health).toBe('healthy')
  })

  it('cannot overwrite server-ingested recognition evidence from a heartbeat', async () => {
    const existing = observerRow({
      recognizedEventCount: 9,
      lastRecognizedEventAt: 1200n,
    })
    mocks.retrieveObserver.mockResolvedValue(existing)
    mocks.updateObserver.mockImplementation(async (_tenant, _id, data) => ({
      ...existing,
      ...data,
    }))
    await service.recordObserverHeartbeat(
      'org_1',
      'rtobs_1',
      {
        recognizedEventsTotal: 0,
        lastRecognizedEventAt: null,
        recognizedByClass: {},
      },
      { hasMcpActivity: true, hasProcessActivity: false }
    )
    expect(mocks.updateObserver.mock.calls[0]?.[2]).not.toHaveProperty(
      'recognizedEventCount'
    )
    expect(mocks.updateObserver.mock.calls[0]?.[2]).not.toHaveProperty(
      'lastRecognizedEventAt'
    )
  })
})

describe('observer credentials', () => {
  it('mints a prefixed token and stores only its hash', async () => {
    mocks.retrieveObserver.mockResolvedValue(observerRow())
    mocks.createObserverCredential.mockImplementation(
      async (data: Record<string, unknown>) => ({
        ...data,
        scopes: ['runtime:ingest'],
      })
    )

    const result = await service.mintObserverCredential('org_1', 'rtobs_1', {})

    expect(result.error).toBeNull()
    expect(result.data?.token.startsWith('pjrt_')).toBe(true)
    expect(result.data?.scopes).toEqual(['runtime:ingest'])
    const stored = mocks.createObserverCredential.mock.calls[0][0] as Record<
      string,
      unknown
    >
    expect(stored.tokenHash).toMatch(/^[0-9a-f]{64}$/)
    expect(Object.values(stored)).not.toContain(result.data?.token)
  })

  it('validates a live credential and rejects revoked or expired ones', async () => {
    const rawToken = 'pjrt_test-token'
    const tokenHash = service.hashObserverCredential(rawToken)
    const credential = {
      id: 'rtcred_1',
      tenantId,
      observerInstanceId: 'rtobs_1',
      tokenHash,
      scopes: ['runtime:ingest'],
      expiresAt: BigInt(Math.floor(Date.now() / 1000) + 3600),
      revokedAt: null,
      createdAt: 1000n,
    }
    mocks.retrieveObserver.mockResolvedValue(observerRow())
    mocks.findCredentialByHash.mockResolvedValue(credential)

    const valid = await service.validateObserverCredential('org_1', rawToken)
    expect(valid.error).toBeNull()
    expect(valid.data?.observerInstanceId).toBe('rtobs_1')

    mocks.findCredentialByHash.mockResolvedValue({
      ...credential,
      revokedAt: 2000n,
    })
    const revoked = await service.validateObserverCredential('org_1', rawToken)
    expect(revoked.error?.code).toBe('projects/runtime-credential-invalid')

    mocks.findCredentialByHash.mockResolvedValue({
      ...credential,
      expiresAt: 1000n,
    })
    const expired = await service.validateObserverCredential('org_1', rawToken)
    expect(expired.error?.code).toBe('projects/runtime-credential-expired')

    mocks.findCredentialByHash.mockResolvedValue(null)
    const unknown = await service.validateObserverCredential(
      'org_1',
      'pjrt_unknown'
    )
    expect(unknown.error?.code).toBe('projects/runtime-credential-invalid')
  })

  it('rejects a credential without the ingestion scope', async () => {
    const rawToken = 'pjrt_test-token'
    const credential = {
      id: 'rtcred_1',
      tenantId,
      observerInstanceId: 'rtobs_1',
      tokenHash: service.hashObserverCredential(rawToken),
      scopes: ['projects.read'],
      expiresAt: BigInt(Math.floor(Date.now() / 1000) + 3600),
      revokedAt: null,
      createdAt: 1000n,
    }
    mocks.retrieveObserver.mockResolvedValue(observerRow())
    mocks.findCredentialByHash.mockResolvedValue(credential)

    const result = await service.validateObserverCredential('org_1', rawToken)
    expect(result.error?.code).toBe('projects/runtime-credential-invalid')
  })
})

describe('delegated child observation without work authorization', () => {
  it('registers an observer and ingests telemetry when the calling harness session has no authorization events', async () => {
    const observers = new Map<string, Record<string, unknown>>()
    const credentials = new Map<string, Record<string, unknown>>()
    const bindings: Array<Record<string, unknown>> = []
    const events: Array<Record<string, unknown>> = []
    const items: Array<Record<string, unknown>> = []

    mocks.retrieveExecution.mockImplementation(
      async (_org: string, id: string) => {
        if (id === 'agex_child')
          return {
            data: {
              id: 'agex_child',
              runId: 'imprun_1',
              parentExecutionId: 'agex_parent',
              harnessSessionId: 'hses_child',
              harnessKey: 'codex-cli',
              status: 'running',
            },
            error: null,
          }
        if (id === 'agex_parent')
          return {
            data: {
              id: 'agex_parent',
              runId: 'imprun_1',
              parentExecutionId: null,
              harnessSessionId: 'hses_parent',
              harnessKey: 'claude-code',
              status: 'running',
            },
            error: null,
          }
        return {
          data: null,
          error: {
            code: 'projects/execution-not-found',
            httpStatus: 404,
            message: 'Not found',
          },
        }
      }
    )
    mocks.retrieveRun.mockResolvedValue({
      data: { id: 'imprun_1', projectId: 'prj_1', issueId: 'iss_1' },
      error: null,
    })
    mocks.retrieveSession.mockImplementation(
      async (_org: string, id: string) => {
        if (id === 'hses_child')
          return {
            data: {
              id: 'hses_child',
              tenantId,
              projectId: 'prj_1',
              externalSessionId: 'native_child_1',
              harnessKey: 'codex',
              status: 'active',
            },
            error: null,
          }
        if (id === 'hses_parent')
          return {
            data: {
              id: 'hses_parent',
              tenantId,
              projectId: 'prj_1',
              externalSessionId: 'native_parent_1',
              harnessKey: 'claude',
              status: 'active',
            },
            error: null,
          }
        return {
          data: null,
          error: {
            code: 'projects/harness-session-not-found',
            httpStatus: 404,
            message: 'Not found',
          },
        }
      }
    )
    mocks.currentAuthorization.mockImplementation(
      async (_org: string, sessionId: string, issueId: string) => ({
        data: {
          object: 'session-authorization',
          sessionId,
          issueId,
          events: [],
          permission: { authorizedActions: [], prohibitions: [] },
        },
        error: null,
      })
    )
    mocks.findObserverBySession.mockResolvedValue(null)
    mocks.createObserver.mockImplementation(
      async (data: Record<string, unknown>) => {
        observers.set(data.id as string, data)
        return data
      }
    )
    mocks.retrieveObserver.mockImplementation(
      async (_tenant: string, id: string) => {
        return observers.get(id) ?? null
      }
    )
    mocks.updateObserver.mockImplementation(
      async (_tenant: string, id: string, data: Record<string, unknown>) => {
        const current = observers.get(id)
        if (!current) return null
        const updated = { ...current, ...data }
        observers.set(id, updated)
        return updated
      }
    )
    mocks.createObserverCredential.mockImplementation(
      async (data: Record<string, unknown>) => {
        credentials.set(data.tokenHash as string, data)
        return data
      }
    )
    mocks.findCredentialByHash.mockImplementation(
      async (_tenant: string, hash: string) => credentials.get(hash) ?? null
    )
    mocks.findLatestBinding.mockImplementation(
      async (
        _tenant: string,
        externalSessionId: string,
        harnessKey: string
      ) => {
        const matching = bindings.filter((binding) => {
          const observer = observers.get(binding.observerInstanceId as string)
          return (
            binding.externalSessionId === externalSessionId &&
            observer?.harnessKey === harnessKey
          )
        })
        return matching.at(-1) ?? null
      }
    )
    mocks.createBinding.mockImplementation(
      async (data: Record<string, unknown>) => {
        bindings.push(data)
        return data
      }
    )
    mocks.listUnboundEvents.mockResolvedValue([])
    mocks.attachTurnsToExecution.mockResolvedValue(0)
    mocks.attachItemsToExecution.mockResolvedValue(0)
    mocks.lockIngestAuthority.mockResolvedValue(true)
    mocks.findEventsBySourceIds.mockResolvedValue([])
    mocks.createEvents.mockImplementation(
      async (rows: Record<string, unknown>[]) => {
        events.push(...rows)
        return rows
      }
    )
    mocks.findOpenTurn.mockResolvedValue(null)
    mocks.listOpenTurns.mockResolvedValue([])
    mocks.listOpenItems.mockResolvedValue([])
    mocks.createItems.mockImplementation(
      async (rows: Record<string, unknown>[]) => {
        items.push(...rows)
      }
    )
    mocks.recordRecognizedEvents.mockResolvedValue({
      recognizedEventCount: 1,
      recognizedClassCounts: {},
      lastRecognizedEventAt: 1n,
    })
    mocks.retrieveProjection.mockResolvedValue(null)
    mocks.upsertProjection.mockImplementation(async (data: unknown) => data)
    mocks.touchExecutionActivityIfStale.mockResolvedValue(undefined)

    const registered = await service.registerObserver('org_1', {
      projectId: 'prj_1',
      executionId: 'agex_child',
      harnessSessionId: 'hses_child',
      adapterInstanceId: 'agex_child',
      externalSessionId: 'native_child_1',
      harnessKey: 'codex-cli',
    })
    expect(registered.error).toBeNull()
    expect(registered.data).toMatchObject({
      object: 'projects.runtime-observer',
      projectId: 'prj_1',
      externalSessionId: 'native_child_1',
      harnessKey: 'codex-cli',
    })

    const minted = await service.mintObserverCredential(
      'org_1',
      registered.data!.id,
      {}
    )
    expect(minted.error).toBeNull()

    const ingested = await ingestService.ingestRuntimeEvents(
      'org_1',
      minted.data!.token,
      {
        events: [
          {
            sourceEventId: 'src_child_1',
            credentialId: minted.data!.id,
            occurredAt: 1700000100,
            organizationId: 'org_1',
            projectId: 'prj_1',
            externalSessionId: 'native_child_1',
            harnessKey: 'codex-cli',
            source: 'hook',
            kind: 'tool.started',
            nativeItemId: 'tool_1',
            safeAttributes: { toolName: 'bash' },
          },
        ],
      }
    )
    expect(ingested.error).toBeNull()
    expect(ingested.data).toHaveLength(1)
    expect(ingested.data?.[0]?.duplicate).toBe(false)
    expect(ingested.data?.[0]?.event.executionId).toBe('agex_child')
    expect(mocks.currentAuthorization).not.toHaveBeenCalled()
    expect(mocks.recordAuthorization).not.toHaveBeenCalled()
  })

  it('registers and ingests for a delegated child execution even when its stored harness session belongs to a parent harness or the execution already completed', async () => {
    const observers = new Map<string, Record<string, unknown>>()
    const credentials = new Map<string, Record<string, unknown>>()
    const bindings: Array<Record<string, unknown>> = []

    mocks.retrieveExecution.mockResolvedValue({
      data: {
        id: 'agex_child',
        runId: 'imprun_1',
        parentExecutionId: 'agex_parent',
        harnessSessionId: 'hses_parent',
        harnessKey: null,
        status: 'completed',
      },
      error: null,
    })
    mocks.retrieveRun.mockResolvedValue({
      data: { id: 'imprun_1', projectId: 'prj_1', issueId: 'iss_1' },
      error: null,
    })
    mocks.findObserverBySession.mockResolvedValue(null)
    mocks.createObserver.mockImplementation(
      async (data: Record<string, unknown>) => {
        observers.set(data.id as string, data)
        return data
      }
    )
    mocks.retrieveObserver.mockImplementation(
      async (_tenant: string, id: string) => observers.get(id) ?? null
    )
    mocks.updateObserver.mockImplementation(
      async (_tenant: string, id: string, data: Record<string, unknown>) => {
        const current = observers.get(id)
        if (!current) return null
        const updated = { ...current, ...data }
        observers.set(id, updated)
        return updated
      }
    )
    mocks.createObserverCredential.mockImplementation(
      async (data: Record<string, unknown>) => {
        credentials.set(data.tokenHash as string, data)
        return data
      }
    )
    mocks.findCredentialByHash.mockImplementation(
      async (_tenant: string, hash: string) => credentials.get(hash) ?? null
    )
    mocks.findLatestBinding.mockImplementation(
      async (
        _tenant: string,
        externalSessionId: string,
        harnessKey: string
      ) => {
        const matching = bindings.filter((binding) => {
          const observer = observers.get(binding.observerInstanceId as string)
          return (
            binding.externalSessionId === externalSessionId &&
            observer?.harnessKey === harnessKey
          )
        })
        return matching.at(-1) ?? null
      }
    )
    mocks.createBinding.mockImplementation(
      async (data: Record<string, unknown>) => {
        bindings.push(data)
        return data
      }
    )
    mocks.listUnboundEvents.mockResolvedValue([])
    mocks.attachTurnsToExecution.mockResolvedValue(0)
    mocks.attachItemsToExecution.mockResolvedValue(0)
    mocks.lockIngestAuthority.mockResolvedValue(true)
    mocks.findEventsBySourceIds.mockResolvedValue([])
    mocks.createEvents.mockImplementation(
      async (rows: Record<string, unknown>[]) => rows
    )
    mocks.findOpenTurn.mockResolvedValue(null)
    mocks.listOpenTurns.mockResolvedValue([])
    mocks.listOpenItems.mockResolvedValue([])
    mocks.recordRecognizedEvents.mockResolvedValue({
      recognizedEventCount: 1,
      recognizedClassCounts: {},
      lastRecognizedEventAt: 1n,
    })
    mocks.retrieveProjection.mockResolvedValue(null)
    mocks.upsertProjection.mockImplementation(async (data: unknown) => data)
    mocks.touchExecutionActivityIfStale.mockResolvedValue(undefined)

    const registered = await service.registerObserver('org_1', {
      executionId: 'agex_child',
      adapterInstanceId: 'agex_child',
      externalSessionId: 'native_child_2',
      harnessKey: 'codex',
      machineId: 'mach_1',
      harnessVersion: '0.12.0',
    })
    expect(registered.error).toBeNull()
    expect(registered.data?.harnessKey).toBe('codex-cli')
    expect(bindings.at(-1)).toMatchObject({
      executionId: 'agex_child',
      projectId: 'prj_1',
      machineId: 'mach_1',
      harnessVersion: '0.12.0',
    })

    const minted = await service.mintObserverCredential(
      'org_1',
      registered.data!.id,
      {}
    )
    expect(minted.error).toBeNull()

    const ingested = await ingestService.ingestRuntimeEvents(
      'org_1',
      minted.data!.token,
      {
        events: [
          {
            sourceEventId: 'src_child_2',
            credentialId: minted.data!.id,
            occurredAt: 1700000200,
            organizationId: 'org_1',
            projectId: 'prj_1',
            externalSessionId: 'native_child_2',
            harnessKey: 'codex-cli',
            source: 'hook',
            kind: 'tool.started',
            nativeItemId: 'tool_2',
            safeAttributes: { toolName: 'bash' },
          },
        ],
      }
    )
    expect(ingested.error).toBeNull()
    expect(ingested.data?.[0]?.event.executionId).toBe('agex_child')
    expect(mocks.retrieveSession).not.toHaveBeenCalled()
    expect(mocks.currentAuthorization).not.toHaveBeenCalled()
    expect(mocks.recordAuthorization).not.toHaveBeenCalled()
  })

  it('registers and binds a session-scoped observer without requiring an Execution or work authorization', async () => {
    const observers = new Map<string, Record<string, unknown>>()
    const bindings: Array<Record<string, unknown>> = []

    mocks.retrieveSession.mockResolvedValue({
      data: {
        id: 'session-a',
        tenantId,
        status: 'active',
        projectId: 'project-a',
        externalSessionId: 'native-a',
        harnessKey: 'codex',
      },
      error: null,
    })
    mocks.findObserverBySession.mockResolvedValue(null)
    mocks.createObserver.mockImplementation(
      async (data: Record<string, unknown>) => {
        observers.set(data.id as string, data)
        return data
      }
    )
    mocks.retrieveObserver.mockImplementation(
      async (_tenant: string, id: string) => observers.get(id) ?? null
    )
    mocks.findLatestBinding.mockResolvedValue(null)
    mocks.createBinding.mockImplementation(
      async (data: Record<string, unknown>) => {
        bindings.push(data)
        return data
      }
    )

    const result = await service.registerObserver('org_1', {
      projectId: 'project-a',
      harnessSessionId: 'session-a',
      issueId: 'issue-a',
      externalSessionId: 'native-a',
      harnessKey: 'codex-cli',
    })

    expect(result.error).toBeNull()
    expect(result.data?.object).toBe('projects.runtime-observer')
    expect(bindings).toHaveLength(1)
    expect(bindings[0]).toMatchObject({
      projectId: 'project-a',
      externalSessionId: 'native-a',
      executionId: null,
    })
    expect(mocks.retrieveExecution).not.toHaveBeenCalled()
    expect(mocks.retrieveRun).not.toHaveBeenCalled()
    expect(mocks.currentAuthorization).not.toHaveBeenCalled()
    expect(mocks.recordAuthorization).not.toHaveBeenCalled()
  })

  it('forwards machineId and harnessVersion when binding and claiming an observer for an execution', async () => {
    const observers = new Map<string, Record<string, unknown>>()
    const bindings: Array<Record<string, unknown>> = []

    mocks.retrieveExecution.mockResolvedValue({
      data: {
        id: 'agex-a',
        runId: 'imprun-a',
        harnessKey: 'codex',
        status: 'running',
      },
      error: null,
    })
    mocks.retrieveRun.mockResolvedValue({
      data: { id: 'imprun-a', projectId: 'project-a', issueId: 'issue-a' },
      error: null,
    })
    mocks.retrieveSession.mockResolvedValue({
      data: {
        id: 'session-a',
        tenantId,
        status: 'active',
        projectId: 'project-a',
        externalSessionId: 'native-a',
        harnessKey: 'codex',
      },
      error: null,
    })
    mocks.findObserverBySession.mockResolvedValue(null)
    mocks.createObserver.mockImplementation(
      async (data: Record<string, unknown>) => {
        observers.set(data.id as string, data)
        return data
      }
    )
    mocks.retrieveObserver.mockImplementation(
      async (_tenant: string, id: string) => observers.get(id) ?? null
    )
    mocks.findLatestBinding.mockImplementation(
      async () => bindings.at(-1) ?? null
    )
    mocks.createBinding.mockImplementation(
      async (data: Record<string, unknown>) => {
        bindings.push(data)
        return data
      }
    )
    mocks.listUnboundEvents.mockResolvedValue([])
    mocks.attachTurnsToExecution.mockResolvedValue(0)
    mocks.attachItemsToExecution.mockResolvedValue(0)
    mocks.retrieveProjection.mockResolvedValue(null)
    mocks.upsertProjection.mockImplementation(async (data: unknown) => data)

    const result = await service.registerObserver('org_1', {
      projectId: 'project-a',
      harnessSessionId: 'session-a',
      executionId: 'agex-a',
      externalSessionId: 'native-a',
      harnessKey: 'codex-cli',
      machineId: 'mach_1',
      harnessVersion: '0.12.0',
    })

    expect(result.error).toBeNull()
    expect(bindings).toHaveLength(2)
    expect(bindings[0]).toMatchObject({
      executionId: null,
      machineId: 'mach_1',
      harnessVersion: '0.12.0',
    })
    expect(bindings[1]).toMatchObject({
      executionId: 'agex-a',
      harnessSessionId: 'session-a',
      machineId: 'mach_1',
      harnessVersion: '0.12.0',
    })
  })

  it('keeps tenant and identity checks for sessions and executions without creating observers on mismatch', async () => {
    mocks.retrieveExecution.mockResolvedValueOnce({
      data: null,
      error: {
        code: 'projects/execution-not-found',
        message: 'Not found',
        httpStatus: 404,
      },
    })
    const missingExecution = await service.registerObserver('org_1', {
      executionId: 'agex_foreign',
      externalSessionId: 'native-a',
      harnessKey: 'codex-cli',
    })
    expect(missingExecution).toMatchObject({
      data: null,
      error: {
        code: 'projects/execution-not-found',
        param: 'executionId',
      },
    })

    mocks.retrieveSession.mockResolvedValueOnce({
      data: null,
      error: {
        code: 'projects/harness-session-not-found',
        message: 'Not found',
        httpStatus: 404,
      },
    })
    const missingSession = await service.registerObserver('org_1', {
      harnessSessionId: 'hses_foreign',
      externalSessionId: 'native-a',
      harnessKey: 'codex-cli',
    })
    expect(missingSession).toMatchObject({
      data: null,
      error: {
        code: 'projects/harness-session-not-found',
        param: 'harnessSessionId',
      },
    })

    mocks.retrieveSession.mockResolvedValue({
      data: {
        id: 'session-a',
        tenantId,
        status: 'active',
        projectId: 'project-a',
        externalSessionId: 'native-a',
        harnessKey: 'codex',
      },
      error: null,
    })
    const sessionMismatch = await service.registerObserver('org_1', {
      projectId: 'project-a',
      harnessSessionId: 'session-a',
      externalSessionId: 'other',
      harnessKey: 'codex-cli',
    })
    expect(sessionMismatch).toMatchObject({
      data: null,
      error: {
        code: 'projects/runtime-cross-session-denied',
        param: 'externalSessionId',
      },
    })
    expect(sessionMismatch.error?.message).toContain('externalSessionId')

    const harnessMismatch = await service.registerObserver('org_1', {
      projectId: 'project-a',
      harnessSessionId: 'session-a',
      externalSessionId: 'native-a',
      harnessKey: 'claude-code',
    })
    expect(harnessMismatch).toMatchObject({
      data: null,
      error: {
        code: 'projects/runtime-cross-session-denied',
        param: 'harnessKey',
      },
    })
    expect(harnessMismatch.error?.message).toContain('harnessKey')

    const projectMismatch = await service.registerObserver('org_1', {
      projectId: 'other-project',
      harnessSessionId: 'session-a',
      externalSessionId: 'native-a',
      harnessKey: 'codex-cli',
    })
    expect(projectMismatch).toMatchObject({
      data: null,
      error: {
        code: 'projects/runtime-cross-session-denied',
        param: 'projectId',
      },
    })
    expect(projectMismatch.error?.message).toContain('projectId')

    mocks.retrieveExecution.mockResolvedValue({
      data: {
        id: 'agex_1',
        runId: 'imprun_1',
        harnessKey: 'codex-cli',
        status: 'running',
      },
      error: null,
    })
    mocks.retrieveRun.mockResolvedValue({
      data: { id: 'imprun_1', projectId: 'project-b', issueId: 'issue-b' },
      error: null,
    })
    const executionProjectMismatch = await service.registerObserver('org_1', {
      projectId: 'project-a',
      executionId: 'agex_1',
      externalSessionId: 'native-a',
      harnessKey: 'codex-cli',
    })
    expect(executionProjectMismatch).toMatchObject({
      data: null,
      error: {
        code: 'projects/runtime-cross-session-denied',
        param: 'projectId',
      },
    })

    const executionHarnessMismatch = await service.registerObserver('org_1', {
      projectId: 'project-b',
      executionId: 'agex_1',
      externalSessionId: 'native-a',
      harnessKey: 'claude-code',
    })
    expect(executionHarnessMismatch).toMatchObject({
      data: null,
      error: {
        code: 'projects/runtime-cross-session-denied',
        param: 'harnessKey',
      },
    })

    const sessionExecutionProjectMismatch = await service.registerObserver(
      'org_1',
      {
        executionId: 'agex_1',
        harnessSessionId: 'session-a',
        externalSessionId: 'native-a',
        harnessKey: 'codex-cli',
      }
    )
    expect(sessionExecutionProjectMismatch).toMatchObject({
      data: null,
      error: {
        code: 'projects/runtime-cross-session-denied',
        param: 'harnessSessionId',
      },
    })

    expect(mocks.createObserver).not.toHaveBeenCalled()
    expect(mocks.createBinding).not.toHaveBeenCalled()
    expect(mocks.currentAuthorization).not.toHaveBeenCalled()
  })
})
