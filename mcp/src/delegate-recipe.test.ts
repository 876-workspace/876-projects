import { afterEach, describe, expect, it, vi } from 'vitest'
import type { LaunchRecipe } from '@876/projects'
import { config, createClient } from './handlers.test-fixtures.js'
import { buildProjectsMcpServerWithRegistry } from './server.js'
import { callOperation } from './test-support/operations.js'
import {
  buildLaunchRecipe,
  LaunchRecipeError,
  launchRexRecipe,
  RexLaunchError,
} from '@876/agent-runtime'

const recipe = {
  executionId: 'exec_fixture',
  label: 'exec_fixture',
  machine: 'fixture',
  runtime: 'rex',
  cwd: '/checkout',
  command: ['codex', 'exec'],
  envFile: '/private/env.json',
  after: ['exec_dependency'],
  route: {
    harness: 'codex',
    model: 'gpt-6.2-sol',
    effort: null,
    account: 'codex',
  },
  warnings: ['Live memory is 100 MB, below 1500 MB.'],
  checks: [{ name: 'quota', ok: false, message: 'Exhausted' }],
  advice: {
    usage: [],
    machine: {
      availableMemoryMb: 4000,
      readAt: '2026-12-19T00:00:00Z',
      runningWorkers: 0,
    },
    suggestion: 'Try claude3.',
  },
} satisfies LaunchRecipe
vi.mock('@876/agent-runtime', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  buildLaunchRecipe: vi.fn(async () => recipe),
  launchRexRecipe: vi.fn(async () => ({
    blockRef: 'block:01a2908d-0000-0000-0000-000000000002',
    pid: 456,
    machineId: 'fixture-machine',
    bindingRecorded: true,
  })),
}))

describe('delegate.start recipe', () => {
  afterEach(() => {
    delete process.env.PROJECTS_CALLER_EXECUTION_ID
  })
  const server = () => {
    const { client } = createClient()
    process.env.PROJECTS_CALLER_EXECUTION_ID = 'exec_parent'
    // A launch that fails writes the end of its execution.
    vi.spyOn(client.delivery.delegation, 'runtimeUpdate').mockResolvedValue({
      data: {},
      error: null,
    } as never)
    vi.spyOn(client.delivery.delegations, 'create').mockResolvedValue({
      data: {
        executionId: recipe.executionId,
        taskId: recipe.executionId,
        briefId: 'brief_fixture',
        status: 'queued',
      },
      error: null,
    } as never)
    vi.spyOn(client.delivery.briefs, 'retrieve').mockResolvedValue({
      data: { id: 'brief_fixture', key: 'PRJ-B1', title: 'Fixture' },
      error: null,
    } as never)
    vi.spyOn(client.delivery.executions, 'retrieve').mockResolvedValue({
      data: { status: 'running' },
      error: null,
    } as never)
    return {
      client,
      ...buildProjectsMcpServerWithRegistry(
        {
          ...config,
          principal: {
            role: 'orchestrator',
            grant: { executionId: 'exec_parent', runId: 'run_fixture', issueIds: [] },
            capabilities: null,
            expiresAt: 9999999999,
          },
        },
        client,
        undefined,
        { getDaemonClient: async () => null }
      ),
    }
  }
  it('returns the recipe, including advice, and starts a Rex worker', async () => {
    const { client } = createClient()
    process.env.PROJECTS_CALLER_EXECUTION_ID = 'exec_parent'
    const create = vi
      .spyOn(client.delivery.delegations, 'create')
      .mockResolvedValue({
        data: {
          executionId: recipe.executionId,
          taskId: recipe.executionId,
          briefId: 'brief_fixture',
          status: 'queued',
        },
        error: null,
      } as never)
    vi.spyOn(client.delivery.executions, 'retrieve').mockResolvedValue({
      data: { status: 'running' },
      error: null,
    } as never)
    const getDaemonClient = vi.fn(async () => null)
    const { registry } = buildProjectsMcpServerWithRegistry(
      {
        ...config,
        principal: {
          role: 'orchestrator',
          grant: {
            executionId: 'exec_parent',
            runId: 'run_fixture',
            issueIds: [],
          },
          capabilities: null,
          expiresAt: 9999999999,
        },
      },
      client,
      undefined,
      { getDaemonClient }
    )
    const result = await callOperation(registry, 'delegate.start', {
      brief: 'brief_fixture',
      after: recipe.after,
    })
    expect(result.isError, JSON.stringify(result.content)).toBeFalsy()
    expect(result.structuredContent).toMatchObject({
      ...recipe,
      state: 'running',
      runtimeBinding: {
        provider: 'rex',
        authority: 'projects',
        runtimeStatus: 'running',
        threadRef: 'block:01a2908d-0000-0000-0000-000000000002',
        pid: 456,
        machineId: 'fixture-machine',
      },
    })
    expect(create).toHaveBeenCalledWith(
      config.organizationId,
      expect.objectContaining({ briefId: 'brief_fixture', after: recipe.after })
    )
    // The daemon is only made sure of: it looks after the worker from here on.
    expect(getDaemonClient).toHaveBeenCalledOnce()
  })
  it('says prepared, and starts nothing, for T3', async () => {
    vi.mocked(buildLaunchRecipe).mockResolvedValueOnce({ ...recipe, runtime: 't3', after: [] } as never)
    vi.mocked(launchRexRecipe).mockClear()
    const { registry } = server()
    const result = await callOperation(registry, 'delegate.start', {
      brief: 'brief_fixture',
      runtime: 't3',
    })
    expect(result.isError, JSON.stringify(result.content)).toBeFalsy()
    expect(result.structuredContent).toMatchObject({ runtime: 't3', state: 'prepared' })
    expect(result.structuredContent).not.toHaveProperty('runtimeBinding')
    expect(launchRexRecipe).not.toHaveBeenCalled()
  })

  it('rejects runtime none at the MCP schema boundary', async () => {
    const { registry } = server()
    const result = await callOperation(registry, 'delegate.start', {
      brief: 'brief_fixture',
      runtime: 'none',
    })
    expect(result.isError).toBe(true)
    expect(buildLaunchRecipe).not.toHaveBeenCalled()
  })

  // The command line ended such an execution; the tool left it open.
  it('ends the execution it created when the launch cannot be prepared', async () => {
    vi.mocked(buildLaunchRecipe).mockRejectedValueOnce(
      new LaunchRecipeError('harness-unavailable', 'codex is not installed.')
    )
    const { client, registry } = server()
    const runtimeUpdate = vi
      .spyOn(client.delivery.delegation, 'runtimeUpdate')
      .mockResolvedValue({ data: {}, error: null } as never)
    const result = await callOperation(registry, 'delegate.start', {
      brief: 'brief_fixture',
    })
    expect(result.isError).toBe(true)
    expect(runtimeUpdate).toHaveBeenCalledWith(
      config.organizationId,
      recipe.executionId,
      expect.objectContaining({
        runtimeStatus: 'startup_failed',
        endDetail: 'codex is not installed.',
      })
    )
  })

  it('reports a pending binding for a running Rex worker', async () => {
    vi.mocked(launchRexRecipe).mockResolvedValueOnce({
      blockRef: 'block:01a2908d-0000-0000-0000-000000000002',
      pid: 456,
      machineId: 'fixture-machine',
      bindingRecorded: false,
      bindingError: 'Projects is down',
    })
    const { registry } = server()
    const result = await callOperation(registry, 'delegate.start', { brief: 'brief_fixture' })
    expect(result.isError, JSON.stringify(result.content)).toBeFalsy()
    expect(result.structuredContent).toMatchObject({ state: 'running', bindingPending: true })
    expect((result.content[0] as { text: string }).text).toContain('has not recorded the runtime binding')
  })

  it('returns the recipe warnings and still starts the worker when live memory is low', async () => {
    vi.mocked(buildLaunchRecipe).mockResolvedValueOnce({
      ...recipe,
      warnings: ['Live memory is 100 MB, below 1500 MB.'],
    } as never)
    vi.mocked(launchRexRecipe).mockClear()
    const { registry } = server()
    const result = await callOperation(registry, 'delegate.start', { brief: 'brief_fixture' })
    expect(result.isError, JSON.stringify(result.content)).toBeFalsy()
    expect(launchRexRecipe).toHaveBeenCalledOnce()
    expect(result.structuredContent).toMatchObject({
      state: 'running',
      warnings: ['Live memory is 100 MB, below 1500 MB.'],
    })
    expect((result.content[0] as { text: string }).text).toContain(
      'Warning: Live memory is 100 MB, below 1500 MB.'
    )
  })

  it('does not accept a force override any more', () => {
    const { registry } = server()
    const operation = JSON.stringify(registry)
    expect(operation).not.toContain('"force"')
  })

  it('rejects an unauthorized grant with reason unauthorized and launches nothing', async () => {
    vi.mocked(buildLaunchRecipe).mockClear()
    vi.mocked(launchRexRecipe).mockClear()
    const { registry, client } = server()
    vi.spyOn(client.delivery.delegations, 'create').mockResolvedValue({
      data: null,
      error: { code: 'projects/forbidden', message: 'Grant is not allowed.' },
    } as never)
    const result = await callOperation(registry, 'delegate.start', {
      brief: 'brief_fixture',
      runtime: 'rex',
    })
    expect(result.isError).toBe(true)
    expect(JSON.stringify(result.structuredContent ?? result.content)).toContain('unauthorized')
    expect(buildLaunchRecipe).not.toHaveBeenCalled()
    expect(launchRexRecipe).not.toHaveBeenCalled()
  })

  it('carries the reject reason of a recipe refusal and keeps Rex failures apart', async () => {
    vi.mocked(buildLaunchRecipe).mockRejectedValueOnce(
      new LaunchRecipeError('auth-required', 'Run codex login.', 'invalid-credentials')
    )
    const { registry } = server()
    const refused = await callOperation(registry, 'delegate.start', { brief: 'brief_fixture' })
    expect(refused.isError).toBe(true)
    expect(JSON.stringify(refused.structuredContent ?? refused.content)).toContain('invalid-credentials')
    vi.mocked(launchRexRecipe).mockRejectedValueOnce(
      new RexLaunchError('rex-unavailable', 'Rex is unavailable.')
    )
    const failed = await callOperation(registry, 'delegate.start', { brief: 'brief_fixture' })
    expect(failed.isError).toBe(true)
    expect(JSON.stringify(failed.structuredContent ?? failed.content)).not.toContain('invalid-credentials')
  })
})
