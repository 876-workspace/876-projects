import { beforeEach, describe, expect, it, vi } from 'vitest'

const { prisma } = vi.hoisted(() => ({
  prisma: {
    project: { findMany: vi.fn(), findFirst: vi.fn() },
    issue: { findMany: vi.fn() },
    timeEntry: { findMany: vi.fn() },
  },
}))

vi.mock('../../../db/index.js', () => ({ prisma }))

const repository = await import('../reports.repository.js')

describe('Team scoped report repository queries', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    prisma.project.findMany.mockResolvedValue([])
    prisma.project.findFirst.mockResolvedValue(null)
    prisma.issue.findMany.mockResolvedValue([])
    prisma.timeEntry.findMany.mockResolvedValue([])
  })

  it('filters report Issues by readable Teams in the database query', async () => {
    await repository.listReportIssues('tenant_1', {}, ['team_a', 'team_b'])

    expect(prisma.issue.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          tenantId: 'tenant_1',
          teamId: { in: ['team_a', 'team_b'] },
        }),
      })
    )
  })

  it('filters report Projects and explicit Project lookups to readable Team work', async () => {
    await repository.listReportProjects('tenant_1', ['team_a'])
    await repository.retrieveReportProject('tenant_1', 'prj_1', ['team_a'])

    const expectedIssuesScope = {
      some: {
        tenantId: 'tenant_1',
        deletedAt: null,
        teamId: { in: ['team_a'] },
      },
    }
    expect(prisma.project.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ issues: expectedIssuesScope }),
      })
    )
    expect(prisma.project.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ issues: expectedIssuesScope }),
      })
    )
  })

  it('filters report time entries through their owning Issue Team', async () => {
    await repository.listReportTimeEntries('tenant_1', {}, ['team_a'])

    expect(prisma.timeEntry.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          tenantId: 'tenant_1',
          issue: { is: { teamId: { in: ['team_a'] } } },
        }),
      })
    )
  })
})
