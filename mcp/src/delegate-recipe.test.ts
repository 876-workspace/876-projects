import { afterEach, describe, expect, it, vi } from 'vitest'
import type { LaunchRecipe } from '@876/projects'
import { config, createClient } from './handlers.test-fixtures.js'
import { buildProjectsMcpServerWithRegistry } from './server.js'
import { callOperation } from './test-support/operations.js'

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
  })),
}))

describe('delegate.start recipe', () => {
  afterEach(() => {
    delete process.env.PROJECTS_CALLER_EXECUTION_ID
  })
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
    expect(getDaemonClient).not.toHaveBeenCalled()
  })
})
