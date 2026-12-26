import { describe, expect, it, vi } from 'vitest'

import { goalUpdateSchema, registerGoalWriteTools } from './goal-tools.js'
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
})

describe('goal.delete', () => {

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
})

describe('goal keys', () => {
  it('makes a key from the name when a create names none', async () => {
    const { goalKeyFromName } = await import('./goal-tools.js')
    expect(goalKeyFromName('Customer list: filters & sorting')).toBe(
      'customer-list-filters-sorting'
    )
    expect(goalKeyFromName('2027 launch')).toBe('goal-2027-launch')
    expect(goalKeyFromName('Café menü')).toBe('cafe-menu')
    expect(goalKeyFromName('***')).toBe('goal')
  })
})
