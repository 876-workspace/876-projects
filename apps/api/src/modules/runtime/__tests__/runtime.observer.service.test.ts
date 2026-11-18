import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
  resolveEnabledTenant: vi.fn(),
  retrieveExecution: vi.fn(),
  findObserverBySession: vi.fn(),
  retrieveObserver: vi.fn(),
  createObserver: vi.fn(),
  updateObserver: vi.fn(),
  createObserverCredential: vi.fn(),
  findCredentialByHash: vi.fn(),
  revokeObserverCredential: vi.fn(),
  findBindingByExecution: vi.fn(),
  retrieveProjection: vi.fn(),
}))

vi.mock('../../delivery/index.js', () => ({
  resolveEnabledTenant: mocks.resolveEnabledTenant,
  retrieveExecution: mocks.retrieveExecution,
}))
vi.mock('../runtime.repository.js', () => ({
  findObserverBySession: mocks.findObserverBySession,
  retrieveObserver: mocks.retrieveObserver,
  createObserver: mocks.createObserver,
  updateObserver: mocks.updateObserver,
  createObserverCredential: mocks.createObserverCredential,
  findCredentialByHash: mocks.findCredentialByHash,
  revokeObserverCredential: mocks.revokeObserverCredential,
  findBindingByExecution: mocks.findBindingByExecution,
  retrieveProjection: mocks.retrieveProjection,
}))

const service = await import('../runtime.observer.service.js')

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
  it('creates generation state for a new native session', async () => {
    mocks.findObserverBySession.mockResolvedValue(null)
    mocks.createObserver.mockImplementation(async (data: unknown) => data)

    const result = await service.registerObserver('org_1', {
      projectId: 'prj_1',
      externalSessionId: 'native_1',
      harnessKey: 'claude-code',
    })

    expect(result.error).toBeNull()
    expect(result.data?.object).toBe('projects.runtime-observer')
    expect(mocks.createObserver).toHaveBeenCalledOnce()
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

  it('attributes adapterInstanceId when re-registering a stopped observer', async () => {
    mocks.findObserverBySession.mockResolvedValue(
      observerRow({ stoppedAt: 2000n })
    )

    const result = await service.registerObserver('org_1', {
      projectId: 'prj_1',
      externalSessionId: 'native_1',
      harnessKey: 'claude-code',
      adapterInstanceId: 'adapter_1',
    })

    expect(result.data).toBeNull()
    expect(result.error?.code).toBe('projects/runtime-observer-conflict')
    expect(result.error?.param).toBe('adapterInstanceId')
    expect(result.error?.message).toContain('adapterInstanceId')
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

  it('returns not-found for an unknown observer', async () => {
    mocks.retrieveObserver.mockResolvedValue(null)

    const result = await service.recordObserverHeartbeat(
      'org_1',
      'rtobs_missing',
      {},
      { hasMcpActivity: false, hasProcessActivity: false }
    )

    expect(result.data).toBeNull()
    expect(result.error?.code).toBe('projects/runtime-observer-not-found')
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
