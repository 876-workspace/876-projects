import { afterEach, describe, expect, it, vi } from 'vitest'

import { connectedGateway, textOf } from './test-support.js'

const mockCycle = {
  object: 'cycle' as const,
  id: 'cyc_1',
  tenantId: 'tnt_123',
  projectId: 'prj_console',
  teamId: null,
  number: 3,
  name: 'Sprint 3',
  description: null,
  focus: 'Ship rollout',
  startsAt: 1788400000,
  endsAt: 1789000000,
  completedAt: null,
  status: 'active' as const,
  progress: {
    total: 5,
    started: 1,
    completed: 2,
    estimatePoints: 8,
    startedEstimatePoints: 2,
    completedEstimatePoints: 3,
    scopeAdded: 0,
    scopeRemoved: 0,
  },
  throughput: {
    completedInWindow: 2,
    windowStart: 1788400000,
    windowEnd: 1789000000,
  },
  createdAt: 1788400000,
  updatedAt: 1788400000,
}

let close: (() => Promise<void>) | undefined
afterEach(async () => {
  await close?.()
  close = undefined
})

async function setup(overrides: Parameters<typeof connectedGateway>[0] = {}) {
  const g = await connectedGateway(overrides)
  close = g.close
  const cycle = { data: mockCycle, error: null }
  const create = vi.spyOn(g.operator.cycles, 'create').mockResolvedValue(cycle)
  const update = vi.spyOn(g.operator.cycles, 'update').mockResolvedValue(cycle)
  const remove = vi.spyOn(g.operator.cycles, 'delete').mockResolvedValue({
    data: { object: 'cycle', id: 'cyc_1', deleted: true },
    error: null,
  })
  return { ...g, create, update, remove }
}

function write(
  g: Awaited<ReturnType<typeof setup>>,
  action: 'create' | 'update' | 'delete',
  input: Record<string, unknown> = {},
  flags: { confirm?: boolean; dryRun?: boolean } = {}
) {
  return g.client.callTool({
    name: 'projects_write',
    arguments: {
      resource: 'cycle',
      action,
      items: [{ ...(action === 'create' ? {} : { ref: 'cyc_1' }), input }],
      ...flags,
    },
  })
}

const details = {
  name: 'Sprint 3',
  projectId: 'prj_console',
  startsAt: 1788400000,
  endsAt: 1789000000,
}

describe('cycle mutations through the MCP gateway', () => {
  it('creates a project cycle with the configured actor, never a supplied actor', async () => {
    const g = await setup({
      defaultUserId: 'usr_operator',
      permissions: ['projects.edit'],
    })
    expect(
      (await write(g, 'create', { ...details, actorUserId: 'usr_other' }))
        .isError
    ).toBe(true)
    expect(g.create).not.toHaveBeenCalled()
    const result = await write(g, 'create', details)
    expect(result.isError).not.toBe(true)
    expect(g.create).toHaveBeenCalledExactlyOnceWith('org_test_123', {
      ...details,
      actorUserId: 'usr_operator',
    })
    expect(JSON.stringify(result.structuredContent)).toContain('Sprint 3')
  })

  it('rejects invalid ranges and empty patches before making requests', async () => {
    const g = await setup()
    expect(
      (await write(g, 'create', { ...details, endsAt: details.startsAt }))
        .isError
    ).toBe(true)
    expect(
      (await write(g, 'update', { startsAt: 2000, endsAt: 1000 })).isError
    ).toBe(true)
    expect((await write(g, 'update')).isError).toBe(true)
    expect(g.create).not.toHaveBeenCalled()
    expect(g.update).not.toHaveBeenCalled()
  })

  it('passes null to clear fields and preserves service-level errors', async () => {
    const g = await setup()
    expect(
      (await write(g, 'update', { projectId: null, focus: null })).isError
    ).not.toBe(true)
    expect(g.update).toHaveBeenCalledExactlyOnceWith('org_test_123', 'cyc_1', {
      projectId: null,
      focus: null,
    })
    g.update.mockResolvedValueOnce({
      data: null,
      error: {
        code: 'projects/invalid-request',
        message: 'Scheduler owns team cycles.',
      },
    })
    const result = await write(g, 'update', { completedAt: 1788990000 })
    expect(result.isError).toBe(true)
    expect(textOf(result)).toContain('Scheduler owns team cycles.')
  })

  it('requires confirmation, does not write on dry-run, and returns the tombstone', async () => {
    const g = await setup()
    expect(textOf(await write(g, 'delete'))).toContain('confirm')
    const dryRun = await write(g, 'delete', {}, { confirm: true, dryRun: true })
    expect(dryRun.isError).not.toBe(true)
    expect(g.remove).not.toHaveBeenCalled()

    const result = await write(g, 'delete', {}, { confirm: true })
    expect(result.isError).not.toBe(true)
    expect(g.remove).toHaveBeenCalledExactlyOnceWith('org_test_123', 'cyc_1')
    expect(JSON.stringify(result.structuredContent)).toContain('"deleted":true')
  })

  it('does not let an explicit read permission authorize mutation', async () => {
    const g = await setup({ permissions: ['projects.view'] })
    expect((await write(g, 'create', details)).isError).toBe(true)
    expect(g.create).not.toHaveBeenCalled()
  })

  it('refuses all three operations for scoped delegated orchestrators', async () => {
    const g = await setup({
      permissions: ['projects.edit'],
      principal: {
        role: 'orchestrator',
        grant: {
          executionId: 'exec_own',
          projectId: 'prj_console',
          runId: 'run_own',
          issueIds: ['iss_123'],
        },
        capabilities: ['policy.manage'],
        expiresAt: 2_000_000_000,
      },
    })
    expect((await write(g, 'create', details)).isError).toBe(true)
    expect((await write(g, 'update', { name: 'Changed' })).isError).toBe(true)
    expect((await write(g, 'delete', {}, { confirm: true })).isError).toBe(true)
    expect(g.create).not.toHaveBeenCalled()
    expect(g.update).not.toHaveBeenCalled()
    expect(g.remove).not.toHaveBeenCalled()
  })
})
