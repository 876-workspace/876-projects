import { EventEmitter } from 'node:events'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type {
  AgentExecution,
  HarnessSession,
  ImplementationRun,
  Issue,
  Result,
} from '@876/projects'
import type { Config } from '../config'
import {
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

const execution: AgentExecution = {
  object: 'projects.agent-execution',
  id: 'agex_1',
  tenantId: 'tenant_1',
  runId: 'imprun_1',
  stepId: null,
  briefId: null,
  parentExecutionId: null,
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
  status: 'running',
  startedAt: 100,
  finishedAt: null,
  exitCode: null,
  terminationReason: null,
  reportMarkdown: null,
  reportSummary: null,
  reportOutcome: null,
  accepted: false,
  acceptedAt: null,
  acceptedByUserId: null,
  acceptedByExecutionId: null,
  createdAt: 100,
  updatedAt: 100,
}

const run: ImplementationRun = {
  object: 'projects.implementation-run',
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
  planPageId: null,
  planRevisionId: null,
  harnessSessionId: 'hses_1',
  executionPattern: 'orchestrated',
  baseRevision: null,
  outcome: null,
  completionSummary: null,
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
    executionResult?: Result<AgentExecution>
    runResult?: Result<ImplementationRun>
    issueResult?: Result<Issue>
    refresh?: () => Promise<Result<HarnessSession>>
  } = {}
) {
  const sessions = {
    retrieve: vi.fn(async () => overrides.sessionResult ?? success(session)),
    createOrResume: vi.fn(async () =>
      overrides.refresh ? overrides.refresh() : success(session)
    ),
  }
  const executions = {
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
  const client: ProcessPresenceClient = {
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
      expect(sessions.createOrResume).toHaveBeenCalledTimes(1)
    )
    expect(sessions.createOrResume).toHaveBeenCalledWith(
      config.organizationId,
      expect.objectContaining({
        sourceRef: session.sourceRef,
        externalSessionId: session.externalSessionId,
        projectId: session.projectId,
      }),
      expect.objectContaining({ signal: expect.any(AbortSignal) })
    )

    await vi.advanceTimersByTimeAsync(20_000)
    expect(sessions.createOrResume).toHaveBeenCalledTimes(2)
    stop()
    await vi.advanceTimersByTimeAsync(40_000)
    expect(sessions.createOrResume).toHaveBeenCalledTimes(2)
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
    expect(sessions.createOrResume).not.toHaveBeenCalled()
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
    expect(terminalClient.sessions.createOrResume).not.toHaveBeenCalled()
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
    expect(projectClient.sessions.createOrResume).not.toHaveBeenCalled()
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
      expect(sessions.createOrResume).toHaveBeenCalledTimes(1)
    )
    await vi.advanceTimersByTimeAsync(20_000)
    expect(sessions.createOrResume).toHaveBeenCalledTimes(1)
    finishRefresh(success(session))
    await flushPromises()
    await vi.advanceTimersByTimeAsync(20_000)
    expect(sessions.createOrResume).toHaveBeenCalledTimes(2)
    stop()
  })

  it('starts and preserves child status when tracking is unavailable', async () => {
    const { client } = createClient({ sessionResult: failure() })
    const child = new FakeChild()
    const spawnChild = vi.fn(() => child)
    const signals = new EventEmitter()
    const privateEnv = {
      ...env,
      API_876_SECRET_KEY: 'projects-secret',
      API_INTERNAL_KEY: 'internal-secret',
      PROJECTS_CAPTURE_TOKEN: 'capture-secret',
      PROJECTS_INTERNAL_KEY: 'projects-internal-secret',
    }
    const done = runChildCommand('cline', ['task'], {
      client,
      config,
      env: privateEnv,
      spawnChild,
      signals,
      warn: vi.fn(),
    })

    expect(spawnChild).toHaveBeenCalledWith('cline', ['task'], {
      stdio: 'inherit',
      shell: false,
      env,
    })
    child.emit('close', 23, null)
    await expect(done).resolves.toBe(23)
  })

  it('forwards signals and preserves a signaled child exit code', async () => {
    const child = new FakeChild()
    const signals = new EventEmitter()
    const done = runChildCommand('opencode', ['task'], {
      env,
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
