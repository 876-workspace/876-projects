import { describe, expect, it, vi } from 'vitest'

import { registerGoalWriteTools } from './goal-tools.js'
import { MCP_TOOL_POLICY } from './tool-policy.js'
import { TOOL_FEATURES } from './feature-policy.js'
import { mockGoal } from './handlers.test-fixtures.js'

type Handler = (input: Record<string, unknown>) => Promise<{
  isError?: boolean
  structuredContent?: { goal: { id: string } }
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

describe('goal_create', () => {
  it('creates a goal in the organization', async () => {
    const { handlers, client } = setup()
    const result = await handlers.get('goal_create')!({
      projectId: 'prj_1',
      key: 'ship-login',
      name: 'Users can sign in with SSO',
    })
    expect(result.isError).toBeFalsy()
    expect(client.goals.create).toHaveBeenCalledWith('org_1', {
      projectId: 'prj_1',
      key: 'ship-login',
      name: 'Users can sign in with SSO',
    })
    expect(result.structuredContent?.goal.id).toBe(mockGoal.id)
  })

  it('rejects phase-like names unless overridden', async () => {
    const { handlers, client } = setup()
    const result = await handlers.get('goal_create')!({
      projectId: 'prj_1',
      key: 'phase-1',
      name: 'Phase 1',
    })
    expect(result.isError).toBe(true)
    expect(client.goals.create).not.toHaveBeenCalled()
  })

  it('requires the write scope', async () => {
    const { handlers, client } = setup({ scopes: ['projects:read'] })
    const result = await handlers.get('goal_create')!({
      projectId: 'prj_1',
      key: 'a',
      name: 'Real outcome',
    })
    expect(result.isError).toBe(true)
    expect(client.goals.create).not.toHaveBeenCalled()
  })
})

describe('goal_update', () => {
  it('updates a goal by id', async () => {
    const { handlers, client } = setup()
    const result = await handlers.get('goal_update')!({
      goal: 'ms_1',
      targetDate: 1800000000,
      titleSource: 'user',
    })
    expect(result.isError).toBeFalsy()
    expect(client.goals.update).toHaveBeenCalledWith('org_1', 'ms_1', {
      targetDate: 1800000000,
    })
  })

  it('surfaces client errors', async () => {
    const { handlers, client } = setup()
    client.goals.update.mockResolvedValueOnce({
      data: null,
      error: { code: 'projects/not-found', message: 'missing' },
    } as never)
    const result = await handlers.get('goal_update')!({ goal: 'nope' })
    expect(result.isError).toBe(true)
  })
})

describe('goal tool policy', () => {
  it('lets agents read and write goals alongside the orchestrator', () => {
    for (const name of ['goal_get', 'goals_list']) {
      expect(MCP_TOOL_POLICY[name]).toMatchObject({
        access: 'read',
        capability: 'projects.read',
      })
      expect(MCP_TOOL_POLICY[name]!.profiles).toEqual(
        expect.arrayContaining(['agent', 'orchestrator'])
      )
    }
    for (const name of ['goal_create', 'goal_update']) {
      expect(MCP_TOOL_POLICY[name]).toMatchObject({
        access: 'write',
        capability: 'goal.manage',
        profiles: ['agent', 'orchestrator'],
      })
      expect(TOOL_FEATURES[name]).toBe('goals')
    }
  })
})
