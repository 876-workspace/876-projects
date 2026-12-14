import { afterEach, describe, expect, it, vi } from 'vitest'
import { connectedGateway, textOf } from './test-support.js'

const type = {
  object: 'projects.work-item-type' as const,
  id: 'wit_1',
  tenantId: 'tnt_1',
  key: 'incident',
  name: 'Incident',
  iconKey: 'flag',
  color: '#123456',
  hierarchyLevel: 1,
  description: null,
  isDefault: false,
  position: 1,
  archivedAt: null,
  createdAt: 1,
  updatedAt: 1,
}
const fields = {
  key: 'incident',
  name: 'Incident',
  iconKey: 'flag',
  color: '#123456',
}
let close: (() => Promise<void>) | undefined
afterEach(async () => {
  await close?.()
  close = undefined
})

async function setup(overrides: Parameters<typeof connectedGateway>[0] = {}) {
  const g = await connectedGateway(overrides)
  close = g.close
  const payload = { data: type, error: null }
  const create = vi
    .spyOn(g.operator.workItemTypes, 'create')
    .mockResolvedValue(payload)
  const update = vi
    .spyOn(g.operator.workItemTypes, 'update')
    .mockResolvedValue(payload)
  const archive = vi
    .spyOn(g.operator.workItemTypes, 'delete')
    .mockResolvedValue({
      data: { object: 'projects.work-item-type', id: type.id, deleted: true },
      error: null,
    })
  return { ...g, create, update, archive }
}

function write(
  g: Awaited<ReturnType<typeof setup>>,
  action: string,
  input: Record<string, unknown> = {},
  flags: { confirm?: boolean; dryRun?: boolean } = {}
) {
  return g.client.callTool({
    name: 'projects_write',
    arguments: {
      resource: 'work_item_type',
      action,
      items: [{ ...(action !== 'create' ? { ref: type.id } : {}), input }],
      ...flags,
    },
  })
}

describe('work item type mutations through the MCP gateway', () => {
  it('creates an organization type and edits only the supplied fields', async () => {
    const g = await setup({ permissions: ['settings.edit'] })
    expect((await write(g, 'create', fields)).isError).not.toBe(true)
    expect(
      (
        await write(g, 'update', {
          position: 0,
          description: null,
          isDefault: false,
        })
      ).isError
    ).not.toBe(true)
    expect(g.create).toHaveBeenCalledExactlyOnceWith('org_test_123', fields)
    expect(g.update).toHaveBeenCalledExactlyOnceWith('org_test_123', type.id, {
      position: 0,
      description: null,
      isDefault: false,
    })
  })

  it('rejects a malformed key, hierarchy, empty edits and attempts to rename a key', async () => {
    const g = await setup()
    expect(
      (await write(g, 'create', { ...fields, key: 'INVALID' })).isError
    ).toBe(true)
    expect(
      (await write(g, 'create', { ...fields, hierarchyLevel: 3 })).isError
    ).toBe(true)
    expect((await write(g, 'update')).isError).toBe(true)
    expect((await write(g, 'update', { key: 'different' })).isError).toBe(true)
    expect(g.create).not.toHaveBeenCalled()
    expect(g.update).not.toHaveBeenCalled()
  })

  it('requires explicit confirmation, performs no writes on dry run and preserves archive conflicts', async () => {
    const g = await setup()
    expect(textOf(await write(g, 'archive'))).toContain('confirm')
    expect(
      (await write(g, 'archive', {}, { confirm: true, dryRun: true })).isError
    ).not.toBe(true)
    expect(g.archive).not.toHaveBeenCalled()
    g.archive.mockResolvedValueOnce({
      data: null,
      error: {
        code: 'projects/work-item-type-in-use',
        message: 'Issues still use this type.',
      },
    })
    expect(textOf(await write(g, 'archive', {}, { confirm: true }))).toContain(
      'Issues still use this type.'
    )
    expect(
      (await write(g, 'archive', {}, { confirm: true })).structuredContent
    ).toMatchObject({
      archived: { id: type.id, deleted: true },
    })
  })

  it('protects workspace settings from read scopes and delegated launches', async () => {
    const g = await setup({ permissions: ['settings.view'] })
    expect((await write(g, 'create', fields)).isError).toBe(true)
    expect(g.create).not.toHaveBeenCalled()
    g.config.permissions = ['settings.edit']
    g.config.principal = {
      role: 'orchestrator',
      capabilities: ['policy.manage'],
      grant: {
        executionId: 'exec_1',
        projectId: 'proj_1',
        runId: 'run_1',
        issueIds: [],
      },
      expiresAt: 2_000_000_000,
    }
    expect((await write(g, 'archive', {}, { confirm: true })).isError).toBe(
      true
    )
    expect(g.archive).not.toHaveBeenCalled()
  })
})
