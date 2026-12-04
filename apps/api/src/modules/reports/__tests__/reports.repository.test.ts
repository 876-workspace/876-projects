import { beforeEach, describe, expect, it, vi } from 'vitest'

const { prisma } = vi.hoisted(() => ({
  prisma: {
    project: { findFirst: vi.fn() },
    timeEntry: { findMany: vi.fn() },
    projectBilling: { findMany: vi.fn() },
  },
}))

vi.mock('../../../db/index.js', () => ({ prisma }))

const repository = await import('../reports.repository.js')

describe('Team scoped report repository queries', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    prisma.project.findFirst.mockResolvedValue(null)
    prisma.timeEntry.findMany.mockResolvedValue([])
  })

  it('filters explicit Project lookups to readable Team work', async () => {
    await repository.retrieveReportProject('tenant_1', 'prj_1', ['team_a'])

    expect(prisma.project.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          issues: {
            some: {
              tenantId: 'tenant_1',
              deletedAt: null,
              teamId: { in: ['team_a'] },
            },
          },
        }),
      })
    )
  })

  it('reads every Project billing in one query', async () => {
    prisma.projectBilling.findMany.mockResolvedValue([])
    await repository.listReportBillings('tenant_1', ['prj_1', 'prj_2'])

    expect(prisma.projectBilling.findMany).toHaveBeenCalledTimes(1)
    expect(prisma.projectBilling.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { tenantId: 'tenant_1', projectId: { in: ['prj_1', 'prj_2'] } },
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
