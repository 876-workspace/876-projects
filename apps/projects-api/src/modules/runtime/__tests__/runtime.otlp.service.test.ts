import { beforeEach, describe, expect, it, vi } from 'vitest'
import { encodeTracesRequest } from './otlp-fixtures.js'

const mocks = vi.hoisted(() => ({
  resolveEnabledTenant: vi.fn(),
  validateObserverCredential: vi.fn(),
  ingestRuntimeEvents: vi.fn(),
  retrieveObserver: vi.fn(),
  refreshProjectionCoverage: vi.fn(),
  recordMalformedEvent: vi.fn(),
  recordObserverHeartbeat: vi.fn(),
}))

vi.mock('../../delivery/index.js', () => ({
  resolveEnabledTenant: mocks.resolveEnabledTenant,
}))
vi.mock('../runtime.observer.service.js', () => ({
  validateObserverCredential: mocks.validateObserverCredential,
  recordObserverHeartbeat: mocks.recordObserverHeartbeat,
}))
vi.mock('../runtime.ingest.service.js', () => ({
  ingestRuntimeEvents: mocks.ingestRuntimeEvents,
}))
vi.mock('../runtime.repository.js', () => ({
  retrieveObserver: mocks.retrieveObserver,
  recordMalformedEvent: mocks.recordMalformedEvent,
}))
vi.mock('../runtime.projection.service.js', () => ({
  refreshProjectionCoverage: mocks.refreshProjectionCoverage,
  observerCoverageInputs: () => ({
    expectedClasses: ['tool.started', 'tool.completed'],
    observedClasses: [],
  }),
}))

const service = await import('../runtime.otlp.service.js')

const tenantId = 'tenant_1'

function codexBatch(
  spans: Parameters<typeof encodeTracesRequest>[0][number]['spans']
) {
  return encodeTracesRequest([
    {
      scopeName: 'codex',
      resourceAttributes: [
        ['service.name', 'codex-cli'],
        ['service.version', '0.162.1'],
        ['thread.id', 'thread_1'],
      ],
      spans,
    },
  ])
}

beforeEach(() => {
  vi.resetAllMocks()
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
    id: 'rtobs_1',
    projectId: 'prj_1',
    harnessKey: 'codex-cli',
    externalSessionId: 'thread_1',
    capabilitiesJson: [],
    recognizedClassCounts: {},
  })
  mocks.ingestRuntimeEvents.mockImplementation(
    async (_org: string, _token: string, body: { events: unknown[] }) => ({
      data: body.events.map((event, index) => ({
        event: {
          ...(event as object),
          id: `rtev_${index}`,
          executionId: 'agex_1',
        },
        duplicate: false,
        turnId: null,
        itemId: null,
      })),
      error: null,
    })
  )
})

function input(overrides = {}) {
  return {
    contentType: 'application/x-protobuf',
    body: codexBatch([
      {
        name: 'codex.tool.call',
        startSeconds: 1000,
        endSeconds: 1002,
        attributes: [['tool.name', 'shell']],
      },
    ]),
    signal: null,
    harnessKey: null,
    harnessVersion: null,
    ...overrides,
  } as never
}

describe('receiveOtlp', () => {
  it('ingests a mapped batch with bounded diagnostics', async () => {
    const result = await service.receiveOtlp('org_1', 'pjrt_x', input())

    expect(result.error).toBeNull()
    expect(result.data).toMatchObject({
      signal: 'traces',
      harnessKey: 'codex-cli',
      harnessVersion: '0.162.1',
      accepted: 2,
      duplicates: 0,
    })
    const ingested = mocks.ingestRuntimeEvents.mock.calls[0][2] as {
      events: { kind: string; externalSessionId: string }[]
    }
    expect(ingested.events.map((event) => event.kind)).toEqual([
      'tool.started',
      'tool.completed',
    ])
    expect(ingested.events[0]?.externalSessionId).toBe('thread_1')
    expect(ingested.events[0]).toMatchObject({
      safeAttributes: { harnessIdentitySource: 'resource' },
    })
    expect(mocks.refreshProjectionCoverage).toHaveBeenCalledWith(
      tenantId,
      'agex_1',
      ['tool.started', 'tool.completed'],
      ['tool.started', 'tool.completed']
    )
  })

  it('rejects non-protobuf content and empty payloads', async () => {
    const media = await service.receiveOtlp(
      'org_1',
      'pjrt_x',
      input({ contentType: 'application/json' })
    )
    expect(media.error?.code).toBe('projects/runtime-otlp-unsupported-media')

    const empty = await service.receiveOtlp(
      'org_1',
      'pjrt_x',
      input({ body: new Uint8Array(0) })
    )
    expect(empty.error?.code).toBe('projects/runtime-otlp-empty')
    expect(mocks.ingestRuntimeEvents).not.toHaveBeenCalled()
  })

  it('rejects unknown harnesses and unsupported versions', async () => {
    const unknown = await service.receiveOtlp(
      'org_1',
      'pjrt_x',
      input({
        body: encodeTracesRequest([
          {
            resourceAttributes: [
              ['service.name', 'mystery-harness'],
              ['session.id', 's1'],
            ],
            spans: [{ name: 'work', startSeconds: 1000, endSeconds: 1001 }],
          },
        ]),
      })
    )
    expect(unknown.error?.code).toBe('projects/runtime-harness-unknown')

    const drifted = await service.receiveOtlp(
      'org_1',
      'pjrt_x',
      input({
        body: encodeTracesRequest([
          {
            resourceAttributes: [
              ['service.name', 'codex-cli'],
              ['service.version', '0.999.0'],
              ['thread.id', 'thread_1'],
            ],
            spans: [
              { name: 'codex.tool.call', startSeconds: 1000, endSeconds: 1001 },
            ],
          },
        ]),
      })
    )
    expect(drifted.error?.code).toBe(
      'projects/runtime-harness-version-unsupported'
    )
    expect(mocks.ingestRuntimeEvents).not.toHaveBeenCalled()
  })

  it('rejects batches without exactly one session identity', async () => {
    const missing = await service.receiveOtlp(
      'org_1',
      'pjrt_x',
      input({
        body: encodeTracesRequest([
          {
            resourceAttributes: [
              ['service.name', 'codex-cli'],
              ['service.version', '0.162.1'],
            ],
            spans: [
              { name: 'codex.tool.call', startSeconds: 1000, endSeconds: 1001 },
            ],
          },
        ]),
      })
    )
    expect(missing.error?.code).toBe('projects/runtime-session-missing')

    const split = await service.receiveOtlp(
      'org_1',
      'pjrt_x',
      input({
        body: encodeTracesRequest([
          {
            resourceAttributes: [
              ['service.name', 'codex-cli'],
              ['service.version', '0.162.1'],
              ['thread.id', 'thread_1'],
            ],
            spans: [
              { name: 'codex.tool.call', startSeconds: 1000, endSeconds: 1001 },
            ],
          },
          {
            resourceAttributes: [
              ['service.name', 'codex-cli'],
              ['service.version', '0.162.1'],
              ['thread.id', 'thread_2'],
            ],
            spans: [
              { name: 'codex.tool.call', startSeconds: 1000, endSeconds: 1001 },
            ],
          },
        ]),
      })
    )
    expect(split.error?.code).toBe('projects/runtime-session-missing')
  })

  it('rejects cross-tenant credentials and header mismatches', async () => {
    mocks.validateObserverCredential.mockResolvedValue({
      data: {
        credentialId: 'rtcred_1',
        observerInstanceId: 'rtobs_1',
        tenantId: 'tenant_other',
      },
      error: null,
    })
    const crossTenant = await service.receiveOtlp('org_1', 'pjrt_x', input())
    expect(crossTenant.error?.code).toBe(
      'projects/runtime-cross-session-denied'
    )

    mocks.validateObserverCredential.mockResolvedValue({
      data: {
        credentialId: 'rtcred_1',
        observerInstanceId: 'rtobs_1',
        tenantId,
      },
      error: null,
    })
    const mismatch = await service.receiveOtlp(
      'org_1',
      'pjrt_x',
      input({ harnessKey: 'claude-code' })
    )
    expect(mismatch.error?.code).toBe('projects/runtime-cross-session-denied')
  })

  it('rejects mixed harness resources even when an explicit header is present', async () => {
    const body = encodeTracesRequest(
      ['codex-cli', 'claude-code'].map((name) => ({
        resourceAttributes: [
          ['service.name', name],
          ['service.version', '0.162.1'],
          ['session.id', 'thread_1'],
        ] as [string, string][],
        spans: [
          { name: 'codex.tool.call', startSeconds: 1000, endSeconds: 1001 },
        ],
      }))
    )
    const result = await service.receiveOtlp(
      'org_1',
      'pjrt_x',
      input({ body, harnessKey: 'codex-cli' })
    )
    expect(result.error?.code).toBe('projects/runtime-cross-session-denied')
    expect(mocks.ingestRuntimeEvents).not.toHaveBeenCalled()
  })

  it('prefers explicit headers and signals over sniffing', async () => {
    const result = await service.receiveOtlp(
      'org_1',
      'pjrt_x',
      input({ signal: 'traces', harnessVersion: '0.162.1' })
    )
    expect(result.error).toBeNull()
    expect(result.data?.signal).toBe('traces')
  })
})
