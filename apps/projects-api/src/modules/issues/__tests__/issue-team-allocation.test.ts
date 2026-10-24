import { describe, expect, it, vi } from 'vitest'
import type { Prisma } from '../../../db/generated/prisma/client.js'
import { createIssueTransaction } from '../issues.repository.js'

function fakeTransaction() {
  const tx = {
    $queryRaw: vi.fn(async () => []),
    project: {
      findUnique: vi.fn(async () => ({ tenantId: 'tenant1' })),
      update: vi.fn(async () => ({
        id: 'project1',
        key: 'LEG',
        nextIssueNumber: 4,
      })),
    },
    projectTeam: {
      findFirst: vi.fn(async () => ({ teamId: 'team1' })),
    },
    team: {
      updateMany: vi.fn(async () => ({ count: 1 })),
      findUnique: vi.fn(async () => ({
        id: 'team1',
        key: 'PLAT',
        nextIssueNumber: 24,
      })),
    },
    issue: {
      create: vi.fn(async ({ data }: { data: { id: string } }) => data),
    },
    issueIdentifierAlias: {
      create: vi.fn(async ({ data }: { data: { identifier: string } }) => data),
    },
    issueEvent: { create: vi.fn() },
    issueLabel: { deleteMany: vi.fn(), createMany: vi.fn() },
  }
  return tx as unknown as Prisma.TransactionClient & typeof tx
}

describe('Team issue-number allocation', () => {
  it('atomically increments an attached active Team and uses its key', async () => {
    const tx = fakeTransaction()
    const repo = createIssueTransaction(tx)
    const allocated = await repo.allocateIssueNumber('project1')
    expect(allocated).toEqual({
      projectId: 'project1',
      teamId: 'team1',
      key: 'PLAT',
      number: 23,
    })
    expect(tx.team.updateMany).toHaveBeenCalledWith({
      where: { tenantId: 'tenant1', id: 'team1', status: 'active' },
      data: { nextIssueNumber: { increment: 1 } },
    })
    expect(tx.$queryRaw).toHaveBeenCalledOnce()
  })

  it('records a Team-owned canonical identifier in the alias resolver table', async () => {
    const tx = fakeTransaction()
    const repo = createIssueTransaction(tx)
    await repo.createIssue({
      id: 'issue1',
      tenantId: 'tenant1',
      projectId: 'project1',
      teamId: 'team1',
      number: 23,
      identifier: 'PLAT-23',
      title: 'Team issue',
      status: 'todo',
      typeKey: 'task',
      priority: 'none',
      position: 0,
      createdAt: 10n,
      updatedAt: 10n,
    })
    expect(tx.issueIdentifierAlias.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        tenantId: 'tenant1',
        issueId: 'issue1',
        identifier: 'PLAT-23',
        createdAt: 10n,
      }),
    })
  })

  it('also records legacy Project-owned canonical identifiers', async () => {
    const tx = fakeTransaction()
    await createIssueTransaction(tx).createIssue({
      id: 'legacy-issue',
      tenantId: 'tenant1',
      projectId: 'project1',
      number: 8,
      identifier: 'LEG-8',
      title: 'Legacy project issue',
      status: 'todo',
      typeKey: 'task',
      priority: 'none',
      position: 0,
      createdAt: 20n,
      updatedAt: 20n,
    })
    expect(tx.issueIdentifierAlias.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        issueId: 'legacy-issue',
        identifier: 'LEG-8',
        createdAt: 20n,
      }),
    })
  })

  it('does not allocate from a retired Team', async () => {
    const tx = fakeTransaction()
    tx.team.updateMany.mockResolvedValue({ count: 0 })
    const allocated = await createIssueTransaction(tx).allocateIssueNumber(
      'project1',
      'team1'
    )
    expect(allocated).toBeNull()
    expect(tx.team.findUnique).not.toHaveBeenCalled()
  })
})
