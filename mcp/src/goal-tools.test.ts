import { describe, expect, it, vi } from 'vitest'

import { registerGoalWriteTools } from './goal-tools.js'
import { MCP_TOOL_POLICY } from './tool-policy.js'
import { TOOL_FEATURES } from './feature-policy.js'
import { mockGoal } from './handlers.test-fixtures.js'

type Handler = (input: Record<string, unknown>) => Promise<{
  isError?: boolean
  structuredContent?: { goal: { id: string; parentGoalId: string | null } }
}>

function setup(config: Record<string, unknown> = {}) {
  const handlers = new Map<string, Handler>()
  const client = {
    goals: {
      create: vi.fn(async () => ({ data: mockGoal, error: null })),
      update: vi.fn(async () => ({ data: mockGoal, error: null })),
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
      registerTool: (name: string, _def: unknown, cb: Handler) => {
        handlers.set(name, cb)
      },
    } as never,
    client as never,
    { organizationId: 'org_1', role: 'orchestrator', ...config } as never
  )
  return { handlers, client }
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

describe('goal tool policy', () => {
  it('lets agents read and write goals alongside the orchestrator', () => {
    for (const name of ['goal.get', 'goal.list']) {
      expect(MCP_TOOL_POLICY[name]).toMatchObject({
        access: 'read',
        capability: 'projects.read',
      })
    }
    for (const name of ['goal.create', 'goal.update']) {
      expect(MCP_TOOL_POLICY[name]).toMatchObject({
        access: 'write',
        capability: 'goal.manage',
      })
      expect(TOOL_FEATURES[name]).toBe('goals')
    }
  })
})
