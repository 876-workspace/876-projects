import { EventEmitter } from 'node:events'
import { mkdtemp, readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { PresenceBaselineRecord } from './presence-baseline'
import type {
  Execution,
  HarnessSession,
  Run,
  Issue,
  Result,
} from '@876/projects'
import type { Config } from '../config'
import {
  registerProcessExecution,
  finishProcessExecution,
  type ProcessRegistrationClient,
} from './process-registration'
import {
  ADMISSION_DENIED_EXIT_CODE,
  isControlPlaneCommand,
  runChildCommand,
  startProcessPresence,
  type ProcessPresenceClient,
} from './process-presence'

const session: HarnessSession = {
  object: 'projects.harness-session',
  id: 'hses_1',
  tenantId: 'tenant_1',
  projectId: 'project_1',
  repositoryId: 'repo_1',
  userId: 'user_1',
  harnessKey: 'cline',
  harnessVersion: '1',
  clientName: '876-projects-presence',
  clientVersion: '1',
  externalSessionId: 'native_1',
  sourceRef: 'cline:native_1:execution_1',
  parentSessionId: null,
  status: 'active',
  startedAt: 100,
  endedAt: null,
  lastSeenAt: 100,
  metadata: null,
  createdAt: 100,
  updatedAt: 100,
}

const execution: Execution = {
  object: 'projects.execution',
  id: 'agex_1',
  tenantId: 'tenant_1',
  runId: 'imprun_1',
  stepId: null,
  briefId: null,
  parentExecutionId: null,
  delegationDepth: 0,
  harnessSessionId: 'hses_1',
  sourceRef: null,
  modelProviderKey: null,
  gatewayProviderKey: null,
  role: 'implementer',
  harnessKey: 'cline',
  harnessVersion: null,
  routeKey: null,
  rawProfile: null,
  modelKey: null,
  rawModelIdentifier: null,
  reasoningEffort: null,
  rawReasoningEffort: null,
  modelName: null,
  harnessName: null,
  modelIconKey: null,
  harnessIconKey: null,
  attributionResolution: 'unknown',
  status: 'running',
  startedAt: 100,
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
  createdAt: 100,
  updatedAt: 100,
}

const run: Run = {
  object: 'projects.run',
  id: 'imprun_1',
  tenantId: 'tenant_1',
  issueId: 'iss_1',
  projectId: 'project_1',
  number: 1,
  title: 'Plan Workspace',
  status: 'implementing',
  strategy: 'delegated',
  baseBranch: null,
  workingBranch: null,
  targets: [],
  startedAt: 100,
  completedAt: null,
  createdByUserId: null,
  sourceRef: null,
  planId: null,
  docsStatus: null,
  planRevisionId: null,
  harnessSessionId: 'hses_1',
  executionPattern: 'orchestrated',
  baseRevision: null,
  result: null,
  completionSummary: null,
  trackingPolicySnapshot: null,
  createdAt: 100,
  updatedAt: 100,
}

const issue: Issue = {
  object: 'projects.issue',
  id: 'iss_1',
  tenantId: 'tenant_1',
  projectId: 'project_1',
  projectKey: 'PROJ',
  number: 1,
  identifier: 'PROJ-1',
  title: 'Plan Workspace',
  description: null,
  status: 'in-progress',
  typeKey: 'task',
  type: null,
  state: null,
  milestone: null,
  taskListId: null,
  cycleId: null,
  customFields: [],
  priority: 'medium',
  assigneeUserId: null,
  creatorUserId: null,
  parentIssueId: null,
  estimate: null,
  dueDate: null,
  plannedStartDate: null,
  plannedFinishDate: null,
  plannedDurationMinutes: null,
  blocked: false,
  relationCount: 0,
  dependencyCount: 0,
  position: 0,
  labels: [],
  commentCount: 0,
  subIssueCount: 0,
  startedAt: 100,
  completedAt: null,
  canceledAt: null,
  createdAt: 100,
  updatedAt: 100,
}

const config: Config = {
  apiUrl: 'https://projects.example.test',
  secretKey: 'test-secret',
  organizationId: 'org_1',
}

const env = {
  PROJECTS_HARNESS_SESSION_ID: session.id,
  PROJECTS_EXECUTION_ID: execution.id,
  PROJECTS_RUN_ID: run.id,
  PROJECTS_PROJECT_ID: run.projectId,
  // Keep timing spool out of the real home directory during tests.
  PROJECTS_PRESENCE_BASELINE_PATH: join(
    tmpdir(),
    'presence-baseline-shared-test.jsonl'
  ),
}

function success<T>(data: T): Result<T> {
  return { data, error: null }
}

function failure<T>(): Result<T> {
  return {
    data: null,
    error: { code: 'unavailable', message: 'private detail' },
  }
}

function createClient(
  overrides: {
    sessionResult?: Result<HarnessSession>
    executionResult?: Result<Execution>
    runResult?: Result<Run>
    issueResult?: Result<Issue>
    refresh?: () => Promise<Result<HarnessSession>>
  } = {}
) {
  const sessions = {
    recordPresenceFailure: vi.fn(async () => success({ recorded: true })),
    createOrResume: vi.fn(async () => success(session)),
    retrieve: vi.fn(async () => overrides.sessionResult ?? success(session)),
    beginPresence: vi.fn(async () => success({ token: 'session-bound-token' })),
    renewPresence: vi.fn(async () => {
      if (overrides.refresh) {
        const result = await overrides.refresh()
        if (result.error) return result
      }
      return success({ observedAt: 100 })
    }),
  }
  const executions = {
    create: vi.fn(async () => success(execution)),
    update: vi.fn(async () => success(execution)),
    retrieve: vi.fn(
      async () => overrides.executionResult ?? success(execution)
    ),
  }
  const runs = {
    retrieve: vi.fn(async () => overrides.runResult ?? success(run)),
  }
  const issues = {
    retrieve: vi.fn(async () => overrides.issueResult ?? success(issue)),
  }
  const client: ProcessPresenceClient & ProcessRegistrationClient = {
    delivery: { sessions, executions, runs },
    issues,
  }
  return { client, sessions, executions, runs, issues }
}

async function flushPromises() {
  for (let i = 0; i < 8; i += 1) await Promise.resolve()
}

class FakeChild extends EventEmitter {
  kill = vi.fn(() => true)
}

afterEach(() => {
  vi.useRealTimers()
})

describe('process-owned Projects session presence', () => {
  it('auto-registers a real execution when the host supplies its Run and runtime identity', async () => {
    const { client, sessions, executions } = createClient()
    const registered = await registerProcessExecution(client, config, {
      PROJECTS_RUN_ID: run.id,
      PROJECTS_HARNESS_KEY: 'cline',
      PROJECTS_MODEL_IDENTIFIER: 'reported-model',
    })
    expect(sessions.createOrResume).toHaveBeenCalledWith(
      config.organizationId,
      expect.objectContaining({
        projectId: run.projectId,
        harnessKey: 'cline',
      }),
      expect.anything()
    )
    expect(executions.create).toHaveBeenCalledWith(
      config.organizationId,
      run.id,
      expect.objectContaining({
        harnessSessionId: session.id,
        rawModelIdentifier: 'reported-model',
      }),
      expect.anything()
    )
    expect(registered.PROJECTS_EXECUTION_ID).toBe(execution.id)
    await finishProcessExecution(client, config, registered, 7)
    expect(executions.update).toHaveBeenCalledWith(
      config.organizationId,
      execution.id,
      expect.objectContaining({ status: 'failed', exitCode: 7 }),
      expect.anything()
    )
  })
  it('refreshes the existing active session while the command runs and stops on exit', async () => {
    vi.useFakeTimers()
    const { client, sessions } = createClient()
    const controller = new AbortController()
    const stop = startProcessPresence(
      client,
      config,
      env,
      controller.signal,
      vi.fn()
    )

    await vi.waitFor(() =>
      expect(sessions.renewPresence).toHaveBeenCalledTimes(1)
    )
    expect(sessions.renewPresence).toHaveBeenCalledWith(
      config.organizationId,
      session.id,
      'session-bound-token',
      expect.objectContaining({ signal: expect.any(AbortSignal) })
    )

    await vi.advanceTimersByTimeAsync(25_000)
    expect(sessions.renewPresence).toHaveBeenCalledTimes(2)
    stop()
    await vi.advanceTimersByTimeAsync(40_000)
    expect(sessions.renewPresence).toHaveBeenCalledTimes(2)
  })

  it('notifies the native owner when an existing lease cannot be claimed', async () => {
    vi.useFakeTimers()
    const { client, sessions } = createClient()
    sessions.beginPresence.mockResolvedValueOnce(failure<{ token: string }>())
    const onLeaseLost = vi.fn()
    const stop = startProcessPresence(
      client,
      config,
      env,
      new AbortController().signal,
      vi.fn(),
      onLeaseLost
    )

    await vi.waitFor(() => expect(onLeaseLost).toHaveBeenCalledWith('claim'))
    expect(sessions.renewPresence).not.toHaveBeenCalled()
    stop()
  })

  it('notifies the native owner and stops renewal when a lease is rejected', async () => {
    vi.useFakeTimers()
    const { client, sessions } = createClient({
      refresh: async () => ({
        data: null,
        error: {
          code: 'projects/execution-session-invalid',
          message: 'Rejected',
        },
      }),
    })
    const onLeaseLost = vi.fn()
    const stop = startProcessPresence(
      client,
      config,
      env,
      new AbortController().signal,
      vi.fn(),
      onLeaseLost
    )

    await vi.waitFor(() => expect(onLeaseLost).toHaveBeenCalledWith('renewal'))
    expect(sessions.renewPresence).toHaveBeenCalledOnce()
    stop()
  })

  it('stops cleanly on terminal finalization without attempting lease recovery', async () => {
    vi.useFakeTimers()
    const { client, sessions } = createClient({
      refresh: async () => ({
        data: null,
        error: {
          code: 'projects/execution-terminal',
          message: 'Attempt finalized.',
        },
      }),
    })
    const onLeaseLost = vi.fn()
    const warning = vi.fn()
    const stop = startProcessPresence(
      client,
      config,
      env,
      new AbortController().signal,
      warning,
      onLeaseLost
    )
    await vi.waitFor(() =>
      expect(sessions.renewPresence).toHaveBeenCalledTimes(1)
    )
    await vi.advanceTimersByTimeAsync(90000)
    expect(sessions.renewPresence).toHaveBeenCalledTimes(1)
    expect(onLeaseLost).not.toHaveBeenCalled()
    expect(warning).not.toHaveBeenCalled()
    stop()
  })

  it.each([
    'network/offline',
    'projects/invalid-response',
    'projects/internal-error',
  ])(
    'keeps the owned capability and retries after a transient %s response',
    async (code) => {
      vi.useFakeTimers()
      const refresh = vi
        .fn()
        .mockResolvedValueOnce({
          data: null,
          error: { code, message: 'private detail' },
        })
        .mockResolvedValue(success(session))
      const { client, sessions } = createClient({ refresh })
      const onLeaseLost = vi.fn()
      const warn = vi.fn()
      const stop = startProcessPresence(
        client,
        config,
        env,
        new AbortController().signal,
        warn,
        onLeaseLost
      )
      await vi.waitFor(() =>
        expect(sessions.renewPresence).toHaveBeenCalledOnce()
      )
      await vi.advanceTimersByTimeAsync(5_000)
      expect(sessions.renewPresence).toHaveBeenCalledTimes(2)
      expect(sessions.beginPresence).toHaveBeenCalledOnce()
      for (const call of [1, 2])
        expect(sessions.renewPresence).toHaveBeenNthCalledWith(
          call,
          config.organizationId,
          session.id,
          'session-bound-token',
          expect.objectContaining({ signal: expect.any(AbortSignal) })
        )
      expect(onLeaseLost).not.toHaveBeenCalled()
      expect(warn.mock.calls.flat().join(' ')).not.toContain('private detail')
      await vi.advanceTimersByTimeAsync(25_000)
      expect(sessions.renewPresence).toHaveBeenCalledTimes(3)
      stop()
      await vi.advanceTimersByTimeAsync(30_000)
      expect(sessions.renewPresence).toHaveBeenCalledTimes(3)
    }
  )

  it('cancels a scheduled transient retry when the native owner stops', async () => {
    vi.useFakeTimers()
    const { client, sessions } = createClient({
      refresh: async () => failure(),
    })
    const lifetime = new AbortController()
    const stop = startProcessPresence(
      client,
      config,
      env,
      lifetime.signal,
      vi.fn()
    )
    await vi.waitFor(() =>
      expect(sessions.renewPresence).toHaveBeenCalledOnce()
    )
    lifetime.abort()
    stop()
    await vi.advanceTimersByTimeAsync(30_000)
    expect(sessions.renewPresence).toHaveBeenCalledOnce()
  })

  it('refuses mismatched session and execution ownership', async () => {
    vi.useFakeTimers()
    const wrongExecution = { ...execution, harnessSessionId: 'hses_other' }
    const { client, sessions } = createClient({
      executionResult: success(wrongExecution),
    })
    const warn = vi.fn()
    const stop = startProcessPresence(
      client,
      config,
      env,
      new AbortController().signal,
      warn
    )

    await flushPromises()
    expect(sessions.renewPresence).not.toHaveBeenCalled()
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('identity'))
    stop()
  })

  it('refuses terminal sessions and cross-Project runs', async () => {
    vi.useFakeTimers()
    const terminal = { ...session, status: 'completed' as const }
    const terminalClient = createClient({ sessionResult: success(terminal) })
    const stopTerminal = startProcessPresence(
      terminalClient.client,
      config,
      env,
      new AbortController().signal,
      vi.fn()
    )
    await flushPromises()
    expect(terminalClient.sessions.renewPresence).not.toHaveBeenCalled()
    stopTerminal()

    const crossProject = { ...run, projectId: 'project_other' }
    const projectClient = createClient({ runResult: success(crossProject) })
    const stopProject = startProcessPresence(
      projectClient.client,
      config,
      env,
      new AbortController().signal,
      vi.fn()
    )
    await flushPromises()
    expect(projectClient.sessions.renewPresence).not.toHaveBeenCalled()
    stopProject()
  })

  it('does not overlap refresh requests', async () => {
    vi.useFakeTimers()
    let finishRefresh!: (value: Result<HarnessSession>) => void
    const refresh = vi.fn(
      () =>
        new Promise<Result<HarnessSession>>(
          (resolve) => (finishRefresh = resolve)
        )
    )
    const { client, sessions } = createClient({ refresh })
    const stop = startProcessPresence(
      client,
      config,
      env,
      new AbortController().signal,
      vi.fn()
    )

    await vi.waitFor(() =>
      expect(sessions.renewPresence).toHaveBeenCalledTimes(1)
    )
    await vi.advanceTimersByTimeAsync(25_000)
    expect(sessions.renewPresence).toHaveBeenCalledTimes(1)
    finishRefresh(success(session))
    await flushPromises()
    await vi.advanceTimersByTimeAsync(25_000)
    expect(sessions.renewPresence).toHaveBeenCalledTimes(2)
    stop()
  })

  it('denies a managed command without spawning when its lineage cannot be verified', async () => {
    const { client, sessions } = createClient({ sessionResult: failure() })
    const spawnChild = vi.fn(() => new FakeChild())
    const signals = new EventEmitter()
    const warn = vi.fn()
    const exitCode = await runChildCommand('cline', ['task'], {
      client,
      config,
      env,
      spawnChild,
      signals,
      warn,
    })

    expect(exitCode).toBe(ADMISSION_DENIED_EXIT_CODE)
    expect(spawnChild).not.toHaveBeenCalled()
    expect(warn).toHaveBeenCalledWith(
      expect.stringContaining('managed command denied and not spawned')
    )
    expect(warn).toHaveBeenCalledWith(
      expect.stringContaining('PRESENCE REPAIR REQUIRED')
    )
    expect(sessions.recordPresenceFailure).toHaveBeenCalled()
  })

  it('denies a managed command without spawning when operator configuration is missing', async () => {
    const spawnChild = vi.fn(() => new FakeChild())
    const signals = new EventEmitter()
    const warn = vi.fn()
    const exitCode = await runChildCommand('cline', ['task'], {
      env,
      spawnChild,
      signals,
      warn,
    })

    expect(exitCode).toBe(ADMISSION_DENIED_EXIT_CODE)
    expect(spawnChild).not.toHaveBeenCalled()
    expect(warn).toHaveBeenCalledWith(
      expect.stringContaining('managed command denied and not spawned')
    )
    expect(warn).toHaveBeenCalledWith(
      expect.stringContaining('PRESENCE REPAIR REQUIRED')
    )
  })

  it('runs unmanaged commands as a plain process runner', async () => {
    const child = new FakeChild()
    const spawnChild = vi.fn(() => child)
    const signals = new EventEmitter()
    const done = runChildCommand('cline', ['task'], {
      env: {
        PATH: '/bin',
        API_876_SECRET_KEY: 'projects-secret',
        PROJECTS_INTERNAL_KEY: 'projects-internal-secret',
      },
      spawnChild,
      signals,
      warn: vi.fn(),
    })

    expect(spawnChild).toHaveBeenCalledWith('cline', ['task'], {
      stdio: 'inherit',
      shell: false,
      env: { PATH: '/bin' },
    })
    child.emit('close', 23, null)
    await expect(done).resolves.toBe(23)
  })

  it('never lends a process lease to a supplied pre-existing execution', async () => {
    const liveSession = {
      ...session,
      metadata: {
        leaseExecutionId: execution.id,
        leaseObservedAt: Math.floor(Date.now() / 1000),
      },
    }
    const { client, executions } = createClient({
      sessionResult: success(liveSession),
    })
    const child = new FakeChild()
    const signals = new EventEmitter()
    const spawnChild = vi.fn(() => child)
    const presenceStarter = vi.fn(() => vi.fn())
    const warn = vi.fn()
    const done = runChildCommand('sleep', ['28800'], {
      client,
      config,
      env: {
        PROJECTS_HARNESS_SESSION_ID: session.id,
        PROJECTS_EXECUTION_ID: execution.id,
        PROJECTS_RUN_ID: run.id,
        PROJECTS_PROJECT_ID: run.projectId,
      },
      spawnChild,
      signals,
      presenceStarter,
      warn,
    })

    await vi.waitFor(() => expect(spawnChild).toHaveBeenCalledOnce())
    child.emit('close', 7, null)
    await expect(done).resolves.toBe(7)
    expect(executions.create).not.toHaveBeenCalled()
    expect(executions.update).not.toHaveBeenCalled()
    expect(presenceStarter).not.toHaveBeenCalled()
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('observed lease'))
    expect(warn.mock.calls.flat().join(' ')).not.toContain(
      'PRESENCE REPAIR REQUIRED'
    )
  })

  it('denies a managed command without spawning when no lease covers the execution', async () => {
    const { client, executions, sessions } = createClient()
    const signals = new EventEmitter()
    const spawnChild = vi.fn(() => new FakeChild())
    const warn = vi.fn()
    const exitCode = await runChildCommand('sleep', ['28800'], {
      client,
      config,
      env: {
        PROJECTS_HARNESS_SESSION_ID: session.id,
        PROJECTS_EXECUTION_ID: execution.id,
        PROJECTS_RUN_ID: run.id,
        PROJECTS_PROJECT_ID: run.projectId,
      },
      spawnChild,
      signals,
      presenceStarter: () => vi.fn(),
      warn,
    })

    expect(exitCode).toBe(ADMISSION_DENIED_EXIT_CODE)
    expect(spawnChild).not.toHaveBeenCalled()
    expect(executions.create).not.toHaveBeenCalled()
    expect(executions.update).not.toHaveBeenCalled()
    expect(sessions.beginPresence).not.toHaveBeenCalled()
    expect(sessions.recordPresenceFailure).toHaveBeenCalled()
    expect(warn).toHaveBeenCalledWith(
      expect.stringContaining('native-session companion')
    )
    expect(warn).toHaveBeenCalledWith(
      expect.stringContaining('PRESENCE REPAIR REQUIRED')
    )
  })

  it('leaves an unmanaged execution untouched when spawn fails', async () => {
    const signals = new EventEmitter()
    const done = runChildCommand('vitest', ['run'], {
      env: {},
      spawnChild: () => {
        throw new Error('spawn unavailable')
      },
      signals,
      presenceStarter: () => vi.fn(),
      warn: vi.fn(),
    })

    await expect(done).resolves.toBe(127)
  })

  it('finishes the process execution the wrapper registered itself', async () => {
    const { client, executions } = createClient()
    const child = new FakeChild()
    const signals = new EventEmitter()
    const presenceStarter = vi.fn(() => vi.fn())
    const done = runChildCommand('vitest', ['run'], {
      client,
      config,
      env: {
        PROJECTS_RUN_ID: run.id,
        PROJECTS_HARNESS_KEY: 'cline',
      },
      spawnChild: () => child,
      signals,
      presenceStarter,
      warn: vi.fn(),
    })

    await flushPromises()
    child.emit('close', 7, null)
    await expect(done).resolves.toBe(7)
    expect(executions.create).toHaveBeenCalled()
    expect(presenceStarter).toHaveBeenCalledOnce()
    expect(presenceStarter).toHaveBeenCalledWith(
      client,
      config,
      expect.objectContaining({
        PROJECTS_HARNESS_SESSION_ID: session.id,
        PROJECTS_EXECUTION_ID: execution.id,
      }),
      expect.any(AbortSignal),
      expect.any(Function)
    )
    expect(executions.update).toHaveBeenCalledWith(
      config.organizationId,
      execution.id,
      expect.objectContaining({ status: 'failed', exitCode: 7 }),
      expect.anything()
    )
  })

  it('never claims a lease for invalid supplied lineage', async () => {
    vi.useFakeTimers()
    const wrongExecution = { ...execution, harnessSessionId: 'hses_other' }
    const { client, sessions } = createClient({
      executionResult: success(wrongExecution),
    })
    const stop = startProcessPresence(
      client,
      config,
      env,
      new AbortController().signal,
      vi.fn()
    )

    await flushPromises()
    expect(sessions.beginPresence).not.toHaveBeenCalled()
    expect(sessions.renewPresence).not.toHaveBeenCalled()
    stop()
  })

  async function spoolRecords(spool: string) {
    const content = await readFile(spool, 'utf8').catch(() => '')
    if (!content.trim())
      return { content, records: [] as PresenceBaselineRecord[] }
    return {
      content,
      records: content
        .trim()
        .split('\n')
        .map((line) => JSON.parse(line)),
    }
  }

  it('spools claim and renew timing without ever writing the lease token', async () => {
    vi.useFakeTimers()
    const dir = await mkdtemp(join(tmpdir(), 'presence-baseline-'))
    const spool = join(dir, 'spool.jsonl')
    const { client } = createClient()
    const stop = startProcessPresence(
      client,
      config,
      { ...env, PROJECTS_PRESENCE_BASELINE_PATH: spool },
      new AbortController().signal,
      vi.fn()
    )

    await vi.waitFor(() =>
      expect(client.delivery.sessions.renewPresence).toHaveBeenCalledTimes(1)
    )
    await vi.advanceTimersByTimeAsync(25_000)
    stop()
    await vi.waitFor(
      async () => {
        const { records } = await spoolRecords(spool)
        expect(records.map((record) => record.event)).toEqual([
          'presence.claim',
          'presence.renew',
          'presence.renew',
        ])
      },
      { timeout: 10000 }
    )

    const { content, records } = await spoolRecords(spool)
    expect(content).not.toContain('session-bound-token')
    for (const record of records) {
      expect(record).toMatchObject({
        version: 1,
        harnessSessionId: session.id,
        executionId: execution.id,
        harnessKey: 'cline',
        success: true,
      })
      expect(typeof record.at).toBe('number')
      expect(typeof record.durationMs).toBe('number')
    }
  }, 15000)

  it('spools failed renewals with a reason code', async () => {
    vi.useFakeTimers()
    const dir = await mkdtemp(join(tmpdir(), 'presence-baseline-'))
    const spool = join(dir, 'spool.jsonl')
    const { client } = createClient({
      refresh: async () => ({
        data: null,
        error: {
          code: 'projects/execution-session-invalid',
          message: 'Rejected',
        },
      }),
    })
    const stop = startProcessPresence(
      client,
      config,
      { ...env, PROJECTS_PRESENCE_BASELINE_PATH: spool },
      new AbortController().signal,
      vi.fn()
    )

    await vi.waitFor(() =>
      expect(client.delivery.sessions.renewPresence).toHaveBeenCalledTimes(1)
    )
    stop()
    await vi.waitFor(
      async () => {
        const { records } = await spoolRecords(spool)
        expect(records.at(-1)).toMatchObject({
          event: 'presence.renew',
          success: false,
          detail: 'lease-rejected',
        })
      },
      { timeout: 10000 }
    )
  }, 15000)

  it('denies a managed command without spawning when registration fails', async () => {
    const { client, executions } = createClient({ runResult: failure() })
    const signals = new EventEmitter()
    const spawnChild = vi.fn(() => new FakeChild())
    const warn = vi.fn()
    const exitCode = await runChildCommand('cline', ['task'], {
      client,
      config,
      env: {
        PROJECTS_RUN_ID: run.id,
        PROJECTS_HARNESS_KEY: 'cline',
      },
      spawnChild,
      signals,
      presenceStarter: () => vi.fn(),
      warn,
    })

    expect(exitCode).toBe(ADMISSION_DENIED_EXIT_CODE)
    expect(spawnChild).not.toHaveBeenCalled()
    expect(executions.create).not.toHaveBeenCalled()
    expect(warn).toHaveBeenCalledWith(
      expect.stringContaining('could not be registered')
    )
    expect(warn).toHaveBeenCalledWith(
      expect.stringContaining('PRESENCE REPAIR REQUIRED')
    )
  })

  it('runs exact control-plane argv without admission so repair stays possible', async () => {
    const { client } = createClient({ sessionResult: failure() })
    const signals = new EventEmitter()
    const child = new FakeChild()
    const spawnChild = vi.fn(() => child)
    const warn = vi.fn()
    const done = runChildCommand('876', ['mcp', 'doctor'], {
      client,
      config,
      env,
      spawnChild,
      signals,
      warn,
    })

    await vi.waitFor(() => expect(spawnChild).toHaveBeenCalledOnce())
    child.emit('close', 0, null)
    await expect(done).resolves.toBe(0)
    expect(warn).toHaveBeenCalledWith(
      expect.stringContaining('control-plane command runs without admission')
    )
    expect(warn.mock.calls.flat().join(' ')).not.toContain(
      'managed command denied'
    )
  })

  it.each<[string, string[]]>([
    ['876-projects-doctor', []],
    ['876', ['mcp', 'discover']],
    ['876', ['mcp', 'doctor']],
    ['876', ['mcp', 'sync']],
    ['876', ['mcp', 'ensure', 'codex']],
    ['/usr/local/bin/876', ['mcp', 'doctor']],
  ])('treats %s %s as control-plane argv', (command, args) => {
    expect(isControlPlaneCommand(command, args)).toBe(true)
  })

  it.each<[string, string[]]>([
    ['876', ['mcp', 'doctor', '--force']],
    ['876', ['mcp', 'ensure']],
    ['876', ['mcp', 'ensure', 'unknown-harness']],
    ['876', ['mcp']],
    ['876', ['exec', 'do work']],
    ['876-projects-doctor', ['--json']],
    ['pnpm', ['--filter', '@876/projects-mcp', 'doctor']],
    ['cline', ['task']],
  ])('does not treat %s %s as control-plane argv', (command, args) => {
    expect(isControlPlaneCommand(command, args)).toBe(false)
  })

  it('forwards signals and preserves a signaled child exit code', async () => {
    const child = new FakeChild()
    const signals = new EventEmitter()
    const done = runChildCommand('opencode', ['task'], {
      env: {},
      spawnChild: () => child,
      signals,
      presenceStarter: () => vi.fn(),
    })

    signals.emit('SIGTERM')
    expect(child.kill).toHaveBeenCalledWith('SIGTERM')
    child.emit('close', null, 'SIGTERM')
    await expect(done).resolves.toBe(143)
  })
})
