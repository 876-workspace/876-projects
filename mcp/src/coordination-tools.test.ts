import { describe, expect, it, vi } from 'vitest'

import { registerCoordinationTools } from './coordination-tools.js'
import { MCP_TOOL_POLICY } from './tool-policy.js'

type Handler = (input: Record<string, unknown>) => Promise<{
  isError?: boolean
  structuredContent?: Record<string, unknown>
}>

function setup(config: Record<string, unknown> = {}) {
  const handlers = new Map<string, Handler>()
  const update = { id: 'stu_1', health: 'at-risk', body: 'Slipping' }
  const pin = { id: 'rpin_1', kind: 'external-link', title: 'Spec', url: null }
  const client = {
    statusUpdates: {
      list: vi.fn(async () => ({
        data: { data: [update], has_more: false },
        error: null,
      })),
      create: vi.fn(async () => ({ data: update, error: null })),
    },
    resourcePins: {
      list: vi.fn(async () => ({ data: { data: [pin] }, error: null })),
      create: vi.fn(async () => ({ data: pin, error: null })),
    },
  }
  registerCoordinationTools(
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

describe('coordination tools', () => {
  it('lists updates and resources', async () => {
    const { handlers, client } = setup()
    const updates = await handlers.get('project_update_list')!({
      project: 'CON',
    })
    expect(updates.structuredContent?.updates).toHaveLength(1)
    expect(client.statusUpdates.list).toHaveBeenCalledWith('org_1', 'CON', {})
    const resources = await handlers.get('project_resources_list')!({
      project: 'CON',
    })
    expect(resources.structuredContent?.resources).toHaveLength(1)
  })

  it('publishes an update as an agent draft', async () => {
    const { handlers, client } = setup({ defaultUserId: 'usr_1' })
    const result = await handlers.get('project_update_create')!({
      project: 'CON',
      health: 'at-risk',
      body: 'Slipping',
    })
    expect(result.isError).toBeFalsy()
    expect(client.statusUpdates.create).toHaveBeenCalledWith('org_1', 'CON', {
      health: 'at-risk',
      body: 'Slipping',
      source: 'agent-draft',
      authorUserId: 'usr_1',
    })
  })

  it('requires the write scope for writes', async () => {
    const { handlers, client } = setup({ scopes: ['projects:read'] })
    const update = await handlers.get('project_update_create')!({
      project: 'CON',
      health: 'on-track',
    })
    const resource = await handlers.get('project_resource_create')!({
      project: 'CON',
      kind: 'external-link',
      url: 'https://example.com',
    })
    expect(update.isError).toBe(true)
    expect(resource.isError).toBe(true)
    expect(client.statusUpdates.create).not.toHaveBeenCalled()
    expect(client.resourcePins.create).not.toHaveBeenCalled()
  })

  it('validates resource arguments per kind', async () => {
    const { handlers, client } = setup()
    const missingUrl = await handlers.get('project_resource_create')!({
      project: 'CON',
      kind: 'external-link',
    })
    const missingTarget = await handlers.get('project_resource_create')!({
      project: 'CON',
      kind: 'internal',
      targetType: 'issue',
    })
    expect(missingUrl.isError).toBe(true)
    expect(missingTarget.isError).toBe(true)
    expect(client.resourcePins.create).not.toHaveBeenCalled()
  })

  it('declares policy entries', () => {
    for (const name of ['project_update_list', 'project_resources_list'])
      expect(MCP_TOOL_POLICY[name]).toMatchObject({
        access: 'read',
        capability: 'projects.read',
      })
    for (const name of ['project_update_create', 'project_resource_create'])
      expect(MCP_TOOL_POLICY[name]).toMatchObject({
        access: 'write',
        capability: 'goal.manage',
        profiles: ['orchestrator'],
      })
  })
})
