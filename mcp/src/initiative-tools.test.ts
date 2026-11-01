import { describe, expect, it, vi } from 'vitest'

import { registerInitiativeTools } from './initiative-tools.js'
import { MCP_TOOL_POLICY } from './tool-policy.js'

type Handler = (input: Record<string, unknown>) => Promise<{
  isError?: boolean
  structuredContent?: Record<string, unknown>
}>

function setup(config: Record<string, unknown> = {}) {
  const handlers = new Map<string, Handler>()
  const initiative = {
    id: 'ini_1',
    slug: 'a',
    name: 'A',
    status: 'proposed',
    health: 'no-signal',
  }
  const ok = (data: unknown) => vi.fn(async () => ({ data, error: null }))
  const update = {
    id: 'stu_1',
    initiativeId: 'ini_1',
    health: 'on-track',
    body: 'Latest progress.',
    createdAt: 1700000000,
  }
  const client = {
    initiatives: {
      list: ok({ data: [initiative], has_more: false }),
      retrieve: ok(initiative),
      rollup: ok({ initiativeId: 'ini_1', percentage: 75 }),
      rollups: ok({ data: [{ initiativeId: 'ini_1', percentage: null }] }),
      projects: {
        list: ok({ data: [{ id: 'prj_1', name: 'Web' }], has_more: false }),
      },
      create: ok(initiative),
      updates: {
        list: ok({ data: [update], has_more: false }),
        create: ok({ id: 'stu_1', health: 'at-risk' }),
      },
    },
  }
  registerInitiativeTools(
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

describe('initiative tools', () => {
  it('lists Initiatives with one bulk rollup call', async () => {
    const { handlers, client } = setup()
    const result = await handlers.get('initiatives_list')!({})
    expect(result.structuredContent?.rollups).toHaveLength(1)
    expect(client.initiatives.rollups).toHaveBeenCalledTimes(1)
  })

  it('drafts Updates as agent-draft and has no publish tool', async () => {
    const { handlers, client } = setup({
      scopes: ['projects:write'],
      defaultUserId: 'usr_1',
    })
    expect(handlers.has('initiative_update_publish')).toBe(false)
    await handlers.get('initiative_update_create')!({
      initiative: 'ini_1',
      health: 'at-risk',
    })
    expect(client.initiatives.updates.create).toHaveBeenCalledWith(
      'org_1',
      'ini_1',
      expect.objectContaining({ source: 'agent-draft' })
    )
  })

  it('retrieves an Initiative with rollup, projects, and latest update summary', async () => {
    const { handlers, client } = setup()
    const result = await handlers.get('initiative_get')!({ initiative: 'ini_1' })
    expect(result.structuredContent?.initiative).toMatchObject({ id: 'ini_1' })
    expect(result.structuredContent?.rollup).toMatchObject({ percentage: 75 })
    expect(result.structuredContent?.projects).toHaveLength(1)
    expect(result.structuredContent?.latestUpdate).toMatchObject({
      id: 'stu_1',
      health: 'on-track',
    })
    expect(client.initiatives.updates.list).toHaveBeenCalledWith(
      'org_1',
      'ini_1',
      { limit: 1 }
    )
  })

  it('refuses writes without the write scope', async () => {
    const { handlers, client } = setup({ scopes: ['projects:read'] })
    const result = await handlers.get('initiative_create')!({ name: 'X' })
    expect(result.isError).toBe(true)
    expect(client.initiatives.create).not.toHaveBeenCalled()
  })

  it('declares policy: reads for agents, writes orchestrator-only', () => {
    for (const name of ['initiatives_list', 'initiative_get'])
      expect(MCP_TOOL_POLICY[name]).toMatchObject({
        access: 'read',
        profiles: ['agent', 'orchestrator'],
      })
    for (const name of [
      'initiative_create',
      'initiative_update',
      'initiative_project_attach',
      'initiative_project_detach',
      'initiative_update_create',
    ])
      expect(MCP_TOOL_POLICY[name]).toMatchObject({
        access: 'write',
        profiles: ['orchestrator'],
      })
  })
})
