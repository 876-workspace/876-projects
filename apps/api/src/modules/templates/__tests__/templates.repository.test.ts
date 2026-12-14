import { beforeEach, describe, expect, it, vi } from 'vitest'

import { planMaterialization } from '../templates.materialize.js'

const { tx, transaction, createIssue } = vi.hoisted(() => ({
  tx: {
    project: { create: vi.fn() },
    projectTeam: { create: vi.fn() },
    projectMember: { createMany: vi.fn() },
    projectTemplateInstantiation: { findFirst: vi.fn(), create: vi.fn() },
  },
  transaction: vi.fn(),
  createIssue: vi.fn(),
}))

vi.mock('../../../db/index.js', () => ({
  prisma: { $transaction: transaction },
}))
vi.mock('../../issues/index.js', () => ({
  createIssueInTransaction: createIssue,
}))

const { instantiateInTransaction } = await import('../templates.repository.js')

beforeEach(() => {
  vi.resetAllMocks()
  transaction.mockImplementation(async (run: (client: typeof tx) => unknown) =>
    run(tx)
  )
})

const blueprint = planMaterialization(
  {
    schemaVersion: 1,
    workItems: [
      { ref: 'i', title: 'Brief', stateKey: 'todo', typeKey: 'task' },
    ],
  },
  {
    startDate: 1720000000,
    includeWorkItems: true,
    includeDependencies: true,
    includeBudgets: false,
  },
  {
    workItemTypes: new Map([['task', { id: 'type', hierarchyLevel: 1 }]]),
    workflowStates: new Map([['todo', { id: 'state', category: 'unstarted' }]]),
    labels: new Map(),
  }
)
if (blueprint.status !== 'ok') throw new Error('Invalid test blueprint')

describe('project template persistence', () => {
  it('creates a private Team project, grants only its Team, and uses its Team for new Issues', async () => {
    const result = await instantiateInTransaction({
      tenantId: 'tenant',
      now: 100n,
      plan: blueprint.plan,
      billing: {},
      templateId: 'tpl',
      templateVersion: 1,
      idempotencyKey: 'once',
      project: {
        name: 'Test',
        key: 'TEST',
        slug: 'test',
        description: null,
        status: 'active',
        health: 'no-signal',
        startDate: null,
        targetDate: null,
        defaultWorkItemTypeId: null,
        teamId: 'team',
        members: [{ userId: 'usr', membershipId: 'mem' }],
      },
    })
    expect(transaction).toHaveBeenCalledOnce()
    expect(tx.project.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        id: result.projectId,
        visibility: 'private',
        status: 'active',
      }),
    })
    expect(tx.projectTeam.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        teamId: 'team',
        projectId: result.projectId,
        role: 'lead',
      }),
    })
    expect(tx.projectMember.createMany).toHaveBeenCalledWith({
      data: [
        expect.objectContaining({
          projectId: result.projectId,
          userId: 'usr',
          membershipId: 'mem',
        }),
      ],
    })
    expect(createIssue).toHaveBeenCalledWith(
      tx,
      expect.objectContaining({
        teamId: 'team',
        projectId: result.projectId,
        workflowStateId: 'state',
      }),
      expect.objectContaining({ type: 'system' })
    )
    expect(tx.projectTemplateInstantiation.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        projectId: result.projectId,
        idempotencyKey: 'once',
      }),
    })
  })
})
