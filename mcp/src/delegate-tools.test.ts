import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { DaemonClient } from '@876/projects/agent-daemon'
import type { LaunchRecipe, DelegationStatus } from '@876/projects'

import { config, createClient } from './handlers.test-fixtures.js'
import {
  DAEMON_PREFLIGHT_TO_PROJECTS_CODE,
  defaultGetDaemonClient,
  formatDelegationStatusLines,
  isDaemonAutoStartBlocked,
  mapDaemonPreflightCode,
  resolveCallerExecutionId,
} from './delegate-tools.js'
import { buildProjectsMcpServerWithRegistry } from './server.js'
import {
  assertNoLeakedDaemon,
  snapshotDaemonPids,
  type DaemonSnapshot,
} from './test-support/no-leaked-daemon.js'
import { callOperation } from './test-support/operations.js'

import {
  buildLaunchRecipe,
  LaunchRecipeError,
  launchRexRecipe,
  RexLaunchError,
} from '@876/agent-runtime'

vi.mock('@876/agent-runtime', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  buildLaunchRecipe: vi.fn(),
  launchRexRecipe: vi.fn(),
}))

const recipeFixture = (
  executionId: string
): LaunchRecipe & { expiresAt: number } => ({
  expiresAt: 1_800_000_000,
  executionId,
  label: executionId,
  machine: 'fixture',
  runtime: 'rex',
  cwd: '/checkout',
  command: ['claude', '--dangerously-skip-permissions'],
  envFile: '/private/env.json',
  after: [],
  route: {
    harness: 'claude',
    model: 'claude-sonnet-5-5',
    effort: 'high',
    account: 'claude2',
  },
  warnings: [],
  checks: [],
  advice: {
    usage: [],
    machine: {
      availableMemoryMb: 4000,
      readAt: '2026-12-19T00:00:00Z',
      runningWorkers: 0,
    },
    suggestion: null,
  },
})

describe('MCP delegate tools', () => {
  let mockDaemon: DaemonClient
  let daemonCallMock: ReturnType<typeof vi.fn>
  let daemonSnapshot: DaemonSnapshot | undefined

  beforeEach(() => {
    daemonSnapshot = snapshotDaemonPids()
    vi.clearAllMocks()
    vi.mocked(buildLaunchRecipe).mockReset()
    vi.mocked(buildLaunchRecipe).mockImplementation(async ({ executionId }) =>
      recipeFixture(executionId)
    )
    vi.mocked(launchRexRecipe).mockReset()
    vi.mocked(launchRexRecipe).mockResolvedValue({
      blockRef: 'block:01a2908d-0000-0000-0000-000000000001',
      pid: 123,
      machineId: 'fixture-machine',
      bindingRecorded: true,
    })
    daemonCallMock = vi.fn()
    mockDaemon = {
      call: daemonCallMock as never,
    }
  })

  afterEach(() => {
    delete process.env.PROJECTS_CALLER_EXECUTION_ID
    delete process.env.PROJECTS_EXECUTION_ID
    if (daemonSnapshot) assertNoLeakedDaemon(daemonSnapshot)
    daemonSnapshot = undefined
  })

  it('delegate returns the recipe and starts a Rex worker', async () => {
    const { client: operator } = createClient()

    process.env.PROJECTS_CALLER_EXECUTION_ID = 'agex_parent_123'

    vi.spyOn(operator.delivery.delegations, 'create').mockResolvedValue({
      data: {
        taskId: 'agex_child_456',
        executionId: 'agex_child_456',
        briefId: 'brief_789',
        runId: 'run_123',
        status: 'queued',
        workState: 'none',
        hasPendingQuestion: false,
      },
      error: null,
    } as never)

    vi.spyOn(operator.delivery.briefs, 'retrieve').mockResolvedValue({
      data: {
        id: 'brief_789',
        key: 'PRJ-B1',
        title: 'Implement 05e',
      },
      error: null,
    } as never)

    daemonCallMock.mockImplementation(async (method: string) => {
      if (method === 'ping') return { version: '0.1.0', pid: 1234 }
      if (method === 'delegation.start') {
        return {
          ok: true,
          executionId: 'agex_child_456',
          route: 'claude-sonnet',
          state: 'running',
          warnings: [],
        }
      }
      throw new Error(`Unexpected daemon method: ${method}`)
    })

    vi.spyOn(operator.delivery.executions, 'retrieve').mockResolvedValue({
      data: { status: 'running' },
      error: null,
    } as never)
    const { registry } = buildProjectsMcpServerWithRegistry(
      {
        ...config,
        principal: {
          role: 'orchestrator',
          grant: {
            executionId: 'agex_parent_123',
            runId: 'run_123',
            issueIds: [],
          },
          capabilities: null,
          expiresAt: 9999999999,
        },
      },
      operator,
      undefined,
      { getDaemonClient: async () => mockDaemon }
    )

    try {
      const result = await callOperation(registry, 'delegate.start', {
        task: 'Build the delegate tools for MCP.',
        type: 'implementer',
      })

      expect(result.isError).toBeFalsy()
      const content = result.content[0] as { type: 'text'; text: string }
      expect(content.text).toContain(
        'Started claude/claude-sonnet-5-5 in Rex block block:01a2908d-0000-0000-0000-000000000001'
      )

      expect(launchRexRecipe).toHaveBeenCalledWith(
        expect.objectContaining({
          executionId: 'agex_child_456',
          label: 'agex_child_456',
          cwd: '/checkout',
          command: ['claude', '--dangerously-skip-permissions'],
          envFile: '/private/env.json',
        })
      )
      expect(result.structuredContent).toMatchObject({
        ...recipeFixture('agex_child_456'),
        state: 'running',
        bindingPending: false,
        runtimeBinding: {
          provider: 'rex',
          authority: 'projects',
          runtimeStatus: 'running',
          threadRef: 'block:01a2908d-0000-0000-0000-000000000001',
          pid: 123,
          machineId: 'fixture-machine',
        },
        fleetContext: {
          accounts: expect.any(Array),
          machines: expect.any(Array),
        },
      })
      expect(daemonCallMock).not.toHaveBeenCalled()
    } finally {
    }
  })

  it('reports how to start Rex when Rex is unavailable', async () => {
    const { client: operator } = createClient()
    vi.spyOn(operator.delivery.delegation, 'runtimeUpdate').mockResolvedValue({
      data: {},
      error: null,
    } as never)
    process.env.PROJECTS_CALLER_EXECUTION_ID = 'agex_parent_123'
    vi.spyOn(operator.delivery.executions, 'retrieve').mockResolvedValue({
      data: { status: 'running' },
      error: null,
    } as never)
    vi.spyOn(operator.delivery.delegations, 'create').mockResolvedValue({
      data: {
        taskId: 'agex_child_rex',
        executionId: 'agex_child_rex',
        briefId: 'brief_789',
        runId: 'run_123',
        status: 'queued',
        workState: 'none',
        hasPendingQuestion: false,
      },
      error: null,
    } as never)
    vi.spyOn(operator.delivery.briefs, 'retrieve').mockResolvedValue({
      data: { id: 'brief_789', key: 'PRJ-B1', title: 'Implement 05e' },
      error: null,
    } as never)
    vi.mocked(launchRexRecipe).mockRejectedValueOnce(
      new RexLaunchError(
        'rex-unavailable',
        'Rex is unavailable: Rex server is not running.'
      )
    )
    const { registry } = buildProjectsMcpServerWithRegistry(
      {
        ...config,
        principal: {
          role: 'orchestrator',
          grant: {
            executionId: 'agex_parent_123',
            runId: 'run_123',
            issueIds: [],
          },
          capabilities: null,
          expiresAt: 9999999999,
        },
      },
      operator,
      undefined,
      { getDaemonClient: async () => null }
    )

    const result = await callOperation(registry, 'delegate.start', {
      task: 'Start with Rex.',
      runtime: 'rex',
    })

    expect(result.isError).toBe(true)
    const text = (result.content[0] as { text: string }).text
    expect(text).toContain('rex server run')
    expect(text).toContain('eight76 doctor')
    expect(text).not.toContain('runtime none')
  })

  it('sends a model with an effort and reports the recipe route (PROJ-230)', async () => {
    const { client: operator } = createClient()
    process.env.PROJECTS_CALLER_EXECUTION_ID = 'agex_parent_123'
    const create = vi
      .spyOn(operator.delivery.delegations, 'create')
      .mockResolvedValue({
        data: {
          taskId: 'agex_child_eff',
          executionId: 'agex_child_eff',
          briefId: 'brief_eff',
          runId: 'run_123',
          status: 'queued',
          workState: 'none',
          hasPendingQuestion: false,
        },
        error: null,
      } as never)
    vi.spyOn(operator.delivery.briefs, 'retrieve').mockResolvedValue({
      data: { id: 'brief_eff', key: 'PRJ-EFF', title: 'Effort' },
      error: null,
    } as never)
    daemonCallMock.mockImplementation(async (method: string) => {
      if (method === 'delegation.start')
        return {
          ok: true,
          executionId: 'agex_child_eff',
          route: 'claude2-sonnet',
          harness: 'claude',
          model: 'claude-sonnet-5-5',
          effort: 'high',
          state: 'running',
          warnings: [],
        }
      throw new Error(`Unexpected daemon method: ${method}`)
    })
    vi.spyOn(operator.delivery.executions, 'retrieve').mockResolvedValue({
      data: { status: 'running' },
      error: null,
    } as never)
    const { registry } = buildProjectsMcpServerWithRegistry(
      {
        ...config,
        principal: {
          role: 'orchestrator',
          grant: {
            executionId: 'agex_parent_123',
            runId: 'run_123',
            issueIds: [],
          },
          capabilities: null,
          expiresAt: 9999999999,
        },
      },
      operator,
      undefined,
      { getDaemonClient: async () => mockDaemon }
    )

    const result = await callOperation(registry, 'delegate.start', {
      task: 'Work at high effort.',
      target: { model: 'claude-sonnet-5-5', effort: 'high' },
    })

    expect(result.isError).toBeFalsy()
    expect(create.mock.calls[0]![1]).toMatchObject({
      target: { model: 'claude-sonnet-5-5', effort: 'high' },
    })
    expect((result.structuredContent as LaunchRecipe).route).toMatchObject({
      harness: 'claude',
      model: 'claude-sonnet-5-5',
      effort: 'high',
    })
    expect(daemonCallMock).not.toHaveBeenCalled()
  })

  it('reports an effort the harness cannot take as a model error, not a silent drop (PROJ-230)', () => {
    expect(mapDaemonPreflightCode('effort-unsupported')).toBe(
      'projects/invalid-model'
    )
  })

  it('forwards allowOpenDecisions: true to delegations.create when set on delegate.start', async () => {
    const { client: operator } = createClient()
    process.env.PROJECTS_CALLER_EXECUTION_ID = 'agex_parent_123'

    const createSpy = vi
      .spyOn(operator.delivery.delegations, 'create')
      .mockResolvedValue({
        data: {
          taskId: 'agex_child_override',
          executionId: 'agex_child_override',
          briefId: 'impbrf_blocked',
          runId: 'run_123',
          status: 'queued',
          workState: 'none',
          hasPendingQuestion: false,
        },
        error: null,
      } as never)
    vi.spyOn(operator.delivery.briefs, 'retrieve').mockResolvedValue({
      data: { id: 'impbrf_blocked', key: 'PRJ-B9', title: 'Blocked brief' },
      error: null,
    } as never)
    vi.spyOn(operator.delivery.executions, 'retrieve').mockResolvedValue({
      data: { status: 'running' },
      error: null,
    } as never)
    daemonCallMock.mockImplementation(async (method: string) => {
      if (method === 'delegation.start') {
        return {
          ok: true,
          executionId: 'agex_child_override',
          route: 'claude-sonnet',
          state: 'running',
          warnings: [],
        }
      }
      throw new Error(`Unexpected method: ${method}`)
    })
    const { registry } = buildProjectsMcpServerWithRegistry(
      {
        ...config,
        principal: {
          role: 'orchestrator',
          grant: {
            executionId: 'agex_parent_123',
            runId: 'run_123',
            issueIds: [],
          },
          capabilities: null,
          expiresAt: 9999999999,
        },
      },
      operator,
      undefined,
      { getDaemonClient: async () => mockDaemon }
    )

    const result = await callOperation(registry, 'delegate.start', {
      brief: 'impbrf_blocked',
      type: 'implementer',
      allowOpenDecisions: true,
    })

    expect(result.isError).toBeFalsy()
    expect(createSpy).toHaveBeenCalledWith(
      config.organizationId,
      expect.objectContaining({
        parentExecutionId: 'agex_parent_123',
        briefId: 'impbrf_blocked',
        allowOpenDecisions: true,
      })
    )
  })

  it('launches an orchestrator at the top level', async () => {
    const { client: operator } = createClient()
    process.env.PROJECTS_CALLER_EXECUTION_ID = 'agex_parent_123'
    const createSpy = vi
      .spyOn(operator.delivery.delegations, 'create')
      .mockResolvedValue({
        data: null,
        error: { code: 'projects/forbidden', message: 'no' },
      } as never)
    vi.spyOn(operator.delivery.executions, 'retrieve').mockResolvedValue({
      data: { status: 'running' },
      error: null,
    } as never)
    const { registry } = buildProjectsMcpServerWithRegistry(
      {
        ...config,
        principal: {
          role: 'orchestrator',
          grant: {
            executionId: 'agex_parent_123',
            runId: 'run_123',
            issueIds: [],
          },
          capabilities: null,
          expiresAt: 9999999999,
        },
      },
      operator,
      undefined,
      { getDaemonClient: async () => mockDaemon }
    )

    await callOperation(registry, 'delegate.start', {
      brief: 'impbrf_own',
      type: 'orchestrator',
    })

    expect(createSpy.mock.calls[0]![1]).toMatchObject({
      parentExecutionId: 'agex_parent_123',
      briefId: 'impbrf_own',
      role: 'orchestrator',
      independent: true,
    })
  })

  it.each([
    ['orchestrator', 'impbrf_own', true],
    ['implementer', undefined, false],
    ['reviewer', undefined, false],
    ['verifier', undefined, false],
    ['researcher', undefined, false],
    ['planner', undefined, false],
    ['documenter', undefined, false],
    ['writer', undefined, false],
  ] as const)(
    'starts a %s by its definition',
    async (type, brief, independent) => {
      const { client: operator } = createClient()
      process.env.PROJECTS_CALLER_EXECUTION_ID = 'agex_parent_123'
      const createSpy = vi
        .spyOn(operator.delivery.delegations, 'create')
        .mockResolvedValue({
          data: null,
          error: { code: 'projects/forbidden', message: 'no' },
        } as never)
      vi.spyOn(operator.preferences, 'list').mockResolvedValue({
        data: [],
        error: null,
      } as never)
      vi.spyOn(operator.delivery.executions, 'retrieve').mockResolvedValue({
        data: { status: 'running' },
        error: null,
      } as never)
      const { registry } = buildProjectsMcpServerWithRegistry(
        config,
        operator,
        undefined,
        { getDaemonClient: async () => mockDaemon }
      )

      await callOperation(registry, 'delegate.start', {
        ...(brief ? { brief } : { task: 'Do the work.' }),
        type,
      })

      expect(createSpy.mock.calls[0]![1]).toMatchObject({
        parentExecutionId: 'agex_parent_123',
        role: type,
      })
      if (independent)
        expect(createSpy.mock.calls[0]![1]).toMatchObject({ independent: true })
      else expect(createSpy.mock.calls[0]![1]).not.toHaveProperty('independent')
    }
  )

  it('refuses an unknown type with the list of types', async () => {
    const { client: operator } = createClient()
    process.env.PROJECTS_CALLER_EXECUTION_ID = 'agex_parent_123'
    const createSpy = vi.spyOn(operator.delivery.delegations, 'create')
    vi.spyOn(operator.preferences, 'list').mockResolvedValue({
      data: [],
      error: null,
    } as never)
    vi.spyOn(operator.delivery.executions, 'retrieve').mockResolvedValue({
      data: { status: 'running' },
      error: null,
    } as never)
    const { registry } = buildProjectsMcpServerWithRegistry(
      config,
      operator,
      undefined,
      { getDaemonClient: async () => mockDaemon }
    )

    const result = await callOperation(registry, 'delegate.start', {
      task: 'Do the work.',
      type: 'tester',
    })

    expect(result.isError).toBe(true)
    expect(JSON.stringify(result.content)).toContain('Unknown agent type')
    expect(createSpy).not.toHaveBeenCalled()
  })

  it('returns the same recipe when the daemon is unreachable', async () => {
    const { client: operator } = createClient()

    process.env.PROJECTS_CALLER_EXECUTION_ID = 'agex_parent_123'

    vi.spyOn(operator.delivery.delegations, 'create').mockResolvedValue({
      data: {
        taskId: 'agex_child_unreachable',
        executionId: 'agex_child_unreachable',
        briefId: 'brief_unreachable',
        runId: 'run_123',
        status: 'queued',
        workState: 'none',
        hasPendingQuestion: false,
      },
      error: null,
    } as never)

    vi.spyOn(operator.delivery.briefs, 'retrieve').mockResolvedValue({
      data: {
        id: 'brief_unreachable',
        key: 'PRJ-B2',
        title: 'Fallback task',
      },
      error: null,
    } as never)

    // Daemon is down (ping rejects)
    daemonCallMock.mockRejectedValue(new Error('connect ECONNREFUSED'))

    vi.spyOn(operator.delivery.executions, 'retrieve').mockResolvedValue({
      data: { status: 'running' },
      error: null,
    } as never)
    const { registry } = buildProjectsMcpServerWithRegistry(
      {
        ...config,
        principal: {
          role: 'orchestrator',
          grant: {
            executionId: 'agex_parent_123',
            runId: 'run_123',
            issueIds: [],
          },
          capabilities: null,
          expiresAt: 9999999999,
        },
      },
      operator,
      undefined,
      { getDaemonClient: async () => null }
    )

    try {
      const result = await callOperation(registry, 'delegate.start', {
        task: 'Fallback test task',
        target: { harness: 'codex', model: 'gpt-5' },
      })

      expect(result.isError).toBeFalsy()
      expect(result.structuredContent).toMatchObject({
        ...recipeFixture('agex_child_unreachable'),
        state: 'running',
        runtimeBinding: { provider: 'rex' },
      })
      expect(daemonCallMock).not.toHaveBeenCalled()
    } finally {
    }
  })

  it('maps recipe preflight error codes to projects/ codes with verbatim guidance text', async () => {
    const { client: operator } = createClient()
    vi.spyOn(operator.delivery.delegation, 'runtimeUpdate').mockResolvedValue({
      data: {},
      error: null,
    } as never)

    process.env.PROJECTS_CALLER_EXECUTION_ID = 'agex_parent_123'

    vi.spyOn(operator.delivery.delegations, 'create').mockResolvedValue({
      data: {
        taskId: 'agex_child_preflight',
        executionId: 'agex_child_preflight',
        briefId: 'brief_preflight',
        runId: 'run_123',
        status: 'queued',
        workState: 'none',
        hasPendingQuestion: false,
      },
      error: null,
    } as never)

    vi.spyOn(operator.delivery.briefs, 'retrieve').mockResolvedValue({
      data: {
        id: 'brief_preflight',
        key: 'PRJ-B3',
        title: 'Preflight failure',
      },
      error: null,
    } as never)

    vi.mocked(buildLaunchRecipe).mockRejectedValueOnce(
      new LaunchRecipeError(
        'workspace-not-installed',
        '/path/to/repo has a package.json but no node_modules.'
      )
    )

    vi.spyOn(operator.delivery.executions, 'retrieve').mockResolvedValue({
      data: { status: 'running' },
      error: null,
    } as never)
    const { registry } = buildProjectsMcpServerWithRegistry(
      {
        ...config,
        principal: {
          role: 'orchestrator',
          grant: {
            executionId: 'agex_parent_123',
            runId: 'run_123',
            issueIds: [],
          },
          capabilities: null,
          expiresAt: 9999999999,
        },
      },
      operator,
      undefined,
      { getDaemonClient: async () => mockDaemon }
    )

    try {
      const result = await callOperation(registry, 'delegate.start', {
        task: 'Test preflight failure mapping',
      })

      expect(result.isError).toBe(true)
      const errorJson = JSON.stringify(result)
      expect(errorJson).toContain('projects/workspace-not-installed')
      expect(errorJson).toContain('has a package.json but no node_modules')
    } finally {
    }
  })

  it('delegation.get formats status lines according to runtime-text §4', async () => {
    const { client: operator } = createClient()

    process.env.PROJECTS_CALLER_EXECUTION_ID = 'agex_parent_123'

    vi.spyOn(operator.delivery.delegations, 'list').mockResolvedValue({
      data: {
        object: 'list',
        data: [
          {
            taskId: 'agex_child_1',
            executionId: 'agex_child_1',
            briefId: 'brief_1',
            runId: 'run_1',
            status: 'running',
            workState: 'working',
            harness: 'claude',
            model: 'sonnet',
            summary: 'Working on phase 05',
            hasPendingQuestion: false,
          },
          {
            taskId: 'agex_child_2',
            executionId: 'agex_child_2',
            briefId: 'brief_2',
            runId: 'run_1',
            status: 'completed',
            workState: 'done',
            harness: 'codex',
            goal: 'created',
            summary: 'Finished report',
            reportId: 'rpt_99',
            reportStatus: 'final',
            isSyntheticReport: false,
            hasPendingQuestion: false,
          },
          {
            taskId: 'agex_child_3',
            executionId: 'agex_child_3',
            briefId: 'brief_3',
            runId: 'run_1',
            status: 'failed',
            workState: 'done',
            summary: 'Process lost',
            reportId: 'rpt_synth',
            reportStatus: 'partial',
            isSyntheticReport: true,
            hasPendingQuestion: false,
          },
          {
            taskId: 'agex_child_4',
            executionId: 'agex_child_4',
            briefId: 'brief_4',
            runId: 'run_1',
            status: 'failed',
            workState: 'done',
            summary: 'Route limit hit',
            latestTerminalReason: 'quota reached, resets 22:35 UTC',
            hasPendingQuestion: false,
          },
          {
            taskId: 'agex_child_5',
            executionId: 'agex_child_5',
            briefId: 'brief_5',
            runId: 'run_1',
            status: 'running',
            workState: 'waiting',
            summary: 'Waiting on approval',
            hasPendingQuestion: true,
          },
          {
            taskId: 'agex_child_6',
            executionId: 'agex_child_6',
            briefId: 'brief_6',
            runId: 'run_1',
            status: 'completed',
            workState: 'done',
            harness: 'claude-code',
            goal: 'created',
            summary: 'Accepted work',
            accepted: true,
            reportId: 'rpt_ok',
            reportStatus: 'final',
            hasPendingQuestion: false,
          },
        ],
        has_more: false,
        total_count: 6,
      },
      error: null,
    } as never)

    vi.spyOn(operator.delivery.executions, 'retrieve').mockResolvedValue({
      data: { status: 'running' },
      error: null,
    } as never)
    const { registry } = buildProjectsMcpServerWithRegistry(
      {
        ...config,
        principal: {
          role: 'orchestrator',
          grant: {
            executionId: 'agex_parent_123',
            runId: 'run_1',
            issueIds: [],
          },
          capabilities: null,
          expiresAt: 9999999999,
        },
      },
      operator,
      undefined,
      { getDaemonClient: async () => mockDaemon }
    )

    try {
      const result = await callOperation(registry, 'delegation.get', {})

      expect(result.isError).toBeFalsy()
      const content = result.content[0] as { type: 'text'; text: string }
      expect(content.text).toContain(
        'agex_child_1  running  claude/sonnet  Brief brief_1  -  Working on phase 05'
      )
      expect(content.text).toContain(
        'report: none   review: not reviewed   next: wait'
      )

      expect(content.text).toContain(
        'agex_child_2  completed  codex  Brief brief_2  -  Finished report\n  report: rpt_99 (final)   review: not reviewed   next: review report\ngoal: created'
      )

      expect(content.text).toContain(
        'report: rpt_synth (partial, synthetic)   review: not reviewed   next: review recovery report and diff'
      )

      expect(content.text).toContain(
        'report: none   review: not reviewed   next: re-delegate after 22:35 UTC'
      )

      expect(content.text).toContain(
        'report: none   review: not reviewed   next: answer question'
      )

      expect(content.text).toContain(
        'report: rpt_ok (final)   review: accepted   next: none'
      )
      expect(content.text.match(/goal: created/g)).toHaveLength(1)
    } finally {
    }
  })

  it('delegate.wait timeout sets waitTimedOut and never cancels the child', async () => {
    const { client: operator } = createClient()

    process.env.PROJECTS_CALLER_EXECUTION_ID = 'agex_parent_123'

    vi.spyOn(operator.delivery.delegations, 'list').mockResolvedValue({
      data: {
        object: 'list',
        data: [
          {
            taskId: 'agex_child_wait',
            executionId: 'agex_child_wait',
            briefId: 'brief_wait',
            runId: 'run_1',
            status: 'running',
            workState: 'working',
            hasPendingQuestion: false,
          },
        ],
        has_more: false,
        total_count: 1,
      },
      error: null,
    } as never)

    daemonCallMock.mockImplementation(async (method: string) => {
      if (method === 'ping') return { version: '0.1.0', pid: 1234 }
      if (method === 'events.next') {
        // Sleep a bit then return no event
        await new Promise((r) => setTimeout(r, 20))
        return { event: null }
      }
      if (method === 'cancel') {
        throw new Error('Cancel must NEVER be called on timeout!')
      }
      throw new Error(`Unexpected daemon method: ${method}`)
    })

    vi.spyOn(operator.delivery.executions, 'retrieve').mockResolvedValue({
      data: { status: 'running' },
      error: null,
    } as never)
    const { registry } = buildProjectsMcpServerWithRegistry(
      {
        ...config,
        principal: {
          role: 'orchestrator',
          grant: {
            executionId: 'agex_parent_123',
            runId: 'run_1',
            issueIds: [],
          },
          capabilities: null,
          expiresAt: 9999999999,
        },
      },
      operator,
      undefined,
      { getDaemonClient: async () => mockDaemon }
    )

    try {
      const result = await callOperation(registry, 'delegate.wait', {
        taskId: 'agex_child_wait',
        timeoutMs: 50,
      })

      expect(result.isError).toBeFalsy()
      const structured = result.structuredContent as DelegationStatus
      expect(structured.waitTimedOut).toBe(true)
      expect(daemonCallMock).not.toHaveBeenCalledWith(
        'cancel',
        expect.anything()
      )
    } finally {
    }
  })

  it('delegate.cancel refuses non-owned processes with projects/not-process-owner', async () => {
    const { client: operator } = createClient()

    process.env.PROJECTS_CALLER_EXECUTION_ID = 'agex_parent_123'

    vi.spyOn(operator.agentSessions, 'retrieveStatus').mockResolvedValue({
      data: {
        id: 'agex_observed_worker',
        runtime: {
          provider: '876-daemon',
          authority: 'observed',
          accessMode: 'standard',
        },
      },
      error: null,
    } as never)

    vi.spyOn(operator.delivery.executions, 'retrieve').mockResolvedValue({
      data: { status: 'running' },
      error: null,
    } as never)
    const { registry } = buildProjectsMcpServerWithRegistry(
      {
        ...config,
        principal: {
          role: 'orchestrator',
          grant: {
            executionId: 'agex_parent_123',
            runId: 'run_1',
            issueIds: [],
          },
          capabilities: null,
          expiresAt: 9999999999,
        },
      },
      operator,
      undefined,
      { getDaemonClient: async () => mockDaemon }
    )

    try {
      const result = await callOperation(registry, 'delegate.cancel', {
        taskId: 'agex_observed_worker',
        reason: 'User stopped it',
      })

      expect(result.isError).toBe(true)
      const errorJson = JSON.stringify(result)
      expect(errorJson).toContain('projects/not-process-owner')
      expect(errorJson).toContain(
        '876 did not start this worker (observed), so it cannot stop it. Stop it where it runs (its terminal, T3 Code or its harness).'
      )
      expect(daemonCallMock).not.toHaveBeenCalledWith(
        'cancel',
        expect.anything()
      )
    } finally {
    }
  })

  it('delegate.cancel calls daemon cancel when authority is projects', async () => {
    const { client: operator } = createClient()

    process.env.PROJECTS_CALLER_EXECUTION_ID = 'agex_parent_123'

    vi.spyOn(operator.agentSessions, 'retrieveStatus').mockResolvedValue({
      data: {
        id: 'agex_managed_worker',
        runtime: {
          provider: '876-daemon',
          authority: 'projects',
          accessMode: 'standard',
        },
      },
      error: null,
    } as never)

    daemonCallMock.mockImplementation(async (method: string) => {
      if (method === 'ping') return { version: '0.1.0', pid: 1234 }
      if (method === 'cancel') return { cancelled: true }
      throw new Error(`Unexpected daemon method: ${method}`)
    })

    vi.spyOn(operator.delivery.executions, 'retrieve').mockResolvedValue({
      data: { status: 'running' },
      error: null,
    } as never)
    const { registry } = buildProjectsMcpServerWithRegistry(
      {
        ...config,
        principal: {
          role: 'orchestrator',
          grant: {
            executionId: 'agex_parent_123',
            runId: 'run_1',
            issueIds: [],
          },
          capabilities: null,
          expiresAt: 9999999999,
        },
      },
      operator,
      undefined,
      { getDaemonClient: async () => mockDaemon }
    )

    try {
      const result = await callOperation(registry, 'delegate.cancel', {
        taskId: 'agex_managed_worker',
        reason: 'Stop work',
      })

      expect(result.isError).toBeFalsy()
      const content = result.content[0] as { type: 'text'; text: string }
      expect(content.text).toContain('Cancelled task agex_managed_worker.')
      expect(daemonCallMock).toHaveBeenCalledWith('cancel', {
        executionId: 'agex_managed_worker',
        reason: 'Stop work',
      })
    } finally {
    }
  })
  const orchestrator = (executionId = 'agex_parent_123') => ({
    ...config,
    principal: {
      role: 'orchestrator' as const,
      grant: { executionId, runId: 'run_1', issueIds: [] },
      capabilities: null,
      expiresAt: 9999999999,
    },
  })

  const child = (taskId: string, status: string) => ({
    taskId,
    executionId: taskId,
    briefId: `brief_${taskId}`,
    runId: 'run_1',
    status,
    workState: 'working',
    hasPendingQuestion: false,
  })

  async function connectTools(
    operator: ReturnType<typeof createClient>['client'],
    daemon: DaemonClient | null
  ) {
    vi.spyOn(operator.delivery.executions, 'retrieve').mockResolvedValue({
      data: { status: 'running' },
      error: null,
    } as never)
    const { registry } = buildProjectsMcpServerWithRegistry(
      orchestrator(),
      operator,
      undefined,
      {
        getDaemonClient: async () => daemon,
      }
    )
    return { registry, close: async () => undefined }
  }

  it('delegate.wait any ignores children already terminal and returns the next one that finishes', async () => {
    const { client: operator } = createClient()
    let finished = false
    vi.spyOn(operator.delivery.delegations, 'list').mockImplementation((async (
      _org: string,
      _parent: string,
      query?: { taskId?: string }
    ) => {
      const all = [
        child('agex_old_done', 'completed'),
        child('agex_live', finished ? 'completed' : 'running'),
      ]
      const data = query?.taskId
        ? all.filter((item) => item.taskId === query.taskId)
        : all
      return {
        data: { object: 'list', data, has_more: false, total_count: 2 },
        error: null,
      }
    }) as never)
    daemonCallMock.mockImplementation(async (method: string) => {
      if (method === 'events.next') {
        await new Promise((r) => setTimeout(r, 10))
        finished = true
        return {
          event: { executionId: 'agex_live', runtimeStatus: 'exited' },
        }
      }
      throw new Error(`Unexpected daemon method: ${method}`)
    })

    const { registry, close } = await connectTools(operator, mockDaemon)
    try {
      for (const args of [{ any: true }, {}]) {
        finished = false
        const result = await callOperation(registry, 'delegate.wait', {
          ...args,
          timeoutMs: 2000,
        })
        expect(result.isError).toBeFalsy()
        const structured = result.structuredContent as DelegationStatus
        expect(structured.taskId).toBe('agex_live')
        expect(structured.waitTimedOut).toBe(false)
      }
      expect(daemonCallMock).toHaveBeenCalledWith(
        'events.next',
        expect.objectContaining({ parentExecutionId: 'agex_parent_123' }),
        expect.any(Number)
      )
    } finally {
      await close()
    }
  })

  it('delegate.wait any returns at once when no child is running instead of reporting an old one', async () => {
    const { client: operator } = createClient()
    vi.spyOn(operator.delivery.delegations, 'list').mockResolvedValue({
      data: {
        object: 'list',
        data: [child('agex_old_done', 'completed')],
        has_more: false,
        total_count: 1,
      },
      error: null,
    } as never)

    const { registry, close } = await connectTools(operator, mockDaemon)
    try {
      const result = await callOperation(registry, 'delegate.wait', {
        any: true,
        timeoutMs: 2000,
      })
      expect(result.isError).toBeFalsy()
      const content = result.content[0] as { type: 'text'; text: string }
      expect(content.text).toBe('No running delegated children to wait for.')
      expect(daemonCallMock).not.toHaveBeenCalled()
    } finally {
      await close()
    }
  })

  it('delegate.wait returns a tool error for an unknown task id instead of an invented status', async () => {
    const { client: operator } = createClient()
    vi.spyOn(operator.delivery.delegations, 'list').mockResolvedValue({
      data: { object: 'list', data: [], has_more: false, total_count: 0 },
      error: null,
    } as never)

    const { registry, close } = await connectTools(operator, mockDaemon)
    try {
      const result = await callOperation(registry, 'delegate.wait', {
        taskId: 'agex_missing',
        timeoutMs: 50,
      })
      expect(result.isError).toBe(true)
      expect(JSON.stringify(result.content)).toContain(
        'projects/execution-not-found'
      )
      expect(JSON.stringify(result.content)).toContain('agex_missing')
    } finally {
      await close()
    }
  })

  it('delegate reports a missing install when the recipe cannot resolve a harness', async () => {
    const { client: operator } = createClient()
    vi.spyOn(operator.delivery.delegation, 'runtimeUpdate').mockResolvedValue({
      data: {},
      error: null,
    } as never)
    vi.mocked(buildLaunchRecipe).mockRejectedValueOnce(
      new LaunchRecipeError('no-install', 'No install on this machine.')
    )
    const home = await mkdtemp(join(tmpdir(), '876-delegate-home-'))
    const previousHome = process.env.HOME
    process.env.HOME = home
    try {
      vi.spyOn(operator.delivery.delegations, 'create').mockResolvedValue({
        data: {
          ...child('agex_child_noprofile', 'queued'),
          briefId: 'brief_np',
        },
        error: null,
      } as never)
      vi.spyOn(operator.delivery.briefs, 'retrieve').mockResolvedValue({
        data: { id: 'brief_np', key: 'PRJ-B9', title: 'No profile' },
        error: null,
      } as never)

      const { registry, close } = await connectTools(operator, null)
      try {
        const result = await callOperation(registry, 'delegate.start', {
          task: 'No profile anywhere',
        })
        expect(result.isError).toBe(true)
        expect(JSON.stringify(result.content)).toContain('projects/no-install')
      } finally {
        await close()
      }
    } finally {
      if (previousHome === undefined) delete process.env.HOME
      else process.env.HOME = previousHome
      await rm(home, { recursive: true, force: true })
    }
  })

  describe('execution rules', () => {
    const orchestratorConfig = () => ({
      ...config,
      principal: {
        role: 'orchestrator' as const,
        grant: {
          executionId: 'agex_parent_123',
          runId: 'run_123',
          issueIds: [],
        },
        capabilities: null,
        expiresAt: 9999999999,
      },
    })

    const callDelegate = async (
      operator: ReturnType<typeof createClient>['client'],
      args: Record<string, unknown>
    ) => {
      vi.spyOn(operator.delivery.executions, 'retrieve').mockResolvedValue({
        data: { status: 'running' },
        error: null,
      } as never)
      const { registry } = buildProjectsMcpServerWithRegistry(
        orchestratorConfig(),
        operator,
        undefined,
        { getDaemonClient: async () => mockDaemon }
      )
      try {
        return await callOperation(registry, 'delegate.start', args)
      } finally {
      }
    }

    it('sends the data level with the new Brief', async () => {
      const { client: operator } = createClient()
      process.env.PROJECTS_CALLER_EXECUTION_ID = 'agex_parent_123'
      const create = vi
        .spyOn(operator.delivery.delegations, 'create')
        .mockResolvedValue({
          data: {
            taskId: 'agex_child_1',
            executionId: 'agex_child_1',
            briefId: null,
            runId: 'run_123',
            status: 'queued',
            workState: 'none',
            hasPendingQuestion: false,
          },
          error: null,
        } as never)
      daemonCallMock.mockImplementation(async (method: string) =>
        method === 'ping'
          ? { version: '0.1.0', pid: 1 }
          : {
              ok: true,
              executionId: 'agex_child_1',
              route: 'p',
              state: 'running',
              warnings: [],
            }
      )
      await callDelegate(operator, {
        task: 'Rework invoice rounding.',
        scopePaths: ['apps/api/src/billing/**'],
        dataLevel: 'restricted',
      })
      expect(create).toHaveBeenCalledWith(
        'org_test_123',
        expect.objectContaining({
          dataLevel: 'restricted',
          scopePaths: ['apps/api/src/billing/**'],
        })
      )
    })

    it('rejects an unknown data level before anything is created', async () => {
      const { client: operator } = createClient()
      process.env.PROJECTS_CALLER_EXECUTION_ID = 'agex_parent_123'
      const create = vi.spyOn(operator.delivery.delegations, 'create')
      const result = await callDelegate(operator, {
        task: 'x',
        dataLevel: 'secret',
      })
      expect(result.isError).toBe(true)
      expect(create).not.toHaveBeenCalled()
    })

    it('reports a refusal from the project rules without starting a worker', async () => {
      const { client: operator } = createClient()
      process.env.PROJECTS_CALLER_EXECUTION_ID = 'agex_parent_123'
      vi.spyOn(operator.delivery.delegations, 'create').mockResolvedValue({
        data: null,
        error: {
          code: 'projects/execution-policy-refused',
          message:
            'Execution rule 1: provider deepseek is not allowed. Restricted billing code stays with Anthropic and OpenAI.',
        },
      } as never)
      const result = await callDelegate(operator, {
        task: 'Rework invoice rounding.',
        scopePaths: ['apps/api/src/billing/**'],
        dataLevel: 'restricted',
        target: { harness: 'opencode', model: 'deepseek-v4' },
      })
      expect(result.isError).toBe(true)
      expect(JSON.stringify(result.content)).toContain(
        'Restricted billing code stays with Anthropic and OpenAI.'
      )
      expect(daemonCallMock).not.toHaveBeenCalledWith(
        'delegation.start',
        expect.anything()
      )
    })

    it('maps the daemon refusal to the same code', () => {
      expect(mapDaemonPreflightCode('policy-refused')).toBe(
        'projects/execution-policy-refused'
      )
    })
  })

  it('resolves the caller from the verified principal only, not from PROJECTS_EXECUTION_ID', async () => {
    process.env.PROJECTS_EXECUTION_ID = 'agex_someone_else'
    expect(resolveCallerExecutionId(orchestrator('agex_me') as never)).toBe(
      'agex_me'
    )
  })

  it('maps unknown daemon codes to projects/invalid-request and known ones to their own code', () => {
    expect(mapDaemonPreflightCode('something-new')).toBe(
      'projects/invalid-request'
    )
    expect(mapDaemonPreflightCode(undefined)).toBe('projects/invalid-request')
    expect(mapDaemonPreflightCode('projects/made-up')).toBe(
      'projects/invalid-request'
    )
    for (const [daemonCode, code] of Object.entries(
      DAEMON_PREFLIGHT_TO_PROJECTS_CODE
    ))
      expect(mapDaemonPreflightCode(daemonCode)).toBe(code)
  })

  it('prints pendingQuestions and answer commands in delegate.wait and delegation.get text lines', async () => {
    daemonCallMock.mockClear()
    const { client: operator } = createClient()
    vi.spyOn(operator.delivery.fleet, 'retrieve').mockResolvedValue({
      data: {
        object: 'fleet',
        machines: [],
        protectedRules: [],
        suspendedRoutes: [],
        accounts: [],
      },
      error: null,
    } as never)
    const pendingQuestions = [
      {
        requestId: 'dar_42',
        capability: 'issue.read',
        issueId: 'iss_7',
        reason: 'Need the acceptance criteria',
        answer:
          'access_request.grant requestId=dar_42 approve=true (or approve=false to deny)',
      },
    ]
    vi.spyOn(operator.delivery.delegations, 'list').mockImplementation((async (
      orgId: string
    ) => {
      if (orgId !== 'org_test_123') {
        return {
          data: { object: 'list', data: [], has_more: false, total_count: 0 },
          error: null,
        }
      }
      return {
        data: {
          object: 'list',
          data: [
            {
              taskId: 'agex_child_q',
              executionId: 'agex_child_q',
              briefId: 'brief_q',
              runId: 'run_1',
              status: 'running',
              workState: 'waiting',
              summary: 'Blocked on access',
              hasPendingQuestion: true,
              pendingQuestions,
            },
          ],
          has_more: false,
          total_count: 1,
        },
        error: null,
      }
    }) as never)
    daemonCallMock.mockResolvedValue({ event: null })

    const { registry, close } = await connectTools(operator, mockDaemon)
    try {
      const waited = await callOperation(registry, 'delegate.wait', {
        taskId: 'agex_child_q',
        timeoutMs: 25,
      })
      expect(waited.isError).toBeFalsy()
      expect(waited.structuredContent).toMatchObject({
        status: 'running',
        hasPendingQuestion: true,
        waitTimedOut: false,
      })
      expect(daemonCallMock).not.toHaveBeenCalled()
      const waitText = (waited.content[0] as { type: 'text'; text: string })
        .text
      expect(waitText).toContain('next: answer question')
      expect(waitText).toContain(
        '  question dar_42: issue.read on iss_7: Need the acceptance criteria'
      )
      expect(waitText).toContain(
        '  answer: access_request.grant requestId=dar_42 approve=true (or approve=false to deny)'
      )

      const listed = await callOperation(registry, 'delegation.get', {
        taskId: 'agex_child_q',
      })
      expect(listed.isError).toBeFalsy()
      const listText = (listed.content[0] as { type: 'text'; text: string })
        .text
      expect(listText).toContain(
        '  question dar_42: issue.read on iss_7: Need the acceptance criteria'
      )
      expect(listText).toContain(
        '  answer: access_request.grant requestId=dar_42 approve=true (or approve=false to deny)'
      )

      // Direct unit check on formatter helper
      expect(
        formatDelegationStatusLines({
          taskId: 'agex_child_q',
          executionId: 'agex_child_q',
          briefId: 'brief_q',
          runId: 'run_1',
          status: 'running',
          workState: 'waiting',
          hasPendingQuestion: true,
          pendingQuestions,
        })
      ).toContain(
        '  question dar_42: issue.read on iss_7: Need the acceptance criteria\n  answer: access_request.grant requestId=dar_42 approve=true (or approve=false to deny)'
      )
    } finally {
      await close()
    }

    // Tenant isolation: second org must not see org_test_123's pending questions
    const { registry: otherRegistry } = buildProjectsMcpServerWithRegistry(
      {
        ...orchestrator(),
        organizationId: 'org_other_999',
      },
      operator,
      undefined,
      { getDaemonClient: async () => mockDaemon }
    )
    const otherRes = await callOperation(otherRegistry, 'delegate.wait', {
      taskId: 'agex_child_q',
      timeoutMs: 25,
    })
    expect(otherRes.isError).toBe(true)
    expect(JSON.stringify(otherRes)).not.toContain('dar_42')
  }, 15_000)

  it('prevents real eight76 daemon autostart during Vitest tests (PROJ-161)', async () => {
    expect(isDaemonAutoStartBlocked({ VITEST: 'true' })).toBe(true)
    expect(isDaemonAutoStartBlocked({ NODE_ENV: 'test' })).toBe(true)
    expect(isDaemonAutoStartBlocked({ PROJECTS_DAEMON: 'off' })).toBe(true)
    expect(isDaemonAutoStartBlocked({})).toBe(false)

    const isolatedHome = await mkdtemp(join(tmpdir(), '876-no-daemon-'))
    try {
      const client = await defaultGetDaemonClient({
        homeDir: isolatedHome,
      } as never)
      expect(client).toBeNull()

      // Even if a server is built without delegateOptions (like security.test.ts),
      // calling delegate.wait({}) must never spawn a real daemon.
      const { client: operator } = createClient()
      vi.spyOn(operator.delivery.delegations, 'list').mockResolvedValue({
        data: { object: 'list', data: [], has_more: false, total_count: 0 },
        error: null,
      } as never)
      const { registry } = buildProjectsMcpServerWithRegistry(
        orchestrator(),
        operator
      )
      const res = await callOperation(registry, 'delegate.wait', {})
      expect(res.isError).toBeFalsy()
      assertNoLeakedDaemon(daemonSnapshot!, {
        daemonDir: join(isolatedHome, '.876', 'daemon'),
      })
    } finally {
      await rm(isolatedHome, { recursive: true, force: true })
    }
  })
})
