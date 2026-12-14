import { afterEach, describe, expect, it, vi } from 'vitest'
import { connectedGateway, textOf } from './test-support.js'

const state = {
  object: 'projects.workflow-state' as const,
  id: 'wfs_review',
  tenantId: 'tnt_1',
  key: 'review',
  name: 'Review',
  category: 'started',
  color: '#112233',
  description: null,
  isDefault: false,
  position: 1,
  archivedAt: null,
  createdAt: 1,
  updatedAt: 1,
}
const args = {
  key: 'review',
  name: 'Review',
  category: 'started',
  color: '#112233',
}
let close: (() => Promise<void>) | undefined
afterEach(async () => {
  await close?.()
  close = undefined
})

async function setup(overrides: Parameters<typeof connectedGateway>[0] = {}) {
  const g = await connectedGateway(overrides)
  close = g.close
  const payload = { data: state, error: null }
  const create = vi
    .spyOn(g.operator.workflowStates, 'create')
    .mockResolvedValue(payload)
  const update = vi
    .spyOn(g.operator.workflowStates, 'update')
    .mockResolvedValue(payload)
  const reorder = vi
    .spyOn(g.operator.workflowStates, 'reorder')
    .mockResolvedValue({
      data: {
        object: 'list',
        data: [state],
        has_more: false,
        total_count: 1,
        url: '/workflow-states',
      },
      error: null,
    })
  const archive = vi
    .spyOn(g.operator.workflowStates, 'delete')
    .mockResolvedValue({
      data: { object: 'projects.workflow-state', id: state.id, deleted: true },
      error: null,
    })
  return { ...g, create, update, reorder, archive }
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
      resource: 'workflow_state',
      action,
      items: [
        {
          ...(['archive', 'update'].includes(action) ? { ref: state.id } : {}),
          input,
        },
      ],
      ...flags,
    },
  })
}

describe('workflow state gateway', () => {
  it('creates and updates in the configured workspace through its existing SDK', async () => {
    const g = await setup({ permissions: ['settings.edit'] })
    expect((await write(g, 'create', args)).isError).not.toBe(true)
    expect(
      (await write(g, 'update', { description: null, isDefault: false }))
        .isError
    ).not.toBe(true)
    expect(g.create).toHaveBeenCalledExactlyOnceWith('org_test_123', args)
    expect(g.update).toHaveBeenCalledExactlyOnceWith('org_test_123', state.id, {
      description: null,
      isDefault: false,
    })
  })

  it('passes the full order to one atomic SDK request and rejects duplicate inputs', async () => {
    const g = await setup()
    expect(
      (await write(g, 'reorder', { stateIds: ['wfs_review', 'wfs_review'] }))
        .isError
    ).toBe(true)
    expect(g.reorder).not.toHaveBeenCalled()
    const ids = [state.id, 'wfs_different']
    expect((await write(g, 'reorder', { stateIds: ids })).isError).not.toBe(
      true
    )
    expect(g.reorder).toHaveBeenCalledExactlyOnceWith('org_test_123', ids)
  })

  it('requires confirmation for archive and returns owner conflicts unchanged', async () => {
    const g = await setup()
    expect(textOf(await write(g, 'archive'))).toContain('confirm')
    expect(
      (await write(g, 'archive', {}, { confirm: true, dryRun: true })).isError
    ).not.toBe(true)
    expect(g.archive).not.toHaveBeenCalled()
    g.archive.mockResolvedValueOnce({
      data: null,
      error: {
        code: 'projects/workflow-state-in-use',
        message: 'This workflow state is still used by Issues.',
      },
    })
    const conflict = await write(g, 'archive', {}, { confirm: true })
    expect(conflict.isError).toBe(true)
    expect(textOf(conflict)).toContain('still used by Issues')
    const archived = await write(g, 'archive', {}, { confirm: true })
    expect(archived.structuredContent).toMatchObject({
      archived: { id: state.id, deleted: true },
    })
  })

  it('refuses settings changes without settings permission or with a delegated principal', async () => {
    const g = await setup({ permissions: ['settings.view'] })
    expect((await write(g, 'create', args)).isError).toBe(true)
    expect(g.create).not.toHaveBeenCalled()
    g.config.permissions = ['settings.edit']
    g.config.principal = {
      role: 'orchestrator',
      grant: {
        executionId: 'exec_1',
        projectId: 'proj_1',
        runId: 'run_1',
        issueIds: [],
      },
      capabilities: ['policy.manage'],
      expiresAt: 2_000_000_000,
    }
    expect((await write(g, 'archive', {}, { confirm: true })).isError).toBe(
      true
    )
    expect(g.archive).not.toHaveBeenCalled()
  })
})
