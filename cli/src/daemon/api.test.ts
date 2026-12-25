import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'

import type { DaemonHttpApi } from '@876/projects/agent-daemon'
import type { RuntimeEventIngest } from '@876/projects/runtime/envelope'
import type { ServiceCredential } from '@876/projects/shared/core/service-auth/client'

import { createLaunchProjectsClient } from '../projects.js'
import {
  createDaemonApi,
  createDaemonVerificationApi,
  type RuntimeDeliveryClient,
} from './api.js'
import { Outbox, runtimeEventsKey, type QueuedOp } from './outbox.js'
import { ObserverTokens } from './taps/observer-tokens.js'
import { sessionStatusFixture } from '../session-fixture.js'

function fakeHttp(): DaemonHttpApi {
  return {
    session: vi.fn(),
    sessionStatus: vi.fn(),
    reports: vi.fn(),
    brief: vi.fn(),
    get: vi.fn(),
    post: vi.fn().mockResolvedValue({ data: { id: 'rep_1' }, error: null }),
    patch: vi.fn(),
  }
}

function createRuntimeEvent(
  overrides: Partial<RuntimeEventIngest> = {}
): RuntimeEventIngest {
  return {
    sourceEventId: 'native_1:0:0',
    credentialId: '',
    occurredAt: 1_800_000_000,
    organizationId: 'org_123',
    projectId: 'prj_1',
    externalSessionId: 'native_1',
    harnessKey: 'claude',
    harnessVersion: null,
    source: 'native-log',
    kind: 'turn.started',
    turnId: 't1',
    nativeItemId: null,
    safeAttributes: { provenance: 'stream' },
    ...overrides,
  }
}

function createRuntimeEventsOp(
  events: RuntimeEventIngest[] = [createRuntimeEvent()],
  observerId = 'rtobs_1'
): Extract<QueuedOp, { kind: 'runtime-events' }> {
  return {
    key: runtimeEventsKey(observerId, events),
    executionId: 'agex_1',
    kind: 'runtime-events',
    body: { observerId, events },
    createdAt: 1000,
    attempts: 0,
    nextAttemptAt: 1000,
  }
}

describe('createDaemonApi deliver', () => {
  it('sends changes to /delivery/executions/<id>/changes and keeps other kinds unchanged', async () => {
    const postMock = vi
      .fn()
      .mockResolvedValue({ data: { id: 'rep_1' }, error: null })
    const fakeHttp: DaemonHttpApi = {
      session: vi.fn(),
    sessionStatus: vi.fn(),
      reports: vi.fn(),
      brief: vi.fn(),
      get: vi.fn(),
      post: postMock,
      patch: vi.fn(),
    }

    const api = createDaemonApi(fakeHttp)

    // changes
    const changesOp: QueuedOp = {
      key: 'changes:agex_1',
      executionId: 'agex_1',
      kind: 'changes',
      body: { paths: [{ path: 'a.ts', status: 'modified' }] },
      createdAt: 1000,
      attempts: 0,
      nextAttemptAt: 1000,
    }
    const changesRes = await api.deliver(changesOp)
    expect(changesRes).toEqual({ ok: true })
    expect(postMock).toHaveBeenLastCalledWith(
      '/delivery/executions/agex_1/changes',
      changesOp.body,
      expect.anything()
    )

    // bind
    const bindOp: QueuedOp = {
      key: 'bind:agex_1',
      executionId: 'agex_1',
      kind: 'bind',
      body: { machineId: 'host_1' },
      createdAt: 1000,
      attempts: 0,
      nextAttemptAt: 1000,
    }
    await api.deliver(bindOp)
    expect(postMock).toHaveBeenLastCalledWith(
      '/delivery/executions/agex_1/runtime-binding',
      bindOp.body,
      expect.anything()
    )

    // runtime-update
    const ruOp: QueuedOp = {
      key: 'ru:agex_1',
      executionId: 'agex_1',
      kind: 'runtime-update',
      body: { runtimeStatus: 'exited', exitedAt: 1_800_000_000 },
      createdAt: 1000,
      attempts: 0,
      nextAttemptAt: 1000,
    }
    await api.deliver(ruOp)
    expect(postMock).toHaveBeenLastCalledWith(
      '/delivery/executions/agex_1/runtime-update',
      ruOp.body,
      expect.anything()
    )

    // report
    const reportOp: QueuedOp = {
      key: 'report:agex_1',
      executionId: 'agex_1',
      kind: 'report',
      body: { summary: 'ok' },
      createdAt: 1000,
      attempts: 0,
      nextAttemptAt: 1000,
    }
    const reportRes = await api.deliver(reportOp)
    expect(reportRes).toEqual({ ok: true, reportId: 'rep_1' })
    expect(postMock).toHaveBeenLastCalledWith(
      '/delivery/executions/agex_1/reports',
      reportOp.body,
      expect.anything()
    )

    // end-session
    const endOp: QueuedOp = {
      key: 'end:agex_1',
      executionId: 'agex_1',
      kind: 'end-session',
      body: { outcome: 'succeeded' },
      createdAt: 1000,
      attempts: 0,
      nextAttemptAt: 1000,
    }
    await api.deliver(endOp)
    expect(postMock).toHaveBeenLastCalledWith(
      '/delivery/agent-sessions/agex_1/end',
      endOp.body,
      expect.anything()
    )
  })

  it('unwraps DaemonCommandList envelopes and posts ack and result reports via DAEMON_ENDPOINTS', async () => {
    const command = {
      object: 'daemon-command',
      id: 'dcmd/1',
      kind: 'heavy_job',
      machineId: 'mach/1',
      machineLabel: 'worker',
      status: 'pending',
      requestedByExecutionId: null,
      createdAt: 100,
      acknowledgedAt: null,
      startedAt: null,
      finishedAt: null,
      expiresAt: 1000,
      payload: {
        repositoryId: null,
        repositoryUrl: 'https://github.com/876/projects.git',
        commitSha: 'a'.repeat(40),
        script: 'test',
        jobClass: 'test',
        workspaceFilter: null,
        targets: [],
        key: 'projects:test',
        maxWaitMs: 60_000,
      },
      result: null,
    }
    const getMock = vi.fn().mockResolvedValue({
      data: { object: 'list', data: [command], has_more: false },
      error: null,
    })
    const postMock = vi.fn().mockResolvedValue({ data: command, error: null })
    const api = createDaemonApi({
      session: vi.fn(),
    sessionStatus: vi.fn(),
      reports: vi.fn(),
      brief: vi.fn(),
      get: getMock,
      post: postMock,
    } as unknown as DaemonHttpApi)

    const listed = await api.commands?.('mach/1', new AbortController().signal)
    expect(getMock).toHaveBeenCalledWith(
      '/delivery/daemon/commands?machineId=mach%2F1',
      expect.any(AbortSignal)
    )
    expect(listed).toEqual([command])

    expect(await api.ackCommand?.('dcmd/1')).toBe(true)
    expect(postMock).toHaveBeenCalledWith(
      '/delivery/daemon/commands/dcmd%2F1/ack',
      {},
      expect.any(AbortSignal)
    )

    expect(
      await api.reportCommandResult?.('dcmd/1', {
        machineId: 'mach/1',
        status: 'succeeded',
        exitCode: 0,
        busy: false,
        outputTail: 'ok',
        worktreeRemoved: true,
      })
    ).toBe(true)
    expect(postMock).toHaveBeenLastCalledWith(
      '/delivery/daemon/commands/dcmd%2F1/result',
      {
        machineId: 'mach/1',
        status: 'succeeded',
        exitCode: 0,
        busy: false,
        outputTail: 'ok',
        worktreeRemoved: true,
      },
      expect.any(AbortSignal)
    )
  })

  it('returns acceptedT3Executions from machineHeartbeat responses', async () => {
    const postMock = vi.fn().mockResolvedValue({
      data: {
        draining: false,
        repositories: [{ id: 'repo_1', url: null }],
        acceptedT3Executions: [
          {
            executionId: 'agex_t3',
            organizationId: 'org_1',
            threadRef: 'thread_4',
            runRef: null,
            environmentUrl: 'http://127.0.0.1:3773',
          },
        ],
      },
      error: null,
    })
    const api = createDaemonApi({ ...fakeHttp(), post: postMock })
    const res = await api.machineHeartbeat?.('mach_1', 'cred_1', {
      sampledAt: 1000,
    })
    expect(res).toEqual({
      draining: false,
      repositories: [{ id: 'repo_1', url: null }],
      acceptedT3Executions: [
        {
          executionId: 'agex_t3',
          organizationId: 'org_1',
          threadRef: 'thread_4',
          runRef: null,
          environmentUrl: 'http://127.0.0.1:3773',
        },
      ],
    })
  })

  it('resends a heartbeat without the facts an older server rejects and reports what it dropped', async () => {
    const postMock = vi
      .fn()
      .mockResolvedValueOnce({
        data: null,
        error: { message: 'Invalid facts.runtimes: Unrecognized key: "runtimes"' },
      })
      .mockResolvedValueOnce({
        data: { draining: false, repositories: [] },
        error: null,
      })
    const downgrades: string[][] = []
    const api = createDaemonApi({ ...fakeHttp(), post: postMock }, null, {
      onHeartbeatDowngrade: (dropped) => downgrades.push(dropped),
    })
    const body = {
      sampledAt: 1000,
      facts: { os: 'linux', runtimes: [{ kind: 'rex' }] },
    }
    await expect(
      api.machineHeartbeat?.('mach_1', 'cred_1', body as never)
    ).resolves.toEqual({ draining: false, repositories: [] })
    expect(postMock.mock.calls[1]![1]).toEqual({
      sampledAt: 1000,
      facts: { os: 'linux' },
    })
    expect(body.facts.runtimes).toHaveLength(1)
    expect(downgrades).toEqual([['facts.runtimes']])
  })

  it('does not retry a heartbeat refused for any other reason', async () => {
    const postMock = vi.fn().mockResolvedValue({
      data: null,
      error: { message: 'Machine token revoked' },
    })
    const api = createDaemonApi({ ...fakeHttp(), post: postMock })
    await expect(
      api.machineHeartbeat?.('mach_1', 'cred_1', { sampledAt: 1 })
    ).rejects.toThrow('Machine heartbeat: Machine token revoked')
    expect(postMock).toHaveBeenCalledTimes(1)
  })

  it('upserts accounts and account instances via daemon HTTP endpoints', async () => {
    const postMock = vi
      .fn()
      .mockResolvedValueOnce({
        data: {
          accountRef: 'ref_1',
          providerKey: 'anthropic',
          label: 'Claude 2',
          kind: 'subscription',
        },
        error: null,
      })
      .mockResolvedValueOnce({
        data: {
          id: 'inst_1',
          accountRef: 'ref_1',
          machineId: 'm_1',
          harnessKey: 'claude',
          configLocation: '~/.claude-account2',
        },
        error: null,
      })
    const api = createDaemonApi({ ...fakeHttp(), post: postMock })
    const account = await api.upsertAccount!({
      accountRef: 'ref_1',
      providerKey: 'anthropic',
      label: 'Claude 2',
      kind: 'subscription',
    })
    const instance = await api.upsertAccountInstance!({
      accountRef: 'ref_1',
      machineId: 'm_1',
      harnessKey: 'claude',
      configLocation: '~/.claude-account2',
    })
    expect(account).toMatchObject({
      accountRef: 'ref_1',
      providerKey: 'anthropic',
    })
    expect(instance).toMatchObject({ id: 'inst_1', machineId: 'm_1' })
    expect(postMock).toHaveBeenNthCalledWith(
      1,
      '/delivery/accounts',
      expect.objectContaining({ accountRef: 'ref_1' }),
      expect.anything()
    )
    expect(postMock).toHaveBeenNthCalledWith(
      2,
      '/delivery/account-instances',
      expect.objectContaining({ machineId: 'm_1' }),
      expect.anything()
    )
  })
})

describe('createDaemonApi deliver runtime-events', () => {
  let tempDirs: string[] = []

  afterEach(async () => {
    for (const dir of tempDirs) {
      await rm(dir, { recursive: true, force: true })
    }
    tempDirs = []
  })

  it('mints a 6h credential, stamps credentialId on every event, and preserves empty credentialId on the op', async () => {
    const now = 1_800_000_000
    const tokens = new ObserverTokens()
    const launch: RuntimeDeliveryClient = {
      mintObserverCredential: vi.fn().mockResolvedValue({
        data: {
          id: 'rtcred_1',
          token: 'pjrt_secret_1',
          expiresAt: now + 6 * 3600,
        },
        error: null,
      }),
      ingestRuntimeEvents: vi
        .fn()
        .mockResolvedValue({ data: { accepted: 2 }, error: null }),
    }
    const api = createDaemonApi(fakeHttp(), null, {
      launch,
      tokens,
      nowSeconds: () => now,
    })
    const events = [
      createRuntimeEvent({ sourceEventId: 'native_1:0:0' }),
      createRuntimeEvent({ sourceEventId: 'native_1:10:0' }),
    ]
    const op = createRuntimeEventsOp(events)

    const result = await api.deliver(op)

    expect(result).toEqual({ ok: true })
    expect(launch.mintObserverCredential).toHaveBeenCalledTimes(1)
    expect(launch.mintObserverCredential).toHaveBeenCalledWith('rtobs_1', {
      ttlSeconds: 6 * 3600,
    })
    expect(launch.ingestRuntimeEvents).toHaveBeenCalledTimes(1)
    expect(launch.ingestRuntimeEvents).toHaveBeenCalledWith('pjrt_secret_1', [
      { ...events[0], credentialId: 'rtcred_1' },
      { ...events[1], credentialId: 'rtcred_1' },
    ])
    expect(op.body.events.map((event) => event.credentialId)).toEqual(['', ''])
    expect(tokens.get('rtobs_1')).toEqual({
      id: 'rtcred_1',
      token: 'pjrt_secret_1',
      expiresAt: now + 6 * 3600,
    })
  })

  it('reuses a cached credential until within 5 minutes of expiry', async () => {
    let now = 1_800_000_000
    const tokens = new ObserverTokens()
    tokens.set('rtobs_1', {
      id: 'rtcred_cached',
      token: 'pjrt_cached',
      expiresAt: now + 301,
    })
    const launch: RuntimeDeliveryClient = {
      mintObserverCredential: vi.fn().mockResolvedValue({
        data: {
          id: 'rtcred_fresh',
          token: 'pjrt_fresh',
          expiresAt: now + 6 * 3600,
        },
        error: null,
      }),
      ingestRuntimeEvents: vi
        .fn()
        .mockResolvedValue({ data: { accepted: 1 }, error: null }),
    }
    const api = createDaemonApi(fakeHttp(), null, {
      launch,
      tokens,
      nowSeconds: () => now,
    })

    const first = await api.deliver(createRuntimeEventsOp())
    expect(first).toEqual({ ok: true })
    expect(launch.mintObserverCredential).not.toHaveBeenCalled()
    expect(launch.ingestRuntimeEvents).toHaveBeenLastCalledWith('pjrt_cached', [
      expect.objectContaining({ credentialId: 'rtcred_cached' }),
    ])

    now += 1
    const second = await api.deliver(createRuntimeEventsOp())
    expect(second).toEqual({ ok: true })
    expect(launch.mintObserverCredential).toHaveBeenCalledTimes(1)
    expect(launch.ingestRuntimeEvents).toHaveBeenLastCalledWith('pjrt_fresh', [
      expect.objectContaining({ credentialId: 'rtcred_fresh' }),
    ])
  })

  it('forgets the cached credential, mints once, and retries once on 401', async () => {
    const now = 1_800_000_000
    const tokens = new ObserverTokens()
    tokens.set('rtobs_1', {
      id: 'rtcred_old',
      token: 'pjrt_old',
      expiresAt: now + 3600,
    })
    const launch: RuntimeDeliveryClient = {
      mintObserverCredential: vi.fn().mockResolvedValue({
        data: {
          id: 'rtcred_new',
          token: 'pjrt_new',
          expiresAt: now + 6 * 3600,
        },
        error: null,
      }),
      ingestRuntimeEvents: vi
        .fn()
        .mockResolvedValueOnce({
          data: null,
          error: 'The runtime observer credential is invalid.',
          status: 401,
        })
        .mockResolvedValueOnce({ data: { accepted: 1 }, error: null }),
    }
    const api = createDaemonApi(fakeHttp(), null, {
      launch,
      tokens,
      nowSeconds: () => now,
    })

    const result = await api.deliver(createRuntimeEventsOp())

    expect(result).toEqual({ ok: true })
    expect(launch.mintObserverCredential).toHaveBeenCalledTimes(1)
    expect(launch.ingestRuntimeEvents).toHaveBeenCalledTimes(2)
    expect(launch.ingestRuntimeEvents).toHaveBeenNthCalledWith(1, 'pjrt_old', [
      expect.objectContaining({ credentialId: 'rtcred_old' }),
    ])
    expect(launch.ingestRuntimeEvents).toHaveBeenNthCalledWith(2, 'pjrt_new', [
      expect.objectContaining({ credentialId: 'rtcred_new' }),
    ])
    expect(tokens.get('rtobs_1')?.id).toBe('rtcred_new')
  })

  it('does not loop past one retry when 401 persists', async () => {
    const now = 1_800_000_000
    const tokens = new ObserverTokens()
    tokens.set('rtobs_1', {
      id: 'rtcred_old',
      token: 'pjrt_old',
      expiresAt: now + 3600,
    })
    const launch: RuntimeDeliveryClient = {
      mintObserverCredential: vi.fn().mockResolvedValue({
        data: {
          id: 'rtcred_new',
          token: 'pjrt_new',
          expiresAt: now + 6 * 3600,
        },
        error: null,
      }),
      ingestRuntimeEvents: vi.fn().mockResolvedValue({
        data: null,
        error: 'Unauthorized',
        status: 401,
      }),
    }
    const api = createDaemonApi(fakeHttp(), null, {
      launch,
      tokens,
      nowSeconds: () => now,
    })

    const result = await api.deliver(createRuntimeEventsOp())

    expect(result).toEqual({ ok: false, retry: false, message: 'Unauthorized' })
    expect(launch.mintObserverCredential).toHaveBeenCalledTimes(1)
    expect(launch.ingestRuntimeEvents).toHaveBeenCalledTimes(2)
    expect(tokens.get('rtobs_1')).toBeUndefined()
  })

  it('drops 400 with one warning line when delivered through the outbox and persists no token', async () => {
    const dir = await mkdtemp(join(tmpdir(), '876-api-outbox-'))
    tempDirs.push(dir)
    const outboxFile = join(dir, 'outbox.jsonl')
    const now = 1_800_000_000
    const fetchImpl = vi.fn(async (url: string) => {
      if (url.endsWith('/credentials')) {
        return {
          ok: true,
          status: 201,
          json: async () => ({
            data: {
              id: 'rtcred_1',
              token: 'pjrt_secret_never_persisted',
              expiresAt: now + 6 * 3600,
            },
            error: null,
          }),
        } as Response
      }
      return {
        ok: false,
        status: 400,
        json: async () => ({
          data: null,
          error: {
            code: 'projects/bad-request',
            message: 'Invalid\nevent payload',
          },
        }),
      } as Response
    })
    const launch = createLaunchProjectsClient(
      { baseUrl: 'https://projects.example', organizationId: 'org_123' },
      {
        fetch: fetchImpl as unknown as typeof fetch,
        credential: {
          headersFor: vi.fn(async () => ({
            data: { authorization: 'Service test-token' },
            error: null,
          })),
        } as unknown as ServiceCredential,
      }
    )
    const api = createDaemonApi(fakeHttp(), null, {
      launch,
      nowSeconds: () => now,
    })
    const warn = vi.fn()
    const outbox = new Outbox(outboxFile, (op) => api.deliver(op), {
      now: () => now * 1000,
      warn,
      onError: vi.fn(),
      onDelivered: vi.fn(),
    })
    const events = [createRuntimeEvent({ sourceEventId: 'native_1:0:0' })]
    await outbox.enqueue(runtimeEventsKey('rtobs_1', events), 'agex_1', {
      kind: 'runtime-events',
      body: { observerId: 'rtobs_1', events },
    })

    const persistedBeforeFlush = await readFile(outboxFile, 'utf8')
    expect(persistedBeforeFlush).not.toContain('pjrt_secret_never_persisted')
    const parsedLine = JSON.parse(persistedBeforeFlush.trim()) as Extract<
      QueuedOp,
      { kind: 'runtime-events' }
    >
    expect(parsedLine.body.events[0]?.credentialId).toBe('')

    await outbox.flush()

    expect(outbox.depth).toBe(0)
    expect(warn).toHaveBeenCalledTimes(1)
    expect(warn).toHaveBeenCalledWith(
      'dropping outbox entry re:rtobs_1:native_1:0:0: Invalid event payload | code: projects/bad-request'
    )
    expect(warn.mock.calls[0]?.[0]).not.toContain('\n')
  })

  it('returns retry: true on 5xx and network errors', async () => {
    const now = 1_800_000_000
    const tokens = new ObserverTokens()
    tokens.set('rtobs_1', {
      id: 'rtcred_1',
      token: 'pjrt_1',
      expiresAt: now + 3600,
    })
    const launch: RuntimeDeliveryClient = {
      mintObserverCredential: vi.fn(),
      ingestRuntimeEvents: vi
        .fn()
        .mockResolvedValueOnce({
          data: null,
          error: 'HTTP 503',
          status: 503,
        })
        .mockResolvedValueOnce({
          data: null,
          error: 'fetch failed',
        }),
    }
    const api = createDaemonApi(fakeHttp(), null, {
      launch,
      tokens,
      nowSeconds: () => now,
    })

    const serverErr = await api.deliver(createRuntimeEventsOp())
    const netErr = await api.deliver(createRuntimeEventsOp())

    expect(serverErr).toEqual({ ok: false, retry: true, message: 'HTTP 503' })
    expect(netErr).toEqual({
      ok: false,
      retry: true,
      message: 'fetch failed',
    })
  })

  it('classifies permanent vs transient credential mint failures', async () => {
    const launch: RuntimeDeliveryClient = {
      mintObserverCredential: vi
        .fn()
        .mockResolvedValueOnce({
          data: null,
          error:
            'The runtime observer could not be found. | code: projects/runtime-observer-not-found',
        })
        .mockResolvedValueOnce({
          data: null,
          error: 'No internet connection. | code: network/offline',
        }),
      ingestRuntimeEvents: vi.fn(),
    }
    const api = createDaemonApi(fakeHttp(), null, { launch })

    const missing = await api.deliver(createRuntimeEventsOp())
    const offline = await api.deliver(createRuntimeEventsOp())

    expect(missing).toEqual({
      ok: false,
      retry: false,
      observerGone: true,
      message:
        'The runtime observer could not be found. | code: projects/runtime-observer-not-found',
    })
    expect(offline).toEqual({
      ok: false,
      retry: true,
      message: 'No internet connection. | code: network/offline',
    })
    expect(launch.ingestRuntimeEvents).not.toHaveBeenCalled()
  })
})

describe('createDaemonVerificationApi', () => {
  it('resolves runId, creates verifications, patches verifications, and fails open on error', async () => {
    const sessionMock = vi
      .fn()
      .mockResolvedValueOnce({
        data: { id: 'agex_1', runId: 'run_42' },
        error: null,
      })
      .mockResolvedValueOnce({
        data: null,
        error: { code: 'network/offline', message: 'down' },
      })
    const postMock = vi
      .fn()
      .mockResolvedValueOnce({ data: { id: 'verif_9' }, error: null })
      .mockRejectedValueOnce(new Error('network boom'))
    const patchMock = vi
      .fn()
      .mockResolvedValueOnce({ data: { id: 'verif_9' }, error: null })
      .mockResolvedValueOnce({
        data: null,
        error: { code: 'projects/error', message: 'fail' },
      })

    const api = createDaemonVerificationApi({
      session: vi.fn(),
      sessionStatus: sessionMock,
      reports: vi.fn(),
      brief: vi.fn(),
      get: vi.fn(),
      post: postMock,
      patch: patchMock,
    })

    expect(await api.resolveRunId('agex_1')).toBe('run_42')
    expect(await api.resolveRunId('agex_missing')).toBeNull()

    const created = await api.createVerification('run_42', {
      name: 'cli-unit',
      kind: 'unit-test',
      status: 'running',
    })
    expect(created).toEqual({ id: 'verif_9' })
    expect(postMock).toHaveBeenCalledWith(
      '/delivery/runs/run_42/verifications',
      { name: 'cli-unit', kind: 'unit-test', status: 'running' },
      expect.anything()
    )
    expect(
      await api.createVerification('run_42', {
        name: 'cli-unit',
        kind: 'unit-test',
      })
    ).toBeNull()

    expect(
      await api.updateVerification('verif_9', { status: 'passed', exitCode: 0 })
    ).toBe(true)
    expect(patchMock).toHaveBeenCalledWith(
      '/delivery/verifications/verif_9',
      { status: 'passed', exitCode: 0 },
      expect.anything()
    )
    expect(await api.updateVerification('verif_9', { status: 'failed' })).toBe(
      false
    )
  })

  it('strips invalid empty machineId, threadRef, and non-positive pid on bind delivery', async () => {
    const postMock = vi
      .fn()
      .mockResolvedValue({ data: { bound: true }, error: null })
    const fakeHttp: DaemonHttpApi = {
      session: vi.fn(),
    sessionStatus: vi.fn(),
      reports: vi.fn(),
      brief: vi.fn(),
      get: vi.fn(),
      post: postMock,
      patch: vi.fn(),
    }
    const api = createDaemonApi(fakeHttp)
    const res = await api.deliver({
      key: 'bind:agex_clean',
      executionId: 'agex_clean',
      kind: 'bind',
      body: {
        provider: '876-daemon',
        authority: 'observed',
        pid: 0,
        machineId: '   ',
        threadRef: '',
      },
      createdAt: 1000,
      attempts: 0,
      nextAttemptAt: 1000,
    })
    expect(res).toEqual({ ok: true })
    expect(postMock).toHaveBeenCalledWith(
      '/delivery/executions/agex_clean/runtime-binding',
      { provider: '876-daemon', authority: 'observed' },
      expect.anything()
    )
  })

  it('sends the last status it read, so an unchanged session is not sent again', async () => {
    const first = sessionStatusFixture()
    const changed = sessionStatusFixture({ revision: 'rev_2' })
    const sessionStatus = vi
      .fn()
      .mockResolvedValueOnce({ data: first, error: null })
      .mockResolvedValueOnce({ data: changed, error: null })
      .mockResolvedValue({ data: null, error: { code: 'x', message: 'x' } })
    const http = { ...fakeHttp(), sessionStatus }
    const api = createDaemonApi(http)
    await api.session('agex_1')
    await api.session('agex_1')
    expect(await api.session('agex_1')).toBeNull()
    await api.sessionLookup!('agex_1')
    await api.session('agex_2')
    expect(sessionStatus.mock.calls.map(([id, known]) => [id, known])).toEqual([
      ['agex_1', undefined],
      ['agex_1', first],
      ['agex_1', changed],
      ['agex_1', changed],
      ['agex_2', undefined],
    ])
    expect(http.session).not.toHaveBeenCalled()
  })

  it('distinguishes found, not_found and unreadable in sessionLookup', async () => {
    const sessionMock = vi
      .fn()
      .mockResolvedValueOnce({
        data: { id: 'agex_1', state: 'active', endedAt: null },
        error: null,
      })
      .mockResolvedValueOnce({
        data: null,
        error: { code: 'agent-sessions/not-found', message: 'Not found' },
      })
      .mockResolvedValueOnce({
        data: null,
        error: { code: 'network/offline', message: 'Projects is unreachable.' },
      })
    const http = { ...fakeHttp(), sessionStatus: sessionMock }
    const api = createDaemonApi(http)

    expect(await api.sessionLookup!('agex_1')).toEqual({
      status: 'found',
      session: { id: 'agex_1', state: 'active', endedAt: null },
    })
    expect(await api.sessionLookup!('agex_missing')).toEqual({
      status: 'not_found',
      reason: 'Not found',
    })
    expect(await api.sessionLookup!('agex_down')).toEqual({
      status: 'unreadable',
      reason: 'network/offline: Projects is unreachable.',
    })
  })
})

describe('fleet release queue board read', () => {
  it('merges only the optional signed-reader response into the unchanged operator board', async () => {
    const operator = fakeHttp()
    const signed = fakeHttp()
    const board = { machines: [] }
    const projection = { releaseQueues: [], moreReleaseQueues: false }
    vi.mocked(operator.get).mockResolvedValue({ data: board, error: null })
    vi.mocked(signed.get).mockResolvedValueOnce({ data: projection, error: null })
      .mockResolvedValueOnce({ data: null, error: { code: 'projects/forbidden', message: 'Denied' } })

    const api = createDaemonApi(operator, null, { releaseQueueHttp: signed })
    expect(await api.executionBoard?.()).toEqual({ ...board, ...projection })
    expect(operator.get).toHaveBeenLastCalledWith('/delivery/execution-requests', expect.any(AbortSignal))
    expect(signed.get).toHaveBeenLastCalledWith('/delivery/release-queues', expect.any(AbortSignal))
    expect(await api.executionBoard?.()).toEqual(board)
    expect(await createDaemonApi(operator).executionBoard?.()).toEqual(board)
    expect(signed.get).toHaveBeenCalledTimes(2)
  })
})

describe('withoutUnrecognizedKeys', () => {
  it('drops the named keys from the named object, several at a time', async () => {
    const { withoutUnrecognizedKeys } = await import('./api.js')
    expect(
      withoutUnrecognizedKeys(
        { facts: { os: 'linux', a: 1, b: 2 } },
        'Invalid facts: Unrecognized keys: "a", "b"'
      )
    ).toEqual({ body: { facts: { os: 'linux' } }, dropped: ['facts.a', 'facts.b'] })
    expect(withoutUnrecognizedKeys({ facts: {} }, 'Invalid facts.x: Unrecognized key: "x"')).toBeNull()
    expect(withoutUnrecognizedKeys({}, 'Rate limited')).toBeNull()
  })
})

describe('machine heartbeat contract', () => {
  it("parses this daemon's facts, Rex runtime included, with the heartbeat schema the server enforces", async () => {
    const { machineHeartbeatSchema } = await import('@876/projects/contracts')
    const { machineFacts } = await import('./machine.js')
    const facts = {
      ...(await machineFacts(tmpdir())),
      runtimes: [{ kind: 'rex' as const, version: '1.0.1', apiRevision: 31, healthy: true }],
    }
    const parsed = machineHeartbeatSchema.safeParse({ sampledAt: 1, facts })
    expect(parsed.error?.issues ?? []).toEqual([])
  })
})
