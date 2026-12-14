import { describe, expect, it, vi } from 'vitest'

import { goalUpdateSchema, registerGoalWriteTools } from './goal-tools.js'
import { MCP_TOOL_POLICY } from './tool-policy.js'
import { TOOL_FEATURES } from './feature-policy.js'
import { mockGoal } from './handlers.test-fixtures.js'

type Handler = (input: Record<string, unknown>) => Promise<{
  isError?: boolean
  structuredContent?: { goal: { id: string; parentGoalId: string | null } }
}>

function setup(config: Record<string, unknown> = {}) {
  const handlers = new Map<string, Handler>()
  const definitions = new Map<string, { description?: string }>()
  const client = {
    goals: {
      create: vi.fn(async () => ({ data: mockGoal, error: null })),
      update: vi.fn(async () => ({ data: mockGoal, error: null })),
      delete: vi.fn(async () => ({
        data: {
          object: 'projects.goal' as const,
          id: mockGoal.id,
          deleted: true as const,
          clearedIssueCount: 0,
        },
        error: null,
      })),
    },
    issues: {
      list: vi.fn(async () => ({
        data: { data: [], total_count: 0 },
        error: null,
      })),
    },
  }
  registerGoalWriteTools(
    {
      registerTool: (
        name: string,
        def: { description?: string },
        cb: Handler
      ) => {
        definitions.set(name, def)
        handlers.set(name, cb)
      },
    } as never,
    client as never,
    { organizationId: 'org_1', role: 'orchestrator', ...config } as never
  )
  return { handlers, definitions, client }
}

describe('goal.create', () => {
  it('creates a child Goal and returns its parent', async () => {
    const { handlers, client } = setup()
    client.goals.create.mockResolvedValueOnce({
      data: { ...mockGoal, parentGoalId: 'ms_parent' },
      error: null,
    })
    const result = await handlers.get('goal.create')!({
      projectId: 'prj_1',
      parentGoalId: 'ms_parent',
      key: 'ship-login',
      name: 'Users can sign in with SSO',
    })
    expect(result.isError).toBeFalsy()
    expect(client.goals.create).toHaveBeenCalledWith('org_1', {
      projectId: 'prj_1',
      parentGoalId: 'ms_parent',
      key: 'ship-login',
      name: 'Users can sign in with SSO',
    })
    expect(result.structuredContent?.goal).toMatchObject({
      id: mockGoal.id,
      parentGoalId: 'ms_parent',
    })
  })

  it('rejects phase-like names unless overridden', async () => {
    const { handlers, client } = setup()
    const result = await handlers.get('goal.create')!({
      projectId: 'prj_1',
      key: 'phase-1',
      name: 'Phase 1',
    })
    expect(result.isError).toBe(true)
    expect(client.goals.create).not.toHaveBeenCalled()
  })

  it('requires the write scope', async () => {
    const { handlers, client } = setup({ scopes: ['projects:read'] })
    const result = await handlers.get('goal.create')!({
      projectId: 'prj_1',
      key: 'a',
      name: 'Real outcome',
    })
    expect(result.isError).toBe(true)
    expect(client.goals.create).not.toHaveBeenCalled()
  })
})

describe('goal.update', () => {
  it('updates a goal by id and preserves an explicit null parent', async () => {
    const { handlers, client } = setup()
    const result = await handlers.get('goal.update')!({
      goal: 'ms_1',
      parentGoalId: null,
      targetDate: 1800000000,
      titleSource: 'user',
    })
    expect(result.isError).toBeFalsy()
    expect(client.goals.update).toHaveBeenCalledWith('org_1', 'ms_1', {
      parentGoalId: null,
      targetDate: 1800000000,
    })
    expect(result.structuredContent?.goal.parentGoalId).toBeNull()
  })

  it.each(['open', 'completed', 'canceled'] as const)(
    'updates a Goal to %s',
    async (status) => {
      const { handlers, client } = setup()
      client.goals.update.mockResolvedValueOnce({
        data: { ...mockGoal, status },
        error: null,
      })
      const input = goalUpdateSchema.parse({ goal: 'ms_1', status })
      const result = await handlers.get('goal.update')!(input)

      expect(result.isError).toBeFalsy()
      expect(client.goals.update).toHaveBeenCalledExactlyOnceWith(
        'org_1',
        'ms_1',
        { status }
      )
      expect(result.structuredContent?.goal).toMatchObject({ status })
    }
  )

  it('rejects values outside the API Goal status contract', () => {
    expect(
      goalUpdateSchema.safeParse({ goal: 'ms_1', status: 'done' }).success
    ).toBe(false)
  })

  it('forwards a summary preview to the same goal update endpoint', async () => {
    const { handlers, client } = setup()
    const input = goalUpdateSchema.parse({
      goal: 'ms_1', summary: '  A previewable outcome  ', dryRun: true,
    })
    const result = await handlers.get('goal.update')!(input)
    expect(result.isError).toBeFalsy()
    expect(client.goals.update).toHaveBeenCalledWith('org_1', 'ms_1', {
      summary: 'A previewable outcome', dryRun: true,
    })
  })

  it('surfaces client errors', async () => {
    const { handlers, client } = setup()
    client.goals.update.mockResolvedValueOnce({
      data: null,
      error: { code: 'projects/not-found', message: 'missing' },
    } as never)
    const result = await handlers.get('goal.update')!({ goal: 'nope' })
    expect(result.isError).toBe(true)
  })
})

describe('goal.delete', () => {
  it('describes clearIssues in plain words without TODO placeholders', () => {
    const { definitions } = setup()
    const description = definitions.get('goal.delete')?.description ?? ''
    expect(description).toContain('clearIssues: true')
    expect(description).not.toContain('TODO(guidance)')
  })

  it('deletes an empty goal by id', async () => {
    const { handlers, client } = setup()
    const result = await handlers.get('goal.delete')!({ goal: 'ms_1' })
    expect(result.isError).toBeFalsy()
    expect(client.goals.delete).toHaveBeenCalledWith('org_1', 'ms_1', undefined)
    expect(result.structuredContent?.goal).toMatchObject({
      object: 'projects.goal',
      id: mockGoal.id,
      deleted: true,
      clearedIssueCount: 0,
    })
  })

  it('forwards clearIssues when requested', async () => {
    const { handlers, client } = setup()
    client.goals.delete.mockResolvedValueOnce({
      data: {
        object: 'projects.goal',
        id: 'ms_1',
        deleted: true,
        clearedIssueCount: 2,
      },
      error: null,
    })
    const result = await handlers.get('goal.delete')!({
      goal: 'ms_1',
      clearIssues: true,
    })
    expect(result.isError).toBeFalsy()
    expect(client.goals.delete).toHaveBeenCalledWith('org_1', 'ms_1', {
      clearIssues: true,
    })
    expect(result.structuredContent?.goal).toMatchObject({
      id: 'ms_1',
      deleted: true,
      clearedIssueCount: 2,
    })
  })

  it('surfaces conflict errors with live issue count when clearIssues is omitted', async () => {
    const { handlers, client } = setup()
    client.goals.delete.mockResolvedValueOnce({
      data: null,
      error: {
        code: 'projects/goal-has-issues',
        message:
          'This Goal still has 3 live Issue(s). Clear them first or pass clearIssues: true.',
        details: { issueCount: 3 },
      },
    } as never)
    const result = await handlers.get('goal.delete')!({ goal: 'ms_1' })
    expect(result.isError).toBe(true)
  })

  it('refuses a delegated worker without goal.manage capability', async () => {
    const { handlers, client } = setup({
      principal: {
        role: 'worker',
        grant: { executionId: 'exec_1', runId: 'run_1', issueIds: ['iss_1'] },
        capabilities: null,
        expiresAt: 2_000_000_000,
      },
    })
    const result = await handlers.get('goal.delete')!({ goal: 'ms_1' })
    expect(result.isError).toBe(true)
    expect(client.goals.delete).not.toHaveBeenCalled()
  })

  it('requires the write scope', async () => {
    const { handlers, client } = setup({ scopes: ['projects:read'] })
    const result = await handlers.get('goal.delete')!({ goal: 'ms_1' })
    expect(result.isError).toBe(true)
    expect(client.goals.delete).not.toHaveBeenCalled()
  })
})

describe('goal tool policy', () => {
  it('lets agents read and write goals alongside the orchestrator', () => {
    for (const name of ['goal.get', 'goal.list']) {
      expect(MCP_TOOL_POLICY[name]).toMatchObject({
        access: 'read',
        capability: 'projects.read',
      })
    }
    for (const name of ['goal.create', 'goal.update', 'goal.delete']) {
      expect(MCP_TOOL_POLICY[name]).toMatchObject({
        access: 'write',
        capability: 'goal.manage',
      })
      expect(TOOL_FEATURES[name]).toBe('goals')
    }
  })
})
