import { beforeEach, describe, expect, it, vi } from 'vitest'

const { db, tx, recordIssueActivity } = vi.hoisted(() => {
  const tx = {
    $executeRaw: vi.fn(),
    workflowState: {
      findMany: vi.fn(),
      findFirst: vi.fn(),
      createMany: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      updateMany: vi.fn(),
    },
    issue: { findMany: vi.fn(), update: vi.fn(), updateMany: vi.fn() },
  }
  return {
    tx,
    db: { $transaction: vi.fn(async (fn: (t: typeof tx) => unknown) => fn(tx)), workflowState: { findMany: vi.fn() } },
    recordIssueActivity: vi.fn(),
  }
})

vi.mock('../../../db/index.js', () => ({ prisma: db }))
vi.mock('../../issues/index.js', async () => ({
  ...(await import('../../issues/issue-lifecycle.js')),
  recordIssueActivity,
  reassignWorkflowState: (tx: any, i: any) =>
    tx.issue.updateMany({
      where: {
        tenantId: i.tenantId,
        teamId: i.teamId,
        workflowStateId: i.fromStateId,
      },
      data: { workflowStateId: i.toStateId },
    }),
  applyWorkflowStateMove: (tx: any, id: string, data: unknown) =>
    tx.issue.update({ where: { id }, data }),
}))
vi.mock('../../tenants/index.js', () => ({
  resolveTenant: async () => ({ id: 't1' }),
}))

import * as service from '../team-workflow.service.js'

const base = {
  tenantId: 't1',
  teamId: null as string | null,
  color: '#000',
  description: null,
  isDefault: false,
  archivedAt: null,
  createdAt: 1n,
  updatedAt: 1n,
}
const tenantTodo = { ...base, id: 'wfs_t_todo', key: 'todo', name: 'Todo', category: 'unstarted', position: 0, isDefault: true }
const tenantDone = { ...base, id: 'wfs_t_done', key: 'done', name: 'Done', category: 'completed', position: 1 }
const teamTodo = { ...tenantTodo, id: 'wfs_a', teamId: 'team1' }
const teamDone = { ...tenantDone, id: 'wfs_b', teamId: 'team1' }
const teamReview = { ...base, id: 'wfs_c', teamId: 'team1', key: 'review', name: 'Review', category: 'started', position: 2 }

beforeEach(() => {
  vi.clearAllMocks()
  tx.workflowState.findMany.mockResolvedValue([])
})

describe('customizeTeamWorkflow', () => {
  it('copies tenant defaults into Team states and re-points Team Issues', async () => {
    tx.workflowState.findMany
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([tenantTodo, tenantDone])
      .mockResolvedValueOnce([teamTodo, teamDone])
    const result = await service.customizeTeamWorkflow('org1', 'team1')
    expect(result.error).toBeNull()
    const copies = tx.workflowState.createMany.mock.calls[0][0].data
    expect(copies.map((c: { key: string; teamId: string }) => [c.key, c.teamId])).toEqual([
      ['todo', 'team1'],
      ['done', 'team1'],
    ])
    expect(copies[0].id).not.toBe(tenantTodo.id)
    expect(tx.issue.updateMany).toHaveBeenCalledWith({
      where: { tenantId: 't1', teamId: 'team1', workflowStateId: tenantTodo.id },
      data: { workflowStateId: copies[0].id },
    })
    expect(result.data?.map((s) => s.key)).toEqual(['todo', 'done'])
  })

  it('is idempotent when the Team already owns states', async () => {
    tx.workflowState.findMany.mockResolvedValue([teamTodo, teamDone])
    const result = await service.customizeTeamWorkflow('org1', 'team1')
    expect(result.error).toBeNull()
    expect(tx.workflowState.createMany).not.toHaveBeenCalled()
    expect(tx.issue.updateMany).not.toHaveBeenCalled()
  })
})

describe('Team state CRUD', () => {
  it('orders triage before backlog regardless of position', async () => {
    const backlog = { ...teamTodo, id: 'wfs_backlog', key: 'backlog', category: 'backlog', position: 0 }
    const triage = { ...teamTodo, id: 'wfs_triage', key: 'triage', category: 'triage', position: 10 }
    db.workflowState.findMany.mockResolvedValue([backlog, triage])
    const result = await service.listTeamWorkflowStates('org1', 'team1')
    expect(result.data?.map((state) => state.key)).toEqual(['triage', 'backlog'])
  })
  it('requires customization before adding a state', async () => {
    const result = await service.createTeamWorkflowState('org1', 'team1', {
      key: 'review', name: 'Review', category: 'started', color: '#fff',
    })
    expect(result.error?.code).toBe('projects/team-workflow-not-customized')
    expect(tx.workflowState.create).not.toHaveBeenCalled()
  })

  it('adds a state after the last position and rejects a taken key', async () => {
    tx.workflowState.findMany.mockResolvedValue([teamTodo, teamDone])
    tx.workflowState.findFirst.mockResolvedValue(null)
    tx.workflowState.create.mockImplementation(async ({ data }) => ({ ...base, ...data }))
    const created = await service.createTeamWorkflowState('org1', 'team1', {
      key: 'review', name: 'Review', category: 'started', color: '#fff',
    })
    expect(created.data).toMatchObject({ key: 'review', position: 2, isDefault: false })
    const taken = await service.createTeamWorkflowState('org1', 'team1', {
      key: 'todo', name: 'Again', category: 'unstarted', color: '#fff',
    })
    expect(taken.error?.code).toBe('projects/workflow-state-key-taken')
  })

  it('renames and recolors, and keeps a default state default', async () => {
    tx.workflowState.findMany.mockResolvedValue([teamTodo, teamDone])
    tx.workflowState.update.mockImplementation(async ({ data }) => ({ ...teamDone, ...data }))
    const renamed = await service.updateTeamWorkflowState('org1', 'team1', 'wfs_b', {
      name: 'Shipped', color: '#0f0',
    })
    expect(renamed.data).toMatchObject({ name: 'Shipped', color: '#0f0' })
    const unset = await service.updateTeamWorkflowState('org1', 'team1', 'wfs_a', { isDefault: false })
    expect(unset.error?.code).toBe('projects/default-workflow-state-required')
    const missing = await service.updateTeamWorkflowState('org1', 'team1', 'wfs_x', { name: 'x' })
    expect(missing.error?.code).toBe('projects/workflow-state-not-found')
  })

  it('moves the default flag when another state becomes default', async () => {
    tx.workflowState.findMany.mockResolvedValue([teamTodo, teamDone])
    tx.workflowState.update.mockImplementation(async ({ data }) => ({ ...teamDone, ...data }))
    await service.updateTeamWorkflowState('org1', 'team1', 'wfs_b', { isDefault: true })
    expect(tx.workflowState.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ isDefault: false }) })
    )
  })

  it('reorders by the given ID order and rejects an incomplete list', async () => {
    tx.workflowState.findMany.mockResolvedValue([teamTodo, teamDone])
    tx.workflowState.update.mockResolvedValue({})
    const ok = await service.reorderTeamWorkflowStates('org1', 'team1', ['wfs_b', 'wfs_a'])
    expect(ok.error).toBeNull()
    expect(tx.workflowState.update).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 'wfs_b' }, data: expect.objectContaining({ position: 0 }) })
    )
    tx.workflowState.update.mockClear()
    const bad = await service.reorderTeamWorkflowStates('org1', 'team1', ['wfs_b'])
    expect(bad.error?.code).toBe('projects/invalid-request')
    expect(tx.workflowState.update).not.toHaveBeenCalled()
  })
})

describe('archiveTeamWorkflowState', () => {
  const actor = { type: 'user' as const, id: 'u1' }
  beforeEach(() => {
    tx.workflowState.findMany.mockResolvedValue([teamTodo, teamDone, teamReview])
  })

  it('archives an empty state without a replacement', async () => {
    tx.issue.findMany.mockResolvedValue([])
    const result = await service.archiveTeamWorkflowState('org1', 'team1', 'wfs_c', undefined, actor)
    expect(result.data).toMatchObject({ archived: true, movedIssueCount: 0 })
    expect(tx.workflowState.update).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 'wfs_c' } })
    )
  })

  it('requires a replacement when Issues hold the state, and archives nothing', async () => {
    tx.issue.findMany.mockResolvedValue([{ id: 'issue_1', startedAt: null }])
    const result = await service.archiveTeamWorkflowState('org1', 'team1', 'wfs_c', undefined, actor)
    expect(result.error?.code).toBe('projects/workflow-state-replacement-required')
    expect(tx.workflowState.update).not.toHaveBeenCalled()
    expect(tx.issue.update).not.toHaveBeenCalled()
  })

  it('rejects the state itself or a foreign state as replacement', async () => {
    tx.issue.findMany.mockResolvedValue([{ id: 'issue_1', startedAt: null }])
    for (const replacement of ['wfs_c', 'wfs_t_todo']) {
      const result = await service.archiveTeamWorkflowState('org1', 'team1', 'wfs_c', replacement, actor)
      expect(result.error?.code).toBe('projects/workflow-state-replacement-invalid')
    }
  })

  it('moves Issues in the same transaction and records Issue events', async () => {
    tx.issue.findMany.mockResolvedValue([
      { id: 'issue_1', startedAt: 5n },
      { id: 'issue_2', startedAt: null },
    ])
    const result = await service.archiveTeamWorkflowState('org1', 'team1', 'wfs_c', 'wfs_b', actor)
    expect(result.data).toMatchObject({ movedIssueCount: 2 })
    expect(db.$transaction).toHaveBeenCalledTimes(1)
    expect(tx.issue.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'issue_1' },
        data: expect.objectContaining({ workflowStateId: 'wfs_b', status: 'done', canceledAt: null }),
      })
    )
    expect(recordIssueActivity).toHaveBeenCalledTimes(2)
    expect(recordIssueActivity).toHaveBeenCalledWith(
      tx,
      expect.objectContaining({
        issueId: 'issue_1',
        type: 'status-changed',
        fromValue: 'review',
        toValue: 'done',
        actorUserId: 'u1',
        metadata: expect.objectContaining({
          reason: 'workflow-state-archived',
          workflowStateIdBefore: 'wfs_c',
          workflowStateIdAfter: 'wfs_b',
        }),
      })
    )
    expect(tx.workflowState.update).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 'wfs_c' } })
    )
  })

  it('keeps the completion time when a completed state folds into another', async () => {
    const teamShipped = { ...teamDone, id: 'wfs_d', key: 'shipped', position: 3 }
    tx.workflowState.findMany.mockResolvedValue([
      teamTodo,
      teamDone,
      teamShipped,
    ])
    tx.issue.findMany.mockResolvedValue([
      { id: 'issue_1', startedAt: 1n, completedAt: 5n, canceledAt: null },
    ])

    const result = await service.archiveTeamWorkflowState(
      'org1',
      'team1',
      'wfs_d',
      'wfs_b',
      actor
    )

    expect(result.data).toMatchObject({ movedIssueCount: 1 })
    expect(tx.issue.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ completedAt: 5n, canceledAt: null }),
      })
    )
  })

  it('refuses to archive the default or the last state', async () => {
    const def = await service.archiveTeamWorkflowState('org1', 'team1', 'wfs_a', undefined, actor)
    expect(def.error?.code).toBe('projects/default-workflow-state-required')
    tx.workflowState.findMany.mockResolvedValue([teamDone])
    const last = await service.archiveTeamWorkflowState('org1', 'team1', 'wfs_b', undefined, actor)
    expect(last.error?.code).toBe('projects/workflow-state-required')
  })
})
