import express from 'express'
import request from 'supertest'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { GOLDEN_TRACES } from './otlp-fixtures.js'

const mocks = vi.hoisted(() => ({
  validateObserverCredential: vi.fn(),
  receiveOtlp: vi.fn(),
  ingestRuntimeEvents: vi.fn(),
  getExecutionTimeline: vi.fn(),
  listExecutionTurns: vi.fn(),
  listExecutionItems: vi.fn(),
  getTaskRollups: vi.fn(),
  getExecutionObserverStatus: vi.fn(),
  registerObserver: vi.fn(),
  mintObserverCredential: vi.fn(),
  revokeObserverCredential: vi.fn(),
  recordObserverHeartbeat: vi.fn(),
  claimBindingForExecution: vi.fn(),
  reconcileScope: vi.fn(),
}))

vi.mock('../runtime.observer.service.js', () => ({
  validateObserverCredential: mocks.validateObserverCredential,
  getExecutionObserverStatus: mocks.getExecutionObserverStatus,
  registerObserver: mocks.registerObserver,
  mintObserverCredential: mocks.mintObserverCredential,
  revokeObserverCredential: mocks.revokeObserverCredential,
  recordObserverHeartbeat: mocks.recordObserverHeartbeat,
}))
vi.mock('../runtime.binding.service.js', () => ({
  claimBindingForExecution: mocks.claimBindingForExecution,
}))
vi.mock('../runtime.reconcile.service.js', () => ({
  reconcileScope: mocks.reconcileScope,
}))
vi.mock('../runtime.otlp.service.js', () => ({
  receiveOtlp: mocks.receiveOtlp,
}))
vi.mock('../runtime.ingest.service.js', () => ({
  ingestRuntimeEvents: mocks.ingestRuntimeEvents,
}))
vi.mock('../runtime.timeline.service.js', () => ({
  getExecutionTimeline: mocks.getExecutionTimeline,
  listExecutionTurns: mocks.listExecutionTurns,
  listExecutionItems: mocks.listExecutionItems,
}))
vi.mock('../runtime.rollup.service.js', () => ({
  getTaskRollups: mocks.getTaskRollups,
}))
vi.mock('../../../http/internal-auth.js', () => ({
  requireInternalKey: (
    _req: unknown,
    _res: unknown,
    next: () => void
  ) => next(),
}))
vi.mock('../../../http/module-access.js', () => ({
  requireModules: () => (_req: unknown, _res: unknown, next: () => void) =>
    next(),
}))

import { createRuntimeRouter } from '../runtime.routes.js'
import { errorHandler } from '../../../http/error-handler.js'

function app() {
  const app = express()
  app.use(
    '/v1/organizations/:organizationId/runtime/otlp',
    express.raw({ type: 'application/x-protobuf', limit: '4mb' })
  )
  app.use(express.json({ limit: '1mb' }))
  app.use('/v1/organizations/:organizationId', createRuntimeRouter())
  app.use(errorHandler)
  return app
}

beforeEach(() => {
  vi.resetAllMocks()
  mocks.validateObserverCredential.mockResolvedValue({
    data: {
      credentialId: 'rtcred_1',
      observerInstanceId: 'rtobs_1',
      tenantId: 'tenant_1',
    },
    error: null,
  })
})

describe('runtime routes', () => {
  it('accepts an OTLP protobuf batch with an observer credential', async () => {
    mocks.receiveOtlp.mockResolvedValue({
      data: {
        signal: 'traces',
        harnessKey: 'codex-cli',
        harnessVersion: '0.162.1',
        accepted: 2,
        duplicates: 0,
        warnings: [],
        unrecognizedClasses: [],
      },
      error: null,
    })

    const response = await request(app())
      .post('/v1/organizations/org_1/runtime/otlp')
      .set('Authorization', 'Bearer pjrt_x')
      .set('Content-Type', 'application/x-protobuf')
      .send(Buffer.from(GOLDEN_TRACES))

    expect(response.status).toBe(202)
    expect(response.body.data).toMatchObject({
      signal: 'traces',
      accepted: 2,
    })
    expect(mocks.receiveOtlp).toHaveBeenCalledWith(
      'org_1',
      'pjrt_x',
      expect.objectContaining({
        contentType: 'application/x-protobuf',
        signal: null,
      })
    )
    const body = mocks.receiveOtlp.mock.calls[0][2] as { body: unknown }
    expect(body.body).toBeInstanceOf(Buffer)
  })

  it('rejects OTLP batches without a credential', async () => {
    const response = await request(app())
      .post('/v1/organizations/org_1/runtime/otlp')
      .set('Content-Type', 'application/x-protobuf')
      .send(Buffer.from(GOLDEN_TRACES))

    expect(response.status).toBe(401)
    expect(response.body.error.code).toBe(
      'projects/runtime-credential-invalid'
    )
    expect(mocks.receiveOtlp).not.toHaveBeenCalled()
  })

  it('rejects non-protobuf OTLP content', async () => {
    const response = await request(app())
      .post('/v1/organizations/org_1/runtime/otlp')
      .set('Authorization', 'Bearer pjrt_x')
      .set('Content-Type', 'application/json')
      .send({ events: [] })

    expect(response.status).toBe(415)
    expect(response.body.error.code).toBe(
      'projects/runtime-otlp-unsupported-media'
    )
  })

  it('accepts a JSON envelope batch for hook adapters', async () => {
    mocks.ingestRuntimeEvents.mockResolvedValue({
      data: [{ event: { id: 'rtev_1' }, duplicate: false }],
      error: null,
    })

    const response = await request(app())
      .post('/v1/organizations/org_1/runtime/events')
      .set('Authorization', 'Bearer pjrt_x')
      .send({
        events: [
          {
            sourceEventId: 'src_1',
            credentialId: 'rtcred_1',
            occurredAt: 1000,
            organizationId: 'org_1',
            externalSessionId: 'native_1',
            harnessKey: 'codex-cli',
            source: 'hook',
            kind: 'turn.started',
          },
        ],
      })

    expect(response.status).toBe(202)
    expect(mocks.ingestRuntimeEvents).toHaveBeenCalledWith(
      'org_1',
      'pjrt_x',
      expect.objectContaining({ events: expect.any(Array) })
    )
  })

  it('reads an execution timeline with filters', async () => {
    mocks.getExecutionTimeline.mockResolvedValue({
      data: {
        executionId: 'agex_1',
        runId: 'imprun_1',
        turns: [
          {
            id: 'exturn_1',
            executionId: 'agex_1',
            nativeTurnId: 'turn_1',
            startedAt: 1000n,
            endedAt: 1050n,
            stopReason: 'completed',
            provenance: 'native-log',
          },
        ],
        entries: [
          {
            entry: 'semantic',
            id: 'verification:verchk_1',
            occurredAt: 1030,
            title: 'Verified: unit',
            status: 'completed',
            source: 'verification',
            executionId: 'agex_1',
          },
        ],
        nextCursor: null,
        hasMore: false,
      },
      error: null,
    })

    const response = await request(app()).get(
      '/v1/organizations/org_1/runtime/executions/agex_1/timeline?kinds=tool_call,model_call&limit=50'
    )

    expect(response.status).toBe(200)
    expect(mocks.getExecutionTimeline).toHaveBeenCalledWith('org_1', 'agex_1', {
      kinds: ['tool_call', 'model_call'],
      limit: 50,
    })
    expect(response.body.data.entries).toHaveLength(1)
    expect(response.body.data.turns[0]).toMatchObject({ id: 'exturn_1' })
  })

  it('lists execution turns and items', async () => {
    mocks.listExecutionTurns.mockResolvedValue({ data: [], error: null })
    mocks.listExecutionItems.mockResolvedValue({
      data: {
        items: [
          {
            id: 'exitem_1',
            executionId: 'agex_1',
            turnId: 'exturn_1',
            kind: 'command',
            title: 'bash',
            status: 'completed',
            startedAt: 1010n,
            endedAt: 1020n,
            durationMs: null,
            safeAttributesJson: { toolName: 'bash' },
            contentRef: null,
            provenance: 'native-log',
            modelCall: null,
          },
        ],
        nextCursor: null,
        hasMore: false,
      },
      error: null,
    })

    const turns = await request(app()).get(
      '/v1/organizations/org_1/runtime/executions/agex_1/turns'
    )
    expect(turns.status).toBe(200)
    expect(mocks.listExecutionTurns).toHaveBeenCalledWith('org_1', 'agex_1')

    const items = await request(app()).get(
      '/v1/organizations/org_1/runtime/executions/agex_1/items?turnId=exturn_1'
    )
    expect(items.status).toBe(200)
    expect(mocks.listExecutionItems).toHaveBeenCalledWith('org_1', 'agex_1', {
      turnId: 'exturn_1',
    })
    expect(items.body.data.items[0]).toMatchObject({
      kind: 'command',
      title: 'bash',
    })
  })

  it('reads task rollups for a run', async () => {
    mocks.getTaskRollups.mockResolvedValue({
      data: [
        {
          id: 'taskrr_1',
          runId: 'imprun_1',
          taskId: 'itask_1',
          executionId: 'agex_1',
          computedAt: 2000n,
          windowStart: 1000n,
          windowEnd: 2000n,
          elapsedMs: 1000n,
          modelMs: 20n,
          toolMs: 10n,
          humanWaitMs: 0n,
          quietMs: 910n,
          toolCount: 1,
          failedTools: 0,
          editCount: 0,
          filesTouched: 0,
          tokensIn: 10,
          tokensOut: 20,
          costUsd: null,
          derived: true,
        },
      ],
      error: null,
    })

    const response = await request(app()).get(
      '/v1/organizations/org_1/runtime/runs/imprun_1/task-rollups'
    )
    expect(response.status).toBe(200)
    expect(mocks.getTaskRollups).toHaveBeenCalledWith('org_1', 'imprun_1')
    expect(response.body.data[0]).toMatchObject({
      taskId: 'itask_1',
      derived: true,
    })
  })

  it('reads observer status for an execution', async () => {
    mocks.getExecutionObserverStatus.mockResolvedValue({
      data: {
        object: 'projects.observer-status',
        executionId: 'agex_1',
        observer: null,
        bindingGeneration: null,
        capabilities: [],
        recognizedByClass: {},
      },
      error: null,
    })

    const response = await request(app()).get(
      '/v1/organizations/org_1/runtime/executions/agex_1/observer'
    )
    expect(response.status).toBe(200)
    expect(mocks.getExecutionObserverStatus).toHaveBeenCalledWith(
      'org_1',
      'agex_1'
    )
    expect(response.body.data.observer).toBeNull()
  })

  it('registers an observer for a tracked launcher lineage', async () => {
    mocks.registerObserver.mockResolvedValue({
      data: { object: 'projects.runtime-observer', id: 'rtobs_9' },
      error: null,
    })

    const response = await request(app())
      .post('/v1/organizations/org_1/runtime/observers')
      .send({
        externalSessionId: 'child-native-1',
        harnessKey: 'codex',
        harnessVersion: '0.50.0',
      })

    expect(response.status).toBe(201)
    expect(mocks.registerObserver).toHaveBeenCalledWith('org_1', {
      externalSessionId: 'child-native-1',
      harnessKey: 'codex',
      harnessVersion: '0.50.0',
    })
    expect(response.body.data.id).toBe('rtobs_9')
  })

  it('mints an observer credential exactly once per call', async () => {
    mocks.mintObserverCredential.mockResolvedValue({
      data: {
        id: 'rtcred_9',
        token: 'pjrt_child-secret',
        scopes: ['runtime:ingest'],
        expiresAt: 1791824000,
      },
      error: null,
    })

    const response = await request(app())
      .post('/v1/organizations/org_1/runtime/observers/rtobs_9/credentials')
      .send({ ttlSeconds: 3600 })

    expect(response.status).toBe(201)
    expect(mocks.mintObserverCredential).toHaveBeenCalledWith(
      'org_1',
      'rtobs_9',
      { ttlSeconds: 3600 }
    )
    expect(response.body.data.token).toBe('pjrt_child-secret')
  })

  it('revokes an observer credential at launch completion', async () => {
    mocks.revokeObserverCredential.mockResolvedValue({
      data: { revoked: true },
      error: null,
    })

    const response = await request(app()).post(
      '/v1/organizations/org_1/runtime/observer-credentials/rtcred_9/revoke'
    )

    expect(response.status).toBe(200)
    expect(mocks.revokeObserverCredential).toHaveBeenCalledWith(
      'org_1',
      'rtcred_9'
    )
    expect(response.body.data.revoked).toBe(true)
  })

  it('records a heartbeat for the credential-bound observer', async () => {
    mocks.recordObserverHeartbeat.mockResolvedValue({
      data: { object: 'projects.runtime-observer', id: 'rtobs_1' },
      error: null,
    })

    const response = await request(app())
      .post('/v1/organizations/org_1/runtime/observers/heartbeat')
      .set('authorization', 'Bearer pjrt_hook')
      .send({ recognizedEventsTotal: 4 })

    expect(response.status).toBe(200)
    expect(mocks.recordObserverHeartbeat).toHaveBeenCalledWith(
      'org_1',
      'rtobs_1',
      { recognizedEventsTotal: 4 },
      { hasMcpActivity: false, hasProcessActivity: true }
    )
  })

  it('claims a late binding through the operator route', async () => {
    mocks.claimBindingForExecution.mockResolvedValue({
      data: {
        object: 'projects.runtime-binding',
        bindingGeneration: 1,
      },
      error: null,
    })

    const response = await request(app())
      .post('/v1/organizations/org_1/runtime/bindings/claim')
      .send({
        externalSessionId: 'native_child',
        executionId: 'agex_child',
        harnessSessionId: 'hses_child',
      })

    expect(response.status).toBe(200)
    expect(mocks.claimBindingForExecution).toHaveBeenCalledWith(
      'org_1',
      'native_child',
      { executionId: 'agex_child', harnessSessionId: 'hses_child' }
    )
  })

  it('runs dry reconciliation over a run scope by default', async () => {
    mocks.reconcileScope.mockResolvedValue({
      data: {
        executions: [],
        findingCount: 0,
        healedCount: 0,
        reportedCount: 0,
      },
      error: null,
    })

    const response = await request(app())
      .post('/v1/organizations/org_1/runtime/reconcile')
      .send({ runId: 'imprun_1' })

    expect(response.status).toBe(200)
    expect(mocks.reconcileScope).toHaveBeenCalledWith('org_1', {
      runId: 'imprun_1',
      executionIds: undefined,
      dryRun: undefined,
    })
  })

  it('rejects reconciliation without a scope', async () => {
    const response = await request(app())
      .post('/v1/organizations/org_1/runtime/reconcile')
      .send({ dryRun: true })

    expect(response.status).toBe(400)
    expect(mocks.reconcileScope).not.toHaveBeenCalled()
  })
})
