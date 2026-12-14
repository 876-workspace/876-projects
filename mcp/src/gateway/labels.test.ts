import { afterEach, describe, expect, it, vi } from 'vitest'

import { mockLabel } from '../handlers.test-fixtures.js'
import { connectedGateway, textOf } from './test-support.js'

let close: (() => Promise<void>) | undefined
afterEach(async () => {
  await close?.()
  close = undefined
})

async function gateway(overrides: Parameters<typeof connectedGateway>[0] = {}) {
  const g = await connectedGateway(overrides)
  close = g.close
  const update = vi.spyOn(g.operator.labels, 'update').mockResolvedValue({
    data: { ...mockLabel, name: 'Reviewed' },
    error: null,
  })
  const tombstone = { object: 'label', id: 'lbl_test', deleted: true as const }
  const remove = vi.spyOn(g.operator.labels, 'delete').mockResolvedValue({
    data: tombstone,
    error: null,
  })
  return { ...g, update, remove, tombstone }
}

function write(
  g: Awaited<ReturnType<typeof gateway>>,
  action: 'update' | 'delete',
  input: Record<string, unknown> = {},
  flags: { confirm?: boolean; dryRun?: boolean } = {}
) {
  return g.client.callTool({
    name: 'projects_write',
    arguments: {
      resource: 'label',
      action,
      items: [{ ref: 'lbl_test', input }],
      ...flags,
    },
  })
}

describe('label mutations through the MCP gateway', () => {
  it('updates the selected organization label and preserves explicit null and false', async () => {
    const g = await gateway({ permissions: ['labels.create'] })
    const result = await write(g, 'update', {
      name: '  Reviewed ',
      description: null,
      parentId: null,
      isGroup: false,
    })
    expect(result.isError).not.toBe(true)
    expect(g.update).toHaveBeenCalledExactlyOnceWith(
      'org_test_123',
      'lbl_test',
      {
        name: 'Reviewed',
        description: null,
        parentId: null,
        isGroup: false,
      }
    )
    expect(JSON.stringify(result.structuredContent)).toContain('Reviewed')
  })

  it('rejects an empty patch or a conflict-resolution override without writing', async () => {
    const g = await gateway()
    expect((await write(g, 'update')).isError).toBe(true)
    expect(
      (
        await write(g, 'update', {
          parentId: 'lbl_group',
          resolve: 'keep-latest',
        })
      ).isError
    ).toBe(true)
    expect(g.update).not.toHaveBeenCalled()
  })

  it('preserves a group conflict returned by the API', async () => {
    const g = await gateway()
    g.update.mockResolvedValueOnce({
      data: null,
      error: {
        code: 'projects/label-group-conflict',
        message: 'This group would contain conflicting assignments.',
      },
    })
    const result = await write(g, 'update', { parentId: 'lbl_group' })
    expect(result.isError).toBe(true)
    expect(textOf(result)).toContain('conflicting assignments')
    expect(g.update).toHaveBeenCalledExactlyOnceWith(
      'org_test_123',
      'lbl_test',
      {
        parentId: 'lbl_group',
      }
    )
  })

  it('requires confirmation, keeps dry-run non-mutating, and returns the API tombstone', async () => {
    const g = await gateway({ permissions: ['labels.delete'] })
    expect(textOf(await write(g, 'delete'))).toContain('confirm')
    expect(g.remove).not.toHaveBeenCalled()

    const preview = await write(
      g,
      'delete',
      {},
      { confirm: true, dryRun: true }
    )
    expect(preview.isError).not.toBe(true)
    expect(g.remove).not.toHaveBeenCalled()

    const result = await write(g, 'delete', {}, { confirm: true })
    expect(result.isError).not.toBe(true)
    expect(g.remove).toHaveBeenCalledExactlyOnceWith('org_test_123', 'lbl_test')
    expect(JSON.stringify(result.structuredContent)).toContain('"deleted":true')
  })

  it('does not allow an update permission to authorize deletion', async () => {
    const g = await gateway({ permissions: ['labels.create'] })
    expect((await write(g, 'delete', {}, { confirm: true })).isError).toBe(true)
    expect(g.remove).not.toHaveBeenCalled()
  })

  it('does not let role or scope bypass the operator-only boundary', async () => {
    const g = await gateway({
      permissions: ['labels.create', 'labels.delete'],
      principal: {
        role: 'orchestrator',
        grant: {
          executionId: 'exec_own',
          projectId: 'prj_own',
          runId: 'run_own',
          issueIds: ['iss_123'],
        },
        capabilities: ['policy.manage'],
        expiresAt: 2_000_000_000,
      },
    })
    expect((await write(g, 'update', { color: '#999999' })).isError).toBe(true)
    expect((await write(g, 'delete', {}, { confirm: true })).isError).toBe(true)
    expect(g.update).not.toHaveBeenCalled()
    expect(g.remove).not.toHaveBeenCalled()
  })

  it('requires write scope', async () => {
    const g = await gateway({ scopes: ['projects:read'] })
    expect((await write(g, 'update', { name: 'Reviewed' })).isError).toBe(true)
    expect(g.update).not.toHaveBeenCalled()
  })
})
